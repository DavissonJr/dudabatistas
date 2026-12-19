// Cliente mínimo de chat da Twitch (IRC via WebSocket), somente leitura e anônimo.
// Roda no navegador enquanto a página do sorteio estiver aberta.

export interface ChatMessage {
  id: string;
  userId: string;
  login: string;
  displayName: string;
  text: string;
  color: string | null;
  isSub: boolean;
  isMod: boolean;
  isBroadcaster: boolean;
  sentAt: number;
}

export type ChatStatus = "connecting" | "connected" | "disconnected";

/** Sub (novo, renovado ou de presente) ou bits. */
export interface ChatEvent {
  type: "sub" | "bits";
  name: string;
  bits?: number;
}

interface Handlers {
  onEvent?: (e: ChatEvent) => void;
  onMessage: (m: ChatMessage) => void;
  onStatus: (s: ChatStatus) => void;
}

function unescapeTag(v: string): string {
  let out = "";
  for (let i = 0; i < v.length; i++) {
    const c = v[i];
    if (c !== "\\") {
      out += c;
      continue;
    }
    const n = v[++i];
    if (n === "s") out += " ";
    else if (n === ":") out += ";";
    else if (n === "\\") out += "\\";
    else if (n === "r") out += "\r";
    else if (n === "n") out += "\n";
    else if (n !== undefined) out += n;
  }
  return out;
}

function parseLine(line: string) {
  let rest = line;
  const tags: Record<string, string> = {};
  if (rest.startsWith("@")) {
    const sp = rest.indexOf(" ");
    for (const part of rest.slice(1, sp).split(";")) {
      const eq = part.indexOf("=");
      if (eq > 0) tags[part.slice(0, eq)] = unescapeTag(part.slice(eq + 1));
    }
    rest = rest.slice(sp + 1);
  }
  let prefix = "";
  if (rest.startsWith(":")) {
    const sp = rest.indexOf(" ");
    prefix = rest.slice(1, sp);
    rest = rest.slice(sp + 1);
  }
  let trailing = "";
  const ti = rest.indexOf(" :");
  if (ti >= 0) {
    trailing = rest.slice(ti + 2);
    rest = rest.slice(0, ti);
  }
  const [command, ...args] = rest.split(" ");
  return { tags, prefix, command, args, trailing };
}

function badgesOf(raw: string | undefined): Set<string> {
  return new Set((raw ?? "").split(",").map((b) => b.split("/")[0]).filter(Boolean));
}

export function connectChat(channel: string, handlers: Handlers): () => void {
  const chan = channel.toLowerCase().replace(/^#/, "");
  let ws: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const scheduleReconnect = () => {
    if (closed) return;
    handlers.onStatus("disconnected");
    const delay = Math.min(30_000, 1000 * 2 ** attempt++);
    retryTimer = setTimeout(open, delay);
  };

  function open() {
    if (closed) return;
    handlers.onStatus("connecting");
    ws = new WebSocket("wss://irc-ws.chat.twitch.tv:443");
    ws.onopen = () => {
      ws?.send("CAP REQ :twitch.tv/tags twitch.tv/commands");
      ws?.send(`NICK justinfan${Math.floor(10000 + Math.random() * 80000)}`);
      ws?.send(`JOIN #${chan}`);
    };
    ws.onmessage = (ev) => {
      for (const line of String(ev.data).split("\r\n")) {
        if (!line) continue;
        const msg = parseLine(line);
        if (msg.command === "PING") {
          ws?.send(`PONG :${msg.trailing || "tmi.twitch.tv"}`);
        } else if (msg.command === "JOIN" || msg.command === "ROOMSTATE") {
          attempt = 0;
          handlers.onStatus("connected");
        } else if (msg.command === "RECONNECT") {
          ws?.close();
        } else if (msg.command === "USERNOTICE") {
          const t = msg.tags;
          const kind = t["msg-id"];
          if (kind === "sub" || kind === "resub") handlers.onEvent?.({ type: "sub", name: t["display-name"] || t.login });
          else if (kind === "subgift") {
            handlers.onEvent?.({ type: "sub", name: t["msg-param-recipient-display-name"] || t["display-name"] });
          }
        } else if (msg.command === "PRIVMSG") {
          const t = msg.tags;
          const login = msg.prefix.split("!")[0];
          if (Number(t.bits) > 0) {
            handlers.onEvent?.({ type: "bits", name: t["display-name"] || login, bits: Number(t.bits) });
          }
          let text = msg.trailing;
          const action = text.match(/^\u0001ACTION (.*)\u0001$/);
          if (action) text = action[1];
          const badges = badgesOf(t.badges);
          handlers.onMessage({
            id: t.id || `${Date.now()}-${Math.random()}`,
            userId: t["user-id"] ?? "",
            login,
            displayName: t["display-name"] || login,
            text,
            color: t.color || null,
            isSub: t.subscriber === "1" || badges.has("subscriber") || badges.has("founder"),
            isMod: t.mod === "1" || badges.has("moderator"),
            isBroadcaster: badges.has("broadcaster"),
            sentAt: Number(t["tmi-sent-ts"]) || Date.now(),
          });
        }
      }
    };
    ws.onclose = () => {
      ws = null;
      scheduleReconnect();
    };
    ws.onerror = () => ws?.close();
  }

  open();

  return () => {
    closed = true;
    if (retryTimer) clearTimeout(retryTimer);
    ws?.close();
    handlers.onStatus("disconnected");
  };
}
