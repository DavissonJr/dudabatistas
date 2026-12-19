"use client";

import { useState } from "react";
import { sendClip, voteClip } from "@/app/actions/player";
import ClipPlayer from "@/components/ClipPlayer";
import { useAct } from "@/components/useAct";
import type { ClipRow } from "@/lib/clips";

export default function ClipVoting({ clips, me, max, days }: { clips: ClipRow[]; me: string | null; max: number; days: number }) {
  const { run, busy, toast } = useAct();
  const [link, setLink] = useState("");

  return (
    <>
      <section className="card">
        <h2 className="card-title">Enviar um clipe</h2>
        {me ? (
          <form
            className="inline-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if ((await run(() => sendClip(link))).ok) setLink("");
            }}
          >
            <label className="field grow">
              <span>Link do clipe na Twitch</span>
              <input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://clips.twitch.tv/..." maxLength={300} />
            </label>
            <button className="btn btn-primary" disabled={busy || !link.trim()}>Enviar</button>
          </form>
        ) : (
          <p><a className="btn btn-twitch" href="/api/auth/login?como=viewer">Entrar para enviar e votar</a></p>
        )}
        <p className="muted">Vale clipe da live da Duda dos últimos {days} dias, até {max} por pessoa a cada semana.</p>
      </section>

      <section className="block">
        <h2>Em votação</h2>
        <p className="muted clip-rule">Cada pessoa tem 1 voto, e dá para trocar até fechar, no domingo às 23h59.</p>
        {clips.length === 0 ? (
          <div className="card empty"><p>Nenhum clipe nesta semana ainda. Envie o primeiro!</p></div>
        ) : (
          <div className="clip-grid">
            {clips.map((c) => (
              <article key={c.id} className={`clip${c.mine ? " voted" : ""}`}>
                <ClipPlayer slug={c.slug} title={c.title} thumbnail={c.thumbnail} seconds={c.seconds} />
                <h3>{c.title}</h3>
                <p className="muted small">Enviado por {c.sender}</p>
                <div className="clip-vote">
                  <b>{c.votes} {c.votes === 1 ? "voto" : "votos"}</b>
                  {c.user_id === me ? (
                    <small className="muted">Seu clipe</small>
                  ) : (
                    me && (
                      <button className={`btn btn-sm ${c.mine ? "btn-ghost" : "btn-secondary"}`} aria-pressed={c.mine} disabled={busy} onClick={() => run(() => voteClip(c.id))}>
                        {c.mine ? "Tirar meu voto" : "Votar"}
                      </button>
                    )
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      {toast}
    </>
  );
}
