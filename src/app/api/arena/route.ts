import { NextResponse } from "next/server";
import { AppError } from "@/lib/act";
import { battleView, duelView, lobby } from "@/lib/arena";
import { handleError, jsonError } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPlayer } from "@/lib/player";

/** ?duelo=<id> mostra o duelo (e resolve o turno, se for a hora); ?batalha=<id>, uma batalha automática; sem eles, a sala de espera. ?completo=1 inclui quem está online. */
export async function GET(req: Request) {
  try {
    const p = await getPlayer();
    if (!p) return jsonError("Entre com a Twitch primeiro.", 401);
    const q = new URL(req.url).searchParams;
    const sql = await db();
    const id = (name: string) => {
      const n = Number(q.get(name));
      return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0;
    };
    const [duel, battle] = [id("duelo"), id("batalha")];
    const body = duel ? await duelView(sql, p, duel) : battle ? await battleView(sql, p, battle) : await lobby(sql, p, q.has("completo"));
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return err instanceof AppError ? jsonError(err.message, 404) : handleError(err);
  }
}
