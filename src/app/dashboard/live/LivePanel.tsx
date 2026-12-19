"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { sayInChat, setCaptures, spawnNow } from "@/app/actions/admin";
import { Rarity, Sprite, Types } from "@/components/Mon";
import { pulseNow, useLive } from "@/components/LiveEngine";
import { useCountdown } from "@/components/SpawnBanner";
import { useAct } from "@/components/useAct";
import { RARITIES } from "@/lib/pokemon/meta";

const CHAT = { connected: "Lendo comandos", connecting: "Conectando…", disconnected: "Desconectado" };

export default function LivePanel({ command, auto, captures }: { command: string; auto: boolean; captures: boolean }) {
  const { pulse, chat, error, log } = useLive();
  const { run, busy, toast } = useAct();
  const router = useRouter();
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const spawn = captures ? (pulse?.spawn ?? null) : null;
  const left = useCountdown(spawn?.endsAt ?? null);
  const next = useCountdown(captures ? (pulse?.nextSpawnAt ?? null) : null);

  // quando o pokémon vai embora, a lista de baixo ganha uma linha
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (last.current && !spawn) router.refresh();
    last.current = spawn?.id ?? null;
  }, [spawn, router]);

  async function go(rarity: number | null, who = "") {
    if ((await run(() => spawnNow(rarity, who))).ok) {
      setName("");
      pulseNow();
    }
  }

  async function toggleCaptures() {
    if ((await run(() => setCaptures(!captures))).ok) pulseNow();
  }

  return (
    <>
      {(error || !!pulse?.warnings.length) && (
        <div className="alert alert-error">
          {error ?? pulse?.warnings.join(" ")} <a className="link-btn" href="/api/auth/login">Reconectar com a Twitch</a>
        </div>
      )}
      <div className="stats">
        <div className="stat stat-sub">
          <span className="stat-num">{!pulse ? "…" : pulse.live ? (pulse.viewers ?? 0) : "Offline"}</span>
          <span className="stat-label">{pulse?.live ? "assistindo agora" : "sem live no momento"}</span>
        </div>
        <div className="stat stat-chat">
          <span className="stat-num">{chat === "connected" ? "Ligado" : "…"}</span>
          <span className="stat-label">Chat: {CHAT[chat]}</span>
        </div>
        <div className="stat stat-tickets">
          <span className="stat-num">{next > 0 ? `${Math.ceil(next / 60)} min` : "—"}</span>
          <span className="stat-label">{!captures ? "capturas desligadas" : auto ? "para o próximo pokémon" : "pokémon automático desligado"}</span>
        </div>
        <div className="stat stat-win">
          <span className="stat-num">{pulse?.pending ?? "…"}</span>
          <span className="stat-label">resgates na fila</span>
        </div>
      </div>

      <div className="dash-grid">
        <section className="card">
          <div className="card-title-row">
            <h2 className="card-title">Pokémon no chat</h2>
            {captures && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={toggleCaptures}>Desligar capturas</button>}
          </div>
          {!captures ? (
            <div className="empty">
              <p><b>Capturas desligadas</b></p>
              <p className="muted">Nenhum pokémon aparece e o {command} é ignorado. Pontos, sequência e sorteios continuam normais.</p>
              <button className="btn btn-primary" disabled={busy} onClick={toggleCaptures}>Ligar capturas</button>
            </div>
          ) : spawn && left > 0 ? (
            <div className="live-spawn">
              <Sprite id={spawn.speciesId} shiny={spawn.shiny} name={spawn.name} big size={150} />
              <div>
                <h3>{spawn.shiny && "✨ "}{spawn.name} <small className="muted">nv. {spawn.level}</small></h3>
                <p><Types types={spawn.types} /> <Rarity value={spawn.rarity} /></p>
                <p className="big-count">{left}s</p>
                <p className="muted">{pulse?.attempts ?? 0} {pulse?.attempts === 1 ? "tentativa" : "tentativas"} · comando <b>{command}</b></p>
              </div>
            </div>
          ) : (
            <>
              <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={() => go(null)}>
                Soltar um pokémon surpresa
              </button>
              <p className="field-label">Ou escolha a raridade</p>
              <div className="btn-row">
                {RARITIES.map((r, i) => (
                  <button key={r.label} className="btn btn-ghost btn-sm rar" style={{ "--rar": r.color } as React.CSSProperties} disabled={busy} onClick={() => go(i)}>
                    {r.label}
                  </button>
                ))}
              </div>
              <form
                className="inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (name.trim()) go(null, name);
                }}
              >
                <label className="field grow">
                  <span>Ou um pokémon específico</span>
                  <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Arceus ou 493" maxLength={40} />
                </label>
                <button className="btn btn-secondary" disabled={busy || !name.trim()}>Soltar</button>
              </form>
            </>
          )}
        </section>

        <section className="card">
          <h2 className="card-title">Atividade do chat</h2>
          {log.length === 0 ? (
            <p className="muted">As capturas e comandos do chat aparecem aqui.</p>
          ) : (
            <ul className="activity" aria-live="polite">
              {log.map((l) => (
                <li key={l.id}>
                  <time>{new Date(l.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</time> {l.text}
                </li>
              ))}
            </ul>
          )}
          <form
            className="inline-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if ((await run(() => sayInChat(msg))).ok) setMsg("");
            }}
          >
            <label className="field grow">
              <span>Falar no chat pela sua conta</span>
              <input className="input" value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={450} />
            </label>
            <button className="btn btn-secondary" disabled={busy || !msg.trim()}>Enviar</button>
          </form>
        </section>
      </div>
      {toast}
    </>
  );
}
