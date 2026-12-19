"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { CHAT_WORDS } from "@/lib/chat-words";
import { connectChat, type ChatEvent, type ChatStatus } from "@/lib/chat";
import type { ChatCommand, Pulse } from "@/lib/live";
import { api } from "./api";

// Estado da live compartilhado entre o cabeçalho e as páginas do painel.
interface LiveState {
  pulse: Pulse | null;
  chat: ChatStatus;
  error: string | null;
  log: { id: number; text: string; at: number }[];
}

let state: LiveState = { pulse: null, chat: "connecting", error: null, log: [] };
const empty = state;
const listeners = new Set<() => void>();
const update = (patch: Partial<LiveState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
export function useLive(): LiveState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => empty,
  );
}

let logId = 0;
export function addLog(lines: string[]) {
  if (!lines.length) return;
  const at = Date.now();
  update({ log: [...lines.map((text) => ({ id: ++logId, text, at })).reverse(), ...state.log].slice(0, 80) });
}

const EVERY = 10_000;
let lastPulse = 0;
/** Só na overlay do OBS, que não tem login. */
let auth: Record<string, string> | undefined;
let pulsing = false;
export async function pulseNow() {
  if (pulsing) return;
  pulsing = true;
  lastPulse = Date.now();
  try {
    const pulse = await api<Pulse>("/api/live/pulse", {}, auth);
    // avisos das tarefas de minuto só vêm numa resposta: vão para o registro de atividade
    addLog(pulse.warnings.filter((w) => !state.log.slice(0, 30).some((l) => l.text === `⚠️ ${w}`)).map((w) => `⚠️ ${w}`));
    update({ pulse, error: null });
  } catch (err) {
    update({ error: err instanceof Error ? err.message : "Sem conexão" });
  } finally {
    pulsing = false;
  }
}

/** Toca a live enquanto a página estiver aberta: pontos, pokémon e comandos do chat. */
export function useEngine(channel: string, overlayKey?: string) {
  useEffect(() => {
    auth = overlayKey ? { "x-overlay-key": overlayKey } : undefined;
    let commands: ChatCommand[] = [];
    let events: ChatEvent[] = [];
    let sending = false;

    // Envia na hora, sem timer: o navegador atrasa timers de abas em segundo plano.
    async function flush() {
      if (sending || (!commands.length && !events.length)) return;
      sending = true;
      const batch = { commands: commands.slice(0, 100), events: events.slice(0, 20) };
      commands = commands.slice(100);
      events = events.slice(20);
      try {
        addLog((await api<{ log: string[] }>("/api/live/chat", batch, auth)).log);
      } catch (err) {
        addLog([`⚠️ ${batch.commands.length} comando(s) do chat não foram processados: ${err instanceof Error ? err.message : "sem conexão"}`]);
      }
      sending = false;
      flush();
    }

    const beat = () => {
      if (Date.now() - lastPulse >= EVERY - 500) pulseNow();
    };
    beat();
    const timer = setInterval(beat, EVERY);

    const stop = connectChat(channel, {
      onStatus: (s) => update({ chat: s }),
      onEvent: (e) => {
        events.push(e);
        flush();
      },
      onMessage: (m) => {
        beat(); // o próprio chat mantém o motor acordado com a aba em segundo plano
        const word = m.text.trim().toLowerCase().split(/\s+/)[0];
        if (!CHAT_WORDS.includes(word) && word !== (state.pulse?.command ?? "!capturar")) return;
        commands.push({ id: m.id, userId: m.userId, login: m.login, displayName: m.displayName, text: m.text });
        flush();
      },
    });
    return () => {
      clearInterval(timer);
      stop();
    };
  }, [channel, overlayKey]);
}

export default function LiveEngine({ channel }: { channel: string }) {
  const { pulse, chat, error } = useLive();
  useEngine(channel);

  const problem = error ?? pulse?.warnings.find((w) => /Reconectar|conta dela/.test(w));
  const label = !pulse ? "Conectando…" : pulse.live ? `Ao vivo${pulse.viewers !== null ? ` · ${pulse.viewers}` : ""}` : "Offline";
  return (
    <Link
      href="/dashboard/live"
      className={`live-chip${pulse?.live ? " on" : ""}${problem || chat === "disconnected" ? " bad" : ""}`}
      title={problem ?? (chat === "connected" ? "Lendo os comandos do chat" : "Conectando ao chat…")}
    >
      <i aria-hidden="true" /> {problem ? "Atenção" : label}
    </Link>
  );
}

export function PendingCount() {
  const { pulse } = useLive();
  return pulse?.pending ? <b className="nav-count">{pulse.pending}</b> : null;
}
