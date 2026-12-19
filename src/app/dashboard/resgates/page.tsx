import Queue, { type QueueRow } from "./Queue";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { getChannel } from "@/lib/player";

export default async function RedemptionsPage() {
  await requireAdmin();
  const sql = await db();
  const [{ settings }, pending, history] = await Promise.all([
    getChannel(sql),
    sql`
      SELECT r.*, p.display_name, p.login, p.profile_image, p.sub_tier FROM redemptions r JOIN players p ON p.twitch_id = r.user_id
      WHERE r.status = 'pending' ORDER BY r.created_at, r.id`,
    sql`
      SELECT r.*, p.display_name, p.login, p.profile_image, p.sub_tier FROM redemptions r JOIN players p ON p.twitch_id = r.user_id
      WHERE r.status <> 'pending' ORDER BY r.resolved_at DESC LIMIT 60`,
  ]);
  return (
    <main className="container">
      <div className="page-title">
        <h1>Resgates</h1>
        <p className="muted">Na ordem em que foram feitos: o primeiro da lista é o próximo a ser entregue.</p>
      </div>
      <Queue pending={pending as QueueRow[]} history={history as QueueRow[]} pointsName={settings.points_name} />
    </main>
  );
}
