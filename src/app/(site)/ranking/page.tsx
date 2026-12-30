import type { Metadata } from "next";
import { fmt } from "@/components/api";
import { db } from "@/lib/db";
import { getPlayer } from "@/lib/player";
import { TYPES } from "@/lib/pokemon/meta";

/* eslint-disable @next/next/no-img-element */

export const metadata: Metadata = { title: "Ranking" };

interface Row {
  twitch_id: string;
  display_name: string;
  profile_image: string | null;
  specialty: string | null;
  value: number;
}

function Board({ title, unit, rows, me }: { title: string; unit: (n: number) => string; rows: Row[]; me?: string }) {
  return (
    <section className="card">
      <h2 className="card-title">{title}</h2>
      {rows.length === 0 ? (
        <p className="muted">Ninguém por aqui ainda.</p>
      ) : (
        <ol className="rank">
          {rows.map((r, i) => (
            <li key={r.twitch_id} className={r.twitch_id === me ? "me" : undefined}>
              <span className="rank-n">{i + 1}</span>
              {r.profile_image ? <img src={r.profile_image} alt="" width={36} height={36} /> : <span className="avatar-fallback">{r.display_name[0]}</span>}
              <span className="grow"><b>{r.display_name}</b>{r.specialty && <small>{TYPES[r.specialty]?.title}</small>}</span>
              <span className="rank-v">{unit(r.value)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default async function RankingPage() {
  const sql = await db();
  // a streamer está sempre na própria live: ela só entra nos rankings de jogo
  const [me, arena, dex, watch, streaks] = await Promise.all([
    getPlayer(),
    sql`
      SELECT twitch_id, display_name, profile_image, specialty, rating AS value FROM players
      WHERE NOT blocked AND wins + losses > 0 ORDER BY rating DESC, wins DESC LIMIT 15`,
    sql`
      SELECT p.twitch_id, p.display_name, p.profile_image, p.specialty, count(DISTINCT m.species_id)::int AS value
      FROM players p JOIN pokemon m ON m.owner_id = p.twitch_id WHERE NOT p.blocked
      GROUP BY p.twitch_id ORDER BY value DESC, p.twitch_id LIMIT 15`,
    sql`
      SELECT twitch_id, display_name, profile_image, specialty, watch_minutes / 60 AS value FROM players
      WHERE NOT blocked AND NOT streamer AND registered_at IS NOT NULL AND watch_minutes >= 60 ORDER BY watch_minutes DESC LIMIT 15`,
    sql`
      SELECT twitch_id, display_name, profile_image, specialty, best_streak AS value FROM players
      WHERE NOT blocked AND NOT streamer AND registered_at IS NOT NULL AND best_streak >= 2 ORDER BY best_streak DESC, twitch_id LIMIT 15`,
  ]);
  return (
    <>
      <div className="page-title">
        <h1>Ranking</h1>
        <p className="muted">Quem mais se destaca na arena, na Pokédex e na live.</p>
      </div>
      <div className="boards">
        <Board title="Arena" rows={arena as Row[]} me={me?.twitch_id} unit={fmt} />
        <Board title="Pokédex" rows={dex as Row[]} me={me?.twitch_id} unit={(n) => `${fmt(n)} ${n === 1 ? "espécie" : "espécies"}`} />
        <Board title="Mais presentes" rows={watch as Row[]} me={me?.twitch_id} unit={(n) => `${fmt(n)} h`} />
        <Board title="Maiores sequências" rows={streaks as Row[]} me={me?.twitch_id} unit={(n) => `${fmt(n)} dias`} />
      </div>
    </>
  );
}
