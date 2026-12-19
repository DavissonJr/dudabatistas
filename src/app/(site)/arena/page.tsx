import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Arena, { type Opponent, type PastBattle } from "./Arena";
import { db } from "@/lib/db";
import { getChannel, getMons, requirePlayer } from "@/lib/player";
import { toMon, type MonRow } from "@/lib/pokemon/dex";

export const metadata: Metadata = { title: "Arena" };

export default async function ArenaPage() {
  const p = await requirePlayer();
  if (!p.specialty) redirect("/jogar");
  const sql = await db();
  const id = p.twitch_id;
  const [{ settings: s }, mons, foes, past, [used]] = await Promise.all([
    getChannel(sql),
    getMons(sql, id),
    // os treinadores de força mais parecida com a sua
    sql`
      SELECT q.twitch_id, q.display_name, q.profile_image, q.rating,
        (SELECT json_agg(m ORDER BY m.team_slot) FROM pokemon m WHERE m.owner_id = q.twitch_id AND m.team_slot IS NOT NULL) AS team
      FROM players q
      WHERE q.twitch_id <> ${id} AND NOT q.blocked
        AND EXISTS (SELECT 1 FROM pokemon m WHERE m.owner_id = q.twitch_id AND m.team_slot IS NOT NULL)
      ORDER BY abs(q.rating - ${p.rating}::int), q.last_seen_at DESC LIMIT 12`,
    sql`
      SELECT b.id, b.won, b.log, b.created_at, b.attacker_id = ${id} AS attacked, o.display_name AS foe
      FROM battles b JOIN players o ON o.twitch_id = CASE WHEN b.attacker_id = ${id} THEN b.defender_id ELSE b.attacker_id END
      WHERE b.attacker_id = ${id} OR b.defender_id = ${id} ORDER BY b.id DESC LIMIT 10`,
    sql`
      SELECT count(*)::int AS n FROM battles WHERE attacker_id = ${id}
        AND created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'`,
  ]);

  return (
    <>
      <div className="page-title">
        <h1>Arena</h1>
        <p className="muted">
          Seu time contra o de outro treinador, até três de cada lado. Vencer dá experiência, {s.arena_reward} {s.points_name} e sobe seu ranking.
        </p>
      </div>
      {!s.arena_enabled ? (
        <section className="card empty"><p>A arena está fechada no momento.</p></section>
      ) : (
        <Arena
          me={{ name: p.display_name, rating: p.rating, wins: p.wins, losses: p.losses }}
          left={Math.max(0, s.arena_daily - used.n)}
          daily={s.arena_daily}
          team={mons.filter((m) => m.teamSlot !== null)}
          foes={foes.map((f): Opponent => ({
            id: f.twitch_id, name: f.display_name, image: f.profile_image, rating: f.rating, team: (f.team as MonRow[]).map(toMon),
          }))}
          past={past as PastBattle[]}
        />
      )}
    </>
  );
}
