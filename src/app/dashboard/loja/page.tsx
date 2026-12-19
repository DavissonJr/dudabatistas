import ShopEditor, { type ItemRow } from "./ShopEditor";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { getChannel } from "@/lib/player";

export default async function ShopAdminPage() {
  await requireAdmin();
  const sql = await db();
  const [{ settings }, items] = await Promise.all([
    getChannel(sql),
    sql`
      SELECT i.*, (SELECT count(*)::int FROM redemptions r WHERE r.item_id = i.id AND r.status <> 'refunded') AS sold
      FROM shop_items i WHERE NOT archived ORDER BY active DESC, cost, id`,
  ]);
  return (
    <main className="container">
      <ShopEditor items={items as ItemRow[]} pointsName={settings.points_name} amount={settings.points_amount} minutes={settings.points_minutes} subMult={settings.mult_t1} />
    </main>
  );
}
