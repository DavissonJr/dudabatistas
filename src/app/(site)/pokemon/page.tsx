import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Collection from "./Collection";
import { db } from "@/lib/db";
import { getChannel, getMons, requirePlayer } from "@/lib/player";

export const metadata: Metadata = { title: "Meus pokémon" };

export default async function PokemonPage() {
  const p = await requirePlayer();
  if (!p.specialty) redirect("/jogar");
  const sql = await db();
  const [{ settings: s }, mons] = await Promise.all([getChannel(sql), getMons(sql, p.twitch_id)]);
  const kinds = new Set(mons.map((m) => m.speciesId)).size;
  return (
    <>
      <div className="page-title">
        <h1>Meus pokémon</h1>
        <p className="muted">
          {mons.length} na coleção, {kinds} {kinds === 1 ? "espécie diferente" : "espécies diferentes"}. Eles ganham nível batalhando na arena.
        </p>
      </div>
      <Collection mons={mons} pointsName={s.points_name} fee={s.market_fee} market={s.market_enabled} />
    </>
  );
}
