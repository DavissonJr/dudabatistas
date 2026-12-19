"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Pokeball from "@/components/Pokeball";
import SettingsForm from "@/components/SettingsForm";
import { connectChat, type ChatMessage, type ChatStatus } from "@/lib/chat";
import { matchesKeyword, parseIgnored } from "@/lib/defaults";
import {
  tierLabel,
  type DrawDTO,
  type EntryDTO,
  type EntryMode,
  type RoomState,
  type SettingsValues,
} from "@/lib/types";

/** De quanto em quanto tempo a lista de quem está na live é atualizada (modo "todos que estão assistindo"). */
const VIEWERS_POLL_MS = 10_000;

// ───────────────────────── helpers ─────────────────────────

type FeedItem = ChatMessage & { kind: "normal" | "entry" | "winner" };
type ToastKind = "info" | "success" | "error" | "warn";
interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
}
interface PendingEntry {
  userId: string;
  login: string;
  displayName: string;
  subBadge: boolean;
}

function fmtPct(c: number): string {
  const p = c * 100;
  if (p === 0) return "0%";
  return `${p.toFixed(p < 1 ? 2 : 1).replace(".", ",")}%`;
}

function fmtClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function fmtAgo(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return "agora";
  if (s < 60) return `há ${s}s`;
  return `há ${Math.floor(s / 60)} min`;
}

