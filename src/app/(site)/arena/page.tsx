import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Arena, { type PastBattle } from "./Arena";
import { lobby } from "@/lib/arena";
import { db } from "@/lib/db";
import { getChannel, getMons, requirePlayer } from "@/lib/player";

export const metadata: Metadata = { title: "Arena" };

export default async function ArenaPage({ searchParams }: { searchParams: Promise<{ batalha?: string }> }) {
  const p = await requirePlayer();
  if (!p.specialty) redirect("/jogar");
  const sql = await db();
  const id = p.twitch_id;
  const watch = Number((await searchParams).batalha) || null;
  const [{ settings: s }, mons, initial, past] = await Promise.all([
    getChannel(sql),
    getMons(sql, id),
    lobby(sql, p, true),
    sql`
      SELECT b.id, b.won = (b.attacker_id = ${id}) AS won, CASE WHEN b.attacker_id = ${id} THEN b.delta ELSE -b.delta END AS delta,
        b.created_at, b.kind, b.log ? 'hits' AS watch, o.display_name AS foe
      FROM battles b JOIN players o ON o.twitch_id = CASE WHEN b.attacker_id = ${id} THEN b.defender_id ELSE b.attacker_id END
      WHERE b.attacker_id = ${id} OR (b.defender_id = ${id} AND b.kind <> 'quick') ORDER BY b.id DESC LIMIT 10`,
  ]);

  return (
    <>
      <div className="page-title">
        <h1>Arena</h1>
        <p className="muted">
          Batalhe na hora contra qualquer treinador ou desafie quem está online. O duelo por turnos vale ranking e é o que mais dá experiência.
        </p>
      </div>
      {!s.arena_enabled ? (
        <section className="card empty"><p>A arena está fechada no momento.</p></section>
      ) : (
        <Arena
          me={{ name: p.display_name, rating: p.rating, wins: p.wins, losses: p.losses }}
          team={mons.filter((m) => m.teamSlot !== null)}
          past={past as PastBattle[]}
          initial={initial}
          watch={watch}
        />
      )}
    </>
  );
}
