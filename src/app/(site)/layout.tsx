import SiteHeader from "@/components/SiteHeader";
import SpawnBanner from "@/components/SpawnBanner";
import { db } from "@/lib/db";
import { isLoginAllowed } from "@/lib/env";
import { currentSpawn } from "@/lib/live";
import { getChannel, getPlayer } from "@/lib/player";

export const dynamic = "force-dynamic";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const sql = await db();
  const [player, { settings }, spawn] = await Promise.all([getPlayer(), getChannel(sql), currentSpawn(sql)]);
  return (
    <>
      <SiteHeader player={player} pointsName={settings.points_name} isAdmin={!!player && isLoginAllowed(player.login)} />
      <main className="container">
        <SpawnBanner
          loggedIn={!!player}
          initial={spawn}
          great={settings.great_cost}
          ultra={settings.ultra_cost}
          pointsName={settings.points_name}
        />
        {player?.blocked && <div className="alert alert-error">Sua conta está bloqueada na plataforma. Fale com a moderação.</div>}
        {children}
      </main>
    </>
  );
}