async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Erro ${res.status}`);
  return data as T;
}

function spinReel(names: string[], set: (n: string) => void): Promise<void> {
  return new Promise((resolve) => {
    let delay = 45;
    let elapsed = 0;
    let last = "";
    const tick = () => {
      let n = names[Math.floor(Math.random() * names.length)];
      for (let i = 0; i < 5 && n === last && names.length > 1; i++) {
        n = names[Math.floor(Math.random() * names.length)];
      }
      last = n;
      set(n);
      elapsed += delay;
      if (elapsed >= 3600) return resolve();
      delay = Math.min(420, delay * 1.09);
      setTimeout(tick, delay);
    };
    tick();
  });
}

async function celebrate(big: boolean) {
  const confetti = (await import("canvas-confetti")).default;
  const colors = ["#e0609d", "#8a63d2", "#ffffff", "#c9b1f5", "#ffc0dc"];
  confetti({ particleCount: big ? 180 : 120, spread: 100, startVelocity: 45, origin: { y: 0.4 }, colors });
  setTimeout(() => confetti({ particleCount: 70, angle: 60, spread: 70, origin: { x: 0, y: 0.65 }, colors }), 250);
  setTimeout(() => confetti({ particleCount: 70, angle: 120, spread: 70, origin: { x: 1, y: 0.65 }, colors }), 400);
}

function settingsOf(g: RoomState["giveaway"]): SettingsValues {
  return {
    title: g.title,
    entry_mode: g.entry_mode,
    keyword: g.keyword,
    subs_auto_entry: g.subs_auto_entry,
    include_gifted: g.include_gifted,
    weight_non_sub: g.weight_non_sub,
    weight_t1: g.weight_t1,
    weight_t2: g.weight_t2,
    weight_t3: g.weight_t3,
    response_seconds: g.response_seconds,
    announce_in_chat: g.announce_in_chat,
    ignored_users: g.ignored_users,
  };
}

// ───────────────────────── sala ─────────────────────────

export default function GiveawayRoom({
  id,
  channel,
  ownerId,
  canReadViewers,
  initialWarning,
}: {
  id: number;
  channel: string;
  ownerId: string;
  /** a conta já liberou a permissão de ver quem está na live */
  canReadViewers: boolean;
  initialWarning: string | null;
}) {
  const router = useRouter();
  const [state, setState] = useState<RoomState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chatStatus, setChatStatus] = useState<ChatStatus>("connecting");
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [rolling, setRolling] = useState(false);
  const [reelName, setReelName] = useState("");
  const [revealId, setRevealId] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const offsetRef = useRef(0);
  const stateRef = useRef<RoomState | null>(null);
  const pendingRef = useRef(new Map<string, PendingEntry>());
  const sentRef = useRef(new Set<string>());
  const respondedRef = useRef(new Set<number>());
  const flushingRef = useRef(false);
  const lastViewersWarningRef = useRef<string | null>(null);

  const toast = useCallback((text: string, kind: ToastKind = "info") => {
    const tid = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id: tid, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== tid)), kind === "error" ? 8000 : 5000);
  }, []);

  const applyState = useCallback((data: RoomState) => {
    offsetRef.current = new Date(data.serverNow).getTime() - Date.now();
    stateRef.current = data;
    for (const e of data.entries) if (e.chatted) sentRef.current.add(e.user_id);
    setState(data);
    setLoadError(null);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/giveaways/${id}`, { cache: "no-store" });
      if (res.status === 401) {
        window.location.href = "/";
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Erro ao carregar");
      applyState(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Erro ao carregar");
    }
  }, [id, applyState]);

  // carga inicial + atualização periódica
  useEffect(() => {
    refresh();
    const t = setInterval(() => {
      if (!document.hidden) refresh();
    }, 5000);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    if (initialWarning) toast(initialWarning, "warn");
  }, [initialWarning, toast]);

  const respond = useCallback(
    async (draw: DrawDTO, m: ChatMessage) => {
      try {
        const r = await api<{ warning?: string }>(`/api/draws/${draw.id}`, {
          method: "POST",
          body: JSON.stringify({ action: "respond", userId: m.userId, message: m.text }),
        });
        toast(`✅ ${draw.display_name} respondeu no chat!`, "success");
        if (r.warning) toast(r.warning, "warn");
        celebrate(false);
      } catch (err) {
        toast(err instanceof Error ? err.message : "Erro ao confirmar resposta", "warn");
      }
      refresh();
    },
    [refresh, toast],
  );

  // leitura do chat da Twitch
  useEffect(() => {
    const onMessage = (m: ChatMessage) => {
      const s = stateRef.current;
      let kind: FeedItem["kind"] = "normal";
      if (s && m.userId) {
        const g = s.giveaway;
        if (
          g.entry_mode === "keyword" &&
          g.status === "open" &&
          m.userId !== ownerId &&
          matchesKeyword(m.text, g.keyword)
        ) {
          kind = "entry";
          if (!sentRef.current.has(m.userId) && !parseIgnored(g.ignored_users).has(m.login.toLowerCase())) {
            pendingRef.current.set(m.userId, {
              userId: m.userId,
              login: m.login,
              displayName: m.displayName,
              subBadge: m.isSub,
            });
          }
        }
        const active = s.draws.find((d) => d.status !== "rerolled");
        if (
          active &&
          active.status === "waiting" &&
          m.userId === active.user_id &&
          m.sentAt > new Date(active.drawn_at).getTime()
        ) {
          kind = "winner";
          if (!respondedRef.current.has(active.id)) {
            respondedRef.current.add(active.id);
            void respond(active, m);
          }
        }
      }
      setFeed((f) => [...f.slice(-79), { ...m, kind }]);
    };
    return connectChat(channel, { onStatus: setChatStatus, onMessage });
  }, [channel, ownerId, respond]);

  // envia inscrições do chat em lotes
  useEffect(() => {
    const t = setInterval(async () => {
      const pending = pendingRef.current;
      if (!pending.size || flushingRef.current) return;
      flushingRef.current = true;
      const batch = [...pending.values()];
      pending.clear();
      batch.forEach((b) => sentRef.current.add(b.userId));
      try {
        await api(`/api/giveaways/${id}/entries`, { method: "POST", body: JSON.stringify({ entries: batch }) });
        await refresh();
      } catch (err) {
        const closed = /fechadas/.test(err instanceof Error ? err.message : "");
        batch.forEach((b) => {
          sentRef.current.delete(b.userId);
          if (!closed) pending.set(b.userId, b); // tenta de novo no próximo ciclo
        });
      } finally {
        flushingRef.current = false;
      }
    }, 1500);
    return () => clearInterval(t);
  }, [id, refresh]);

  // lista de quem está na live: atualiza sozinha enquanto as inscrições estão abertas
  const viewersLive =
    canReadViewers && state?.giveaway.entry_mode === "viewers" && state.giveaway.status === "open";
  useEffect(() => {
    if (!viewersLive) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const data = await api<RoomState & { warning?: string }>(`/api/giveaways/${id}/viewers`, { method: "POST" });
        if (stopped) return;
        applyState(data);
        // o erro da Twitch aparece na tela via giveaway.viewers_sync_error; avisos só uma vez
        if (data.warning && data.warning !== lastViewersWarningRef.current) toast(data.warning, "warn");
        lastViewersWarningRef.current = data.warning ?? null;
      } catch {
        // falha de rede: tenta de novo no próximo ciclo
      }
      if (!stopped) timer = setTimeout(tick, VIEWERS_POLL_MS);
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [viewersLive, id, applyState, toast]);

  // ───────── ações ─────────

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Erro", "error");
    } finally {
      setBusy(null);
    }
  }

  const setStatus = (status: "open" | "closed" | "finished") =>
    run("status", async () => {
      const data = await api<RoomState>(`/api/giveaways/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      applyState(data);
      const viewers = data.giveaway.entry_mode === "viewers";
      toast(
        status === "open"
          ? viewers
            ? "🟢 Lista de quem está na live voltou a atualizar!"
            : "🔓 Inscrições abertas!"
          : status === "closed"
            ? viewers
              ? "🔒 Lista congelada: o sorteio é entre quem está na live agora"
              : "🔒 Inscrições fechadas"
            : "🏁 Sorteio encerrado",
        "info",
      );
    });

  const syncSubs = () =>
    run("subs", async () => {
      const r = await api<{ count: number }>(`/api/giveaways/${id}/sync-subs`, { method: "POST" });
      await refresh();
      toast(`💜 ${r.count} subs sincronizados com a Twitch`, "success");
    });

  const saveSettings = (values: SettingsValues) =>
    run("settings", async () => {
      applyState(await api<RoomState>(`/api/giveaways/${id}`, { method: "PATCH", body: JSON.stringify(values) }));
      setSettingsOpen(false);
      toast("⚙️ Configurações salvas", "success");
    });

  const removeGiveaway = () => {
    if (!confirm("Apagar este sorteio e todos os participantes? Não dá pra desfazer.")) return;
    run("delete", async () => {
      await api(`/api/giveaways/${id}`, { method: "DELETE" });
      router.push("/dashboard");
    });
  };

  const toggleEntry = useCallback(
    async (e: EntryDTO) => {
      try {
        await api(`/api/giveaways/${id}/entries`, {
          method: "PATCH",
          body: JSON.stringify({ userId: e.user_id, removed: !e.removed }),
        });
        await refresh();
      } catch (err) {
        toast(err instanceof Error ? err.message : "Erro", "error");
      }
    },
    [id, refresh, toast],
  );

  const confirmDraw = (d: DrawDTO) =>
    run("confirm", async () => {
      await api(`/api/draws/${d.id}`, { method: "POST", body: JSON.stringify({ action: "confirm" }) });
      await refresh();
      toast(`✅ ${d.display_name} confirmado(a)`, "success");
    });

  async function doDraw(reroll: boolean) {
    const s = stateRef.current;
    if (!s || rolling) return;
    const names = s.entries.filter((e) => e.chance > 0).map((e) => e.display_name);
    if (!names.length) {
      toast("Ninguém elegível para sortear 😢", "error");
      return;
    }
    setRolling(true);
    setRevealId(null);
    const request = api<{ draw: DrawDTO; warning?: string }>(`/api/giveaways/${id}/draw`, {
      method: "POST",
      body: JSON.stringify({ reroll }),
    }).then(
      (d) => ({ ok: true as const, d }),
      (e: Error) => ({ ok: false as const, e }),
    );
    await spinReel(names, setReelName);
    const r = await request;
    if (r.ok) {
      setReelName(r.d.draw.display_name);
      await refresh();
      setRevealId(r.d.draw.id);
      celebrate(true);
      if (r.d.warning) toast(r.d.warning, "warn");
    } else {
      toast(r.e.message, "error");
      await refresh();
    }
    setRolling(false);
  }

  // ───────── render ─────────

  if (!state) {
    return (
      <main className="container room-loading">
        <Pokeball size={90} className="spin" />
        <p className="muted">{loadError ?? "Carregando sorteio…"}</p>
      </main>
    );
  }

  const g = state.giveaway;
  const viewersMode = g.entry_mode === "viewers";
  const winners = state.draws.filter((d) => d.status !== "rerolled");

  return (
    <main className="container room">
      <div className="room-head">
        <div>
          <Link href="/dashboard" className="back">
            ← Meus sorteios
          </Link>
          <h1>{g.title}</h1>
          <div className="head-chips">
            <span className={`pill pill-${g.status}`}>
              {g.status === "open"
                ? viewersMode
                  ? "🟢 Lista ao vivo"
                  : "🟢 Inscrições abertas"
                : g.status === "closed"
                  ? viewersMode
                    ? "🔒 Lista congelada"
                    : "🔒 Inscrições fechadas"
                  : "🏁 Encerrado"}
            </span>
            {viewersMode ? (
              <ViewersChip giveaway={g} present={state.stats.present} offsetRef={offsetRef} live={viewersLive} />
            ) : (
              <span className="chip chip-key" title="Comando que os não-subs digitam no chat">
                {g.keyword}
              </span>
            )}
            <span className={`chip chat-chip chat-${chatStatus}`}>
              <i className="dot" />
              {chatStatus === "connected"
                ? `Lendo o chat de #${channel}`
                : chatStatus === "connecting"
                  ? "Conectando ao chat…"
                  : "Chat desconectado (tentando de novo)"}
            </span>
          </div>
        </div>
        <div className="head-actions">
          {g.status === "open" ? (
            <button
              className="btn btn-secondary"
              onClick={() => setStatus("closed")}
              disabled={!!busy}
              title={viewersMode ? "Para de atualizar: o sorteio fica entre quem está na live agora" : undefined}
            >
              {viewersMode ? "🔒 Congelar lista" : "🔒 Fechar inscrições"}
            </button>
          ) : (
            <button className="btn btn-secondary" onClick={() => setStatus("open")} disabled={!!busy}>
              {viewersMode ? "🟢 Voltar a atualizar" : "🔓 Reabrir inscrições"}
            </button>
          )}
          <button className="btn btn-ghost" onClick={syncSubs} disabled={!!busy}>
            {busy === "subs" ? "Buscando…" : "🔄 Atualizar subs"}
          </button>
          <button className="btn btn-ghost" onClick={() => setSettingsOpen(true)}>
            ⚙️ Configurar
          </button>
          {g.status !== "finished" && (
            <button className="btn btn-ghost" onClick={() => setStatus("finished")} disabled={!!busy}>
              🏁 Encerrar
            </button>
          )}
          <button className="btn btn-ghost btn-danger-text" onClick={removeGiveaway} disabled={!!busy} title="Apagar">
            🗑️
          </button>
        </div>
      </div>

      {viewersMode && !canReadViewers && (
        <div className="alert alert-error">
          Para sortear entre quem está assistindo, a Twitch precisa liberar a permissão de ver quem está na live.{" "}
          <a className="link-btn" href="/api/auth/login">
            Reconectar com a Twitch
          </a>
        </div>
      )}
      {viewersMode && canReadViewers && g.viewers_sync_error && g.status === "open" && (
        <div className="alert alert-error">
          Não consegui ver quem está na live: {g.viewers_sync_error}{" "}
          {/permiss|scope/i.test(g.viewers_sync_error) && (
            <a className="link-btn" href="/api/auth/login">
              Reconectar com a Twitch
            </a>
          )}
        </div>
      )}
      {g.status === "open" &&
        (viewersMode ? (
          <div className="info-banner">
            👀 Todo mundo que está na live já está concorrendo, <b>sem digitar nada</b>. A lista vem da Twitch e se
            atualiza sozinha: quem sai da live sai do sorteio, quem chega entra.{" "}
            {g.subs_auto_entry
              ? "Subs concorrem mesmo sem estar assistindo e têm bilhetes extras 💜"
              : "Subs têm bilhetes extras, mas também precisam estar na live 💜"}
          </div>
        ) : (
          <div className="info-banner">
            📺 Deixe esta página aberta durante a live: é ela que lê o <b>{g.keyword}</b> no chat. Subs já estão
            participando automaticamente 💜
          </div>
        ))}
      {g.status === "closed" && viewersMode && (
        <div className="info-banner">
          🔒 Lista congelada: o sorteio é entre quem estava na live quando você congelou. Clique em{" "}
          <b>Voltar a atualizar</b> para seguir a live de novo.
        </div>
      )}
      {g.subs_sync_error && (
        <div className="alert alert-error">
          Não consegui buscar os subs da Twitch: {g.subs_sync_error}{" "}
          <button className="link-btn" onClick={syncSubs}>
            tentar de novo
          </button>
        </div>
      )}

      <div className="stats">
        <div className="stat stat-sub">
          <span className="stat-num">{state.stats.subs}</span>
          <span className="stat-label">
            {viewersMode && !g.subs_auto_entry ? "💜 Subs na live" : "💜 Subs concorrendo"}
          </span>
          <small>
            {g.subs_synced_at ? `Twitch: ${g.subs_count ?? 0} subs · atualizado ${fmtTime(g.subs_synced_at)}` : "ainda não sincronizado"}
          </small>
        </div>
        <div className="stat stat-chat">
          <span className="stat-num">{state.stats.nonSubs}</span>
          <span className="stat-label">{viewersMode ? "👀 Não-subs na live" : `💬 Não-subs (${g.keyword})`}</span>
          <small>{g.weight_non_sub} bilhete(s) cada</small>
        </div>
        <div className="stat stat-tickets">
          <span className="stat-num">{Math.round(state.stats.totalWeight * 10) / 10}</span>
          <span className="stat-label">🎟️ Bilhetes no pote</span>
          <small>
            T1 {g.weight_t1} · T2 {g.weight_t2} · T3 {g.weight_t3}
          </small>
        </div>
        <div className="stat stat-win">
          <span className="stat-num">{winners.length}</span>
          <span className="stat-label">🏆 Ganhadores</span>
          <small>{state.draws.length - winners.length} re-roll(s)</small>
        </div>
      </div>

      <div className="room-grid">
        <Stage
          state={state}
          rolling={rolling}
          reelName={reelName}
          revealId={revealId}
          offsetRef={offsetRef}
          busy={!!busy}
          onDraw={() => doDraw(false)}
          onReroll={() => doDraw(true)}
          onConfirm={confirmDraw}
          onCopy={(t) => {
            navigator.clipboard?.writeText(t);
            toast(`📋 "${t}" copiado`, "info");
          }}
        />
        <ChatFeed feed={feed} status={chatStatus} channel={channel} />
      </div>

      <div className="room-grid room-grid-bottom">
        <Participants
          entries={state.entries}
          keyword={g.keyword}
          mode={g.entry_mode}
          subsAuto={g.subs_auto_entry}
          onToggle={toggleEntry}
        />
        <History draws={state.draws} />
      </div>

      {settingsOpen && (
        <SettingsModal
          initial={settingsOf(g)}
          saving={busy === "settings"}
          onClose={() => setSettingsOpen(false)}
          onSave={saveSettings}
        />
      )}

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </main>
  );
}

