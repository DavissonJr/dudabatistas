"use client";

import { saveClipTiktok, setClipRemoved } from "@/app/actions/admin";
import ClipPlayer from "@/components/ClipPlayer";
import { useAct } from "@/components/useAct";
import type { ClipRow, WinnerRow } from "@/lib/clips";

export default function ClipsAdmin({ clips, winners }: { clips: ClipRow[]; winners: WinnerRow[] }) {
  const { run, busy, toast } = useAct();

  const remove = (c: ClipRow) => (
    <button className={`btn btn-ghost btn-sm${c.removed ? "" : " btn-danger-text"}`} disabled={busy} onClick={() => run(() => setClipRemoved(c.id, !c.removed))}>
      {c.removed ? "Colocar de volta" : "Remover"}
    </button>
  );
  const open = (c: ClipRow) => (
    <a className="btn btn-secondary btn-sm" href={`https://clips.twitch.tv/${c.slug}`} target="_blank" rel="noopener">Abrir na Twitch</a>
  );

  return (
    <>
      <section className="block">
        <h2>Vencedores</h2>
        {winners.length === 0 ? (
          <div className="card empty"><p>O primeiro vencedor aparece quando esta semana fechar.</p></div>
        ) : (
          <div className="clip-grid">
            {winners.map((c) => (
              <article key={c.id} className={`clip${c.removed ? " off" : ""}`}>
                <ClipPlayer slug={c.slug} title={c.title} thumbnail={c.thumbnail} seconds={c.seconds} />
                <h3>{c.title}</h3>
                <p className="muted small">{c.from} a {c.to} · {c.sender} · {c.votes} {c.votes === 1 ? "voto" : "votos"}</p>
                <form
                  className="form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const url = String(new FormData(e.currentTarget).get("url") ?? "");
                    run(() => saveClipTiktok(c.id, url));
                  }}
                >
                  <label className="field">
                    <span>Link no TikTok</span>
                    <input className="input" name="url" type="url" defaultValue={c.tiktok_url ?? ""} placeholder="https://www.tiktok.com/..." maxLength={300} />
                  </label>
                  <div className="btn-row">
                    <button className="btn btn-primary btn-sm" disabled={busy}>Salvar link</button>
                  </div>
                </form>
                <div className="btn-row">{open(c)}{remove(c)}</div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="block">
        <h2>Em votação nesta semana</h2>
        {clips.length === 0 ? (
          <div className="card empty"><p>Ninguém enviou clipe ainda. Vale lembrar a galera durante a live.</p></div>
        ) : (
          <div className="clip-grid">
            {clips.map((c) => (
              <article key={c.id} className={`clip${c.removed ? " off" : ""}`}>
                <ClipPlayer slug={c.slug} title={c.title} thumbnail={c.thumbnail} seconds={c.seconds} />
                <h3>{c.title}</h3>
                <p className="muted small">{c.sender} · {c.votes} {c.votes === 1 ? "voto" : "votos"}</p>
                <div className="btn-row">{open(c)}{remove(c)}</div>
              </article>
            ))}
          </div>
        )}
      </section>
      {toast}
    </>
  );
}
