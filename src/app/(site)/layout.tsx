import DuelInvite from "@/components/DuelInvite";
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
  const streak = player ? (await getStreak(sql, player, settings)).current : 0;
  return (
    <>
      <SiteHeader player={player} streak={streak} pointsName={settings.points_name} isAdmin={!!player && isLoginAllowed(player.login)} />
      <main className="container">
        <SpawnBanner
          loggedIn={!!player}
          initial={spawn}
          great={settings.great_cost}
          ultra={settings.ultra_cost}
          pointsName={settings.points_name}
          rewards={settings.catch_rewards}
        />
        {player?.specialty && !player.blocked && settings.arena_enabled && <DuelInvite />}
        {player?.blocked && <div className="alert alert-error">Sua conta está bloqueada na plataforma. Fale com a moderação.</div>}
        {children}
      </main>
    </>
  );
}
