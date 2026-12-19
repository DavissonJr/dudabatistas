import type { Metadata } from "next";
import Market, { type ListingDTO, type OfferDTO } from "./Market";
import { db } from "@/lib/db";
import { getChannel, getMons, getPlayer } from "@/lib/player";
import { toMon, type MonRow } from "@/lib/pokemon/dex";

export const metadata: Metadata = { title: "Mercado" };

export default async function MarketPage() {
  const sql = await db();
  const p = await getPlayer();
  const me = p?.twitch_id ?? "";
  const [{ settings: s }, listings, offers, mons] = await Promise.all([
    getChannel(sql),
    sql`
      SELECT m.*, l.id AS listing_id, l.price, l.wants, l.seller_id, u.display_name AS seller
      FROM listings l JOIN pokemon m ON m.id = l.pokemon_id JOIN players u ON u.twitch_id = l.seller_id
      WHERE l.status = 'open' ORDER BY (l.seller_id = ${me}) DESC, l.id DESC LIMIT 300`,
    sql`
      SELECT m.*, o.id AS offer_id, o.user_id, u.display_name AS who, s.display_name AS seller,
        t.species_id AS target_species, t.level AS target_level, t.shiny AS target_shiny
      FROM trade_offers o JOIN listings l ON l.id = o.listing_id AND l.status = 'open'
        JOIN pokemon m ON m.id = o.pokemon_id AND m.owner_id = o.user_id JOIN pokemon t ON t.id = l.pokemon_id
        JOIN players u ON u.twitch_id = o.user_id JOIN players s ON s.twitch_id = l.seller_id
      WHERE o.status = 'pending' AND (l.seller_id = ${me} OR o.user_id = ${me}) ORDER BY o.id DESC LIMIT 100`,
    p ? getMons(sql, me) : [],
  ]);

  return (
    <>
      <div className="page-title">
        <h1>Mercado</h1>
        <p className="muted">Compre, venda e troque pokémon com a comunidade. Para anunciar um seu, vá em Pokémon e toque em Negociar.</p>
      </div>
      {!s.market_enabled ? (
        <section className="card empty"><p>O mercado está fechado no momento.</p></section>
      ) : (
        <Market
          me={p ? { id: me, points: p.points } : null}
          pointsName={s.points_name}
          listings={listings.map((r): ListingDTO => ({
            id: r.listing_id, price: r.price, wants: r.wants, sellerId: r.seller_id, seller: r.seller, mon: toMon(r as MonRow),
          }))}
          offers={offers.map((r): OfferDTO => ({
            id: r.offer_id, mine: r.user_id === me, who: r.who, seller: r.seller, mon: toMon(r as MonRow),
            target: toMon({ id: 0, species_id: r.target_species, level: r.target_level, shiny: r.target_shiny, xp: 0, team_slot: null }),
          }))}
          mons={mons.filter((m) => !m.listingId)}
        />
      )}
    </>
  );
}
