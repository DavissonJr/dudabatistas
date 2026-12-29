import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Arena, { type PastBattle } from "./Arena";
import { lobby } from "@/lib/arena";
import { db } from "@/lib/db";
import { getChannel, getMons, requirePlayer } from "@/lib/player";

export const metadata: Metadata = { title: "Arena" };

export default async function ArenaPage() {
  const p = await requirePlayer();
  if (!p.specialty) redirect("/jogar");
  const sql = await db();
  const id = p.twitch_id;
  const [{ settings: s }, mons, initial, past] = await Promise.all([
    getChannel(sql),
    getMons(sql, id),
    lobby(sql, p, true),
    sql`
      SELECT b.id, b.won = (b.attacker_id = ${id}) AS won, CASE WHEN b.attacker_id = ${id} THEN b.delta ELSE -b.delta END AS delta,
        b.created_at, o.display_name AS foe
      FROM battles b JOIN players o ON o.twitch_id = CASE WHEN b.attacker_id = ${id} THEN b.defender_id ELSE b.attacker_id END
      WHERE b.attacker_id = ${id} OR b.defender_id = ${id} ORDER BY b.id DESC LIMIT 10`,
  ]);

  return (
    <>
      <div className="page-title">
        <h1>Arena</h1>
        <p className="muted">
          Duelos por turnos, 3 contra 3, com os dois jogando ao vivo. Jogue quantas vezes quiser: quem vence sobe no
          ranking, e os dois times ganham experiência.
        </p>
      </div>
      {!s.arena_enabled ? (
        <section className="card empty"><p>A arena está fechada no momento.</p></section>
      ) : (
        <Arena
          me={{ rating: p.rating, wins: p.wins, losses: p.losses }}
          team={mons.filter((m) => m.teamSlot !== null)}
          past={past as PastBattle[]}
          initial={initial}
        />
      )}
    </>
  );
}
