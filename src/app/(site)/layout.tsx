import SiteHeader from "@/components/SiteHeader";
import SpawnBanner from "@/components/SpawnBanner";
import { db } from "@/lib/db";
import { isLoginAllowed } from "@/lib/env";
import { currentSpawn } from "@/lib/live";
import { getChannel, getPlayer } from "@/lib/player";
import { getStreak } from "@/lib/streak";

export const dynamic = "force-dynamic";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const sql = await db();
  const [player, { settings }, spawn] = await Promise.all([getPlayer(), getChannel(sql), currentSpawn(sql)]);
  const id = player?.twitch_id ?? "";
  const [streak, [arena]] = player
    ? await Promise.all([
        getStreak(sql, player, settings).then((s) => s.current),
        // desafios para responder e batalhas aceitas que a pessoa ainda não viu
        sql`
          SELECT (SELECT count(*)::int FROM challenges c JOIN players f ON f.twitch_id = c.from_id AND NOT f.blocked
                  WHERE c.to_id = ${id} AND c.status = 'pending' AND c.created_at > now() - interval '24 hours'
                    AND EXISTS (SELECT 1 FROM pokemon WHERE owner_id = c.from_id AND team_slot IS NOT NULL))
               + (SELECT count(*)::int FROM battles WHERE attacker_id = ${id} AND NOT seen) AS n`,
      ])
    : [0, [{ n: 0 }]];
  return (
    <>
      <SiteHeader player={player} streak={streak} arena={settings.arena_enabled ? arena.n : 0} pointsName={settings.points_name} isAdmin={!!player && isLoginAllowed(player.login)} />
      <main className="container">
        <SpawnBanner
          loggedIn={!!player}
          initial={spawn}
          great={settings.great_cost}
          ultra={settings.ultra_cost}
          pointsName={settings.points_name}
          rewards={settings.catch_rewards}
        />
        {player?.blocked && <div className="alert alert-error">Sua conta está bloqueada na plataforma. Fale com a moderação.</div>}
        {children}
      </main>
    </>
  );
}