// ───────────────────────── quem está na live ─────────────────────────

function ViewersChip({
  giveaway,
  present,
  offsetRef,
  live,
}: {
  giveaway: RoomState["giveaway"];
  present: number;
  offsetRef: React.RefObject<number>;
  live: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const synced = giveaway.viewers_synced_at;
  const ago = synced ? now + (offsetRef.current ?? 0) - new Date(synced).getTime() : null;
  const stale = live && (ago === null || ago > VIEWERS_POLL_MS * 4 || !!giveaway.viewers_sync_error);
  return (
    <span
      className={`chip chat-chip chip-viewers ${live && !stale ? "chat-connected" : stale ? "chat-disconnected" : ""}`}
      title="Pessoas logadas na Twitch que estão com a live aberta (lista oficial da Twitch)"
    >
      <i className="dot" />
      {synced
        ? `👀 ${present} na live · ${live ? `atualizado ${fmtAgo(ago ?? 0)}` : `congelado às ${fmtTime(synced)}`}`
        : live
          ? "👀 Buscando quem está na live…"
          : "👀 Lista ainda não carregada"}
    </span>
  );
}

// ───────────────────────── palco ─────────────────────────

function CountdownRing({ remaining, total }: { remaining: number; total: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, remaining / total));
  const urgent = remaining < 15_000;
  return (
    <div className={`ring ${urgent ? "ring-urgent" : ""}`}>
      <svg width="76" height="76" viewBox="0 0 76 76">
        <circle cx="38" cy="38" r={r} className="ring-bg" />
        <circle
          cx="38"
          cy="38"
          r={r}
          className="ring-fg"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
          transform="rotate(-90 38 38)"
        />
      </svg>
      <span>{fmtClock(remaining)}</span>
    </div>
  );
}

