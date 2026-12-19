import type { Metadata } from "next";
import ClipVoting from "./ClipVoting";
import ClipPlayer from "@/components/ClipPlayer";
import { fmt } from "@/components/api";
import { CLIPS_PER_WEEK, CLIP_DAYS, clipWinners, closeClipWeeks, weekClips } from "@/lib/clips";
import { db } from "@/lib/db";
import { getChannel, getPlayer } from "@/lib/player";

export const metadata: Metadata = {
  title: "Clipe da semana",
  description: "Envie e vote nos melhores clipes da live da Duda. O mais votado vira TikTok.",
};

export default async function ClipsPage() {
  const sql = await db();
  const [player, { settings: s }] = await Promise.all([getPlayer(), getChannel(sql)]);
  // a semana fecha aqui também, para o vencedor aparecer mesmo sem live
  await closeClipWeeks(sql, s);
  const [clips, winners] = await Promise.all([weekClips(sql, player?.twitch_id ?? null), clipWinners(sql, 7)]);
  const top = winners[0]?.last ? winners[0] : null;
  const past = top ? winners.slice(1) : winners;

  return (
    <>
      <div className="page-title">
        <h1>Clipe da semana</h1>
        <p className="muted">
          A galera envia, a galera vota e o mais votado vira TikTok.
          {s.clip_prize > 0 && ` Quem enviou o vencedor ganha ${fmt(s.clip_prize)} ${s.points_name}.`}
        </p>
      </div>

      {top && (
        <section className="card clip-top">
          <ClipPlayer slug={top.slug} title={top.title} thumbnail={top.thumbnail} seconds={top.seconds} />
          <div>
            <p className="clip-kicker">Vencedor de {top.from} a {top.to}</p>
            <h2>{top.title}</h2>
            <p>Enviado por <b>{top.sender}</b>, com {top.votes} {top.votes === 1 ? "voto" : "votos"}.</p>
            {top.tiktok_url ? (
              <a className="btn btn-primary" href={top.tiktok_url} target="_blank" rel="noopener">Ver no TikTok</a>
            ) : (
              <p className="muted">Em breve no TikTok da Duda.</p>
            )}
          </div>
        </section>
      )}

      <ClipVoting clips={clips} me={player?.twitch_id ?? null} max={CLIPS_PER_WEEK} days={CLIP_DAYS} />

      {past.length > 0 && (
        <section className="block">
          <h2>Vencedores anteriores</h2>
          <div className="clip-grid">
            {past.map((c) => (
              <article key={c.id} className="clip">
                <ClipPlayer slug={c.slug} title={c.title} thumbnail={c.thumbnail} seconds={c.seconds} />
                <h3>{c.title}</h3>
                <p className="muted small">{c.from} a {c.to} · {c.sender}</p>
                {c.tiktok_url && <a className="link-btn" href={c.tiktok_url} target="_blank" rel="noopener">Ver no TikTok</a>}
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
