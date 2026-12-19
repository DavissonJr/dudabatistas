import { NextResponse } from "next/server";
import { handleError } from "@/lib/auth";
import { db } from "@/lib/db";
import { currentSpawn } from "@/lib/live";
import { getChannel } from "@/lib/player";

/** Estado público da live: usado pela página inicial e pelo aviso de pokémon solto no site. */
export async function GET() {
  try {
    const sql = await db();
    const [ch, spawn] = await Promise.all([getChannel(sql), currentSpawn(sql)]);
    return NextResponse.json(
      {
        live: ch.live,
        title: ch.live ? ch.live_title : null,
        viewers: ch.live ? ch.live_viewers : null,
        sub: ch.last_sub,
        follower: ch.last_follower,
        donate: ch.last_donate,
        donateInfo: ch.last_donate_info,
        spawn,
      },
      // a resposta é igual para todo mundo: a borda segura e poupa o banco
      { headers: { "Cache-Control": "public, max-age=0, s-maxage=5, stale-while-revalidate=10" } },
    );
  } catch (err) {
    return handleError(err);
  }
}
