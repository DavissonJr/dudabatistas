import SettingsPanel from "./SettingsPanel";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { getChannel, getOwner } from "@/lib/player";
import { REDEMPTIONS_SCOPE, hasScope } from "@/lib/twitch";

export default async function SettingsPage() {
  await requireAdmin();
  const sql = await db();
  const [ch, owner] = await Promise.all([getChannel(sql), getOwner(sql)]);
  return (
    <main className="container">
      <div className="page-title">
        <h1>Ajustes</h1>
        <p className="muted">As regras da plataforma. Os ajustes de cada sorteio continuam dentro do próprio sorteio.</p>
      </div>
      <SettingsPanel
        initial={ch.settings}
        overlayKey={ch.overlay_key}
        donate={{ name: ch.last_donate ?? "", info: ch.last_donate_info ?? "" }}
        canBridge={!!owner && hasScope(owner, REDEMPTIONS_SCOPE)}
      />
    </main>
  );
}
