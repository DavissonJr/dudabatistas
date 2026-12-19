import type { Metadata } from "next";
import Shop, { type ShopItem } from "./Shop";
import { db } from "@/lib/db";
import { getChannel, getPlayer } from "@/lib/player";

export const metadata: Metadata = { title: "Loja" };

export default async function ShopPage() {
  const sql = await db();
  const p = await getPlayer();
  const [{ settings: s }, items] = await Promise.all([
    getChannel(sql),
    sql`
      SELECT i.id, i.title, i.description, i.emoji, i.image_url, i.cost, i.stock, i.per_user, i.question, i.subs_only,
        (SELECT count(*)::int FROM redemptions r WHERE r.item_id = i.id AND r.user_id = ${p?.twitch_id ?? ""} AND r.status <> 'refunded') AS mine
      FROM shop_items i WHERE active AND NOT archived ORDER BY cost, id`,
  ]);
  return (
    <>
      <div className="page-title">
        <h1>Loja da Duda</h1>
        <p className="muted">
          Troque seus {s.points_name} por prêmios. Você ganha {s.points_amount} a cada {s.points_minutes} minutos assistindo a live.
        </p>
      </div>
      <Shop items={items as ShopItem[]} pointsName={s.points_name} points={p?.points ?? null} isSub={!!p?.sub_tier} />
    </>
  );
}