function Stage({
  state,
  rolling,
  reelName,
  revealId,
  offsetRef,
  busy,
  onDraw,
  onReroll,
  onConfirm,
  onCopy,
}: {
  state: RoomState;
  rolling: boolean;
  reelName: string;
  revealId: number | null;
  offsetRef: React.RefObject<number>;
  busy: boolean;
  onDraw: () => void;
  onReroll: () => void;
  onConfirm: (d: DrawDTO) => void;
  onCopy: (t: string) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  const active = state.draws.find((d) => d.status !== "rerolled") ?? null;
  const serverNow = now + (offsetRef.current ?? 0);
  const remaining =
    active && active.status === "waiting" && active.deadline_at
      ? new Date(active.deadline_at).getTime() - serverNow
      : null;
  const expired = remaining !== null && remaining <= 0;
  const canDraw = state.stats.eligible > 0 && !rolling && !busy;
  const total = state.giveaway.response_seconds * 1000;

  return (
    <section className={`card stage ${rolling ? "is-rolling" : ""}`}>
      <div className="stage-ball">
        <Pokeball size={150} className={rolling ? "shake" : active ? "bounce" : "float"} />
        <span className="stage-glow" />
      </div>

      <div className="stage-name">
        {rolling ? (
          <div className="reel">{reelName}</div>
        ) : active ? (
          <div key={active.id} className={`winner ${revealId === active.id ? "reveal" : ""}`}>
            <span className="winner-crown">🏆</span>
            {active.profile_image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="winner-avatar" src={active.profile_image} alt="" width={64} height={64} />
            )}
            <span className="winner-name grad-text">{active.display_name}</span>
          </div>
        ) : (
          <div className="stage-idle">
            <span>Pronto pra sortear!</span>
            <small>{state.stats.eligible} participante(s) no pote</small>
          </div>
        )}
      </div>

      {!rolling && active && (
        <>
          <div className="winner-meta">
            {active.is_sub ? (
              <span className={`badge badge-sub tier-${active.tier}`}>💜 SUB {tierLabel(active.tier)}</span>
            ) : (
              <span className="badge badge-nonsub">💬 Não-sub</span>
            )}
            <span className="badge badge-soft">🎟️ {fmtPct(active.chance)} de chance</span>
            <button className="badge badge-btn" onClick={() => onCopy(active.login)}>
              📋 copiar nick
            </button>
          </div>

          {!active.needs_response ? (
            <div className="status-box ok">💜 É sub! Ganhou direto, não precisa responder.</div>
          ) : active.status === "confirmed" ? (
            <div className="status-box ok">
              {active.response_message ? (
                <>
                  ✅ Respondeu no chat: <q>{active.response_message}</q>
                </>
              ) : (
                "✅ Confirmado manualmente"
              )}
            </div>
          ) : expired ? (
            <div className="status-box bad">
              ⏰ Tempo esgotado! <b>@{active.login}</b> não respondeu. Você decide: re-roll ou confirmar mesmo assim.
            </div>
          ) : (
            <div className="status-box wait">
              <CountdownRing remaining={remaining ?? 0} total={total} />
              <div>
                Aguardando <b>@{active.login}</b> responder no chat…
                <small>Qualquer mensagem da pessoa no chat confirma automaticamente.</small>
              </div>
            </div>
          )}
        </>
      )}

      <div className="stage-actions">
        {!active || rolling ? (
          <button className="btn btn-primary btn-xl" onClick={onDraw} disabled={!canDraw}>
            {rolling ? "Sorteando…" : "🎲 Sortear!"}
          </button>
        ) : (
          <>
            <button className={`btn ${expired ? "btn-primary" : "btn-secondary"}`} onClick={onReroll} disabled={rolling || busy}>
              🔁 Re-roll
            </button>
            {active.status === "waiting" && (
              <button className="btn btn-success" onClick={() => onConfirm(active)} disabled={busy}>
                ✅ Confirmar
              </button>
            )}
            <button className="btn btn-ghost" onClick={onDraw} disabled={!canDraw}>
              ➕ Sortear mais um
            </button>
          </>
        )}
      </div>
    </section>
  );
}

