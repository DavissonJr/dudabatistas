import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Arena, { type Incoming, type Opponent, type PastBattle } from "./Arena";
import { db } from "@/lib/db";
import { getChannel, getMons, requirePlayer } from "@/lib/player";
import { toMon, type MonRow } from "@/lib/pokemon/dex";

export const metadata: Metadata = { title: "Arena" };

export default async function ArenaPage() {
  const p = await requirePlayer();
  if (!p.specialty) redirect("/jogar");
  const sql = await db();
  const id = p.twitch_id;
  const [{ settings: s }, mons, incoming, foes, past, [used]] = await Promise.all([
    getChannel(sql),
    getMons(sql, id),
    sql`
      SELECT c.id, q.twitch_id, q.display_name, q.profile_image, q.rating,
        greatest(1, ceil(extract(epoch FROM c.created_at + interval '24 hours' - now()) / 3600))::int AS hours,
        (SELECT json_agg(m ORDER BY m.team_slot) FROM pokemon m WHERE m.owner_id = q.twitch_id AND m.team_slot IS NOT NULL) AS team
      FROM challenges c JOIN players q ON q.twitch_id = c.from_id AND NOT q.blocked
      WHERE c.to_id = ${id} AND c.status = 'pending' AND c.created_at > now() - interval '24 hours' ORDER BY c.id`,
    // primeiro quem já foi desafiado, depois quem apareceu na última semana e tem força parecida com a sua
    sql`
      SELECT q.twitch_id, q.display_name, q.profile_image, q.rating, c.id AS sent,
        (SELECT json_agg(m ORDER BY m.team_slot) FROM pokemon m WHERE m.owner_id = q.twitch_id AND m.team_slot IS NOT NULL) AS team
      FROM players q
      LEFT JOIN challenges c ON c.from_id = ${id} AND c.to_id = q.twitch_id AND c.status = 'pending'
        AND c.created_at > now() - interval '24 hours'
      WHERE q.twitch_id <> ${id} AND NOT q.blocked AND q.registered_at IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM challenges r WHERE r.from_id = q.twitch_id AND r.to_id = ${id} AND r.status = 'pending'
          AND r.created_at > now() - interval '24 hours')
        AND EXISTS (SELECT 1 FROM pokemon m WHERE m.owner_id = q.twitch_id AND m.team_slot IS NOT NULL)
      ORDER BY (c.id IS NULL), (q.last_seen_at < now() - interval '7 days'), abs(q.rating - ${p.rating}::int), q.last_seen_at DESC LIMIT 12`,
    sql`
      SELECT b.id, b.won, b.log, b.created_at, b.attacker_id = ${id} AS attacked, b.seen OR b.attacker_id <> ${id} AS seen, o.display_name AS foe
      FROM battles b JOIN players o ON o.twitch_id = CASE WHEN b.attacker_id = ${id} THEN b.defender_id ELSE b.attacker_id END
      WHERE b.attacker_id = ${id} OR b.defender_id = ${id} ORDER BY (b.seen OR b.attacker_id <> ${id}), b.id DESC LIMIT 10`,
    sql`SELECT pf_battles_today(${id}, NULL) AS n`,
  ]);

  return (
    <>
      <div className="page-title">
        <h1>Arena</h1>
        <p className="muted">
          Desafie outro treinador. A batalha só acontece se a pessoa aceitar e vale para os dois: quem vence sobe no ranking e ganha{" "}
          {s.arena_reward} {s.points_name}, e os dois times ganham experiência.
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
          incoming={incoming.filter((c) => c.team).map((c): Incoming => ({
            challenge: c.id, hours: c.hours, id: c.twitch_id, name: c.display_name, image: c.profile_image, rating: c.rating, sent: null,
            team: (c.team as MonRow[]).map(toMon),
          }))}
          foes={foes.map((f): Opponent => ({
            id: f.twitch_id, name: f.display_name, image: f.profile_image, rating: f.rating, sent: f.sent, team: (f.team as MonRow[]).map(toMon),
          }))}
          past={past as PastBattle[]}
        />
      )}
    </>
  );
}