// ───────────────────────── chat ─────────────────────────

function ChatFeed({ feed, status, channel }: { feed: FeedItem[]; status: ChatStatus; channel: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  useEffect(() => {
    const el = boxRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [feed]);

  return (
    <section className="card chat-card">
      <h2 className="card-title">
        💬 Chat ao vivo <span className={`dot-inline chat-${status}`} />
      </h2>
      <div
        className="chat-box"
        ref={boxRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {feed.length === 0 ? (
          <p className="muted small chat-empty">As mensagens de #{channel} aparecem aqui…</p>
        ) : (
          feed.map((m) => (
            <div key={m.id} className={`chat-line k-${m.kind}`}>
              {m.kind === "entry" && <span className="chat-tag">🎟️</span>}
              {m.kind === "winner" && <span className="chat-tag">🏆</span>}
              <span className="chat-name" style={{ color: `color-mix(in srgb, ${m.color ?? "#7c58c4"} var(--chat-mix), var(--mix))` }}>
                {m.isSub && "💜"}
                {m.displayName}
              </span>
              <span className="chat-text">{m.text}</span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

// ───────────────────────── participantes ─────────────────────────

const Participants = memo(function Participants({
  entries,
  keyword,
  mode,
  subsAuto,
  onToggle,
}: {
  entries: EntryDTO[];
  keyword: string;
  mode: EntryMode;
  subsAuto: boolean;
  onToggle: (e: EntryDTO) => void;
}) {
  const viewers = mode === "viewers";
  // no modo "viewers", a aba principal mostra quem está na live + subs que concorrem de fora
  const inMain = (e: EntryDTO) => !viewers || e.present || e.chance > 0;
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "subs" | "chat" | "out">("all");

  const counts = useMemo(
    () => ({
      all: entries.filter(inMain).length,
      subs: entries.filter((e) => e.isSub && e.chance > 0).length,
      chat: entries.filter((e) => !e.isSub && e.chance > 0).length,
      out: entries.filter((e) => e.chance === 0).length,
    }),
    [entries, viewers],
  );

  const maxChance = useMemo(() => Math.max(0.0001, ...entries.map((e) => e.chance)), [entries]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries
      .filter((e) => {
        if (filter === "all" && !inMain(e)) return false;
        if (filter === "subs" && !(e.isSub && e.chance > 0)) return false;
        if (filter === "chat" && !(!e.isSub && e.chance > 0)) return false;
        if (filter === "out" && e.chance > 0) return false;
        return !q || e.login.includes(q) || e.display_name.toLowerCase().includes(q);
      })
      .slice(0, 400);
  }, [entries, search, filter, viewers]);

  return (
    <section className="card participants">
      <div className="card-title-row">
        <h2 className="card-title">
          {viewers ? (subsAuto ? "👀 Na live + 💜 subs" : "👀 Quem está na live") : "👥 Participantes"}
        </h2>
        <input
          className="input input-sm"
          placeholder="Buscar nick…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="tabs">
        {(
          [
            ["all", viewers ? (subsAuto ? "🎟️ Concorrendo" : "🟢 Na live") : "Todos"],
            ["subs", "💜 Subs"],
            ["chat", viewers ? "👀 Não-subs" : `💬 ${keyword}`],
            ["out", "Fora"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} className={`tab ${filter === k ? "active" : ""}`} onClick={() => setFilter(k)}>
            {label} <span>{counts[k]}</span>
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <div className="empty">
          <p className="muted">
            {viewers && filter === "all" ? "Ninguém na live ainda (ou a lista ainda está carregando)." : "Ninguém aqui ainda."}
          </p>
        </div>
      ) : (
        <ul className="p-list">
          {list.map((e) => (
            <li key={e.user_id} className={`p-row ${e.chance === 0 ? "is-out" : ""}`}>
              <span className={`p-avatar ${e.isSub ? "is-sub" : ""}`}>{e.display_name[0]?.toUpperCase()}</span>
              <div className="p-info">
                <span className="p-name">{e.display_name}</span>
                <span className="p-tags">
                  {e.isSub && <span className={`tag tag-sub tier-${e.tier}`}>SUB {tierLabel(e.tier)}</span>}
                  {e.tier && e.is_gift && <span className="tag">🎁 presente</span>}
                  {viewers && e.present && <span className="tag tag-live">🟢 na live</span>}
                  {viewers && !e.present && e.isSub && e.chance > 0 && <span className="tag">💤 fora da live</span>}
                  {!viewers && e.chatted && <span className="tag tag-chat">💬 {keyword}</span>}
                  {e.alreadyDrawn && <span className="tag tag-win">🏆 sorteado</span>}
                  {e.reason && !e.alreadyDrawn && <span className="tag tag-out">{e.reason}</span>}
                </span>
              </div>
              <div className="p-chance" title={`${e.weight} bilhete(s)`}>
                <span>{fmtPct(e.chance)}</span>
                <div className="bar">
                  <i style={{ width: `${(e.chance / maxChance) * 100}%` }} />
                </div>
              </div>
              <button
                className="icon-btn"
                title={e.removed ? "Devolver ao sorteio" : "Remover do sorteio"}
                onClick={() => onToggle(e)}
              >
                {e.removed ? "↩" : "✕"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
});

// ───────────────────────── histórico ─────────────────────────

function History({ draws }: { draws: DrawDTO[] }) {
  return (
    <section className="card history">
      <h2 className="card-title">🏆 Histórico</h2>
      {draws.length === 0 ? (
        <div className="empty">
          <p className="muted">Nenhum sorteio rodado ainda.</p>
        </div>
      ) : (
        <ul className="h-list">
          {draws.map((d) => (
            <li key={d.id} className={`h-row s-${d.status}`}>
              <span className="h-time">{fmtTime(d.drawn_at)}</span>
              <span className="h-name">
                {d.display_name}
                {d.is_sub && <span className={`tag tag-sub tier-${d.tier}`}>SUB {tierLabel(d.tier)}</span>}
              </span>
              <span className="h-status">
                {d.status === "rerolled"
                  ? "🔁 re-roll"
                  : !d.needs_response
                    ? "💜 sub"
                    : d.status === "confirmed"
                      ? d.response_message
                        ? "✅ respondeu"
                        : "✅ confirmado"
                      : "⏳ aguardando"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ───────────────────────── modal ─────────────────────────

function SettingsModal({
  initial,
  saving,
  onClose,
  onSave,
}: {
  initial: SettingsValues;
  saving: boolean;
  onClose: () => void;
  onSave: (v: SettingsValues) => void;
}) {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal card" role="dialog" aria-modal="true">
        <div className="card-title-row">
          <h2 className="card-title">⚙️ Configurações do sorteio</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>
        <p className="muted small">As chances são recalculadas na hora — vale também para quem já está participando.</p>
        <SettingsForm value={value} onChange={setValue} />
        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" onClick={() => onSave(value)} disabled={saving}>
            {saving ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}
