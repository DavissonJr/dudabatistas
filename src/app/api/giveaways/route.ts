import { NextResponse } from "next/server";
import { getCurrentUser, handleError, jsonError } from "@/lib/auth";
import { db } from "@/lib/db";
import { sanitizeSettings, syncSubs, withDefaults } from "@/lib/giveaway";
import type { GiveawayDTO } from "@/lib/types";

/** Cria um sorteio já aberto e puxa a lista de subs (a de quem está na live vem pela sala). */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Não autenticado", 401);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const s = withDefaults(sanitizeSettings(body));

    const sql = await db();
    const rows = (await sql`
      INSERT INTO giveaways (owner_id, title, entry_mode, keyword, subs_auto_entry, include_gifted, weight_non_sub,
        weight_t1, weight_t2, weight_t3, response_seconds, announce_in_chat, ignored_users)
      VALUES (${user.twitch_id}, ${s.title}, ${s.entry_mode}, ${s.keyword}, ${s.subs_auto_entry}, ${s.include_gifted},
        ${s.weight_non_sub}, ${s.weight_t1}, ${s.weight_t2}, ${s.weight_t3}, ${s.response_seconds},
        ${s.announce_in_chat}, ${s.ignored_users})
      RETURNING *`) as GiveawayDTO[];
    const g = rows[0];

    let warning: string | undefined;
    try {
      await syncSubs(sql, user, g);
    } catch (err) {
      warning = `Sorteio criado, mas não consegui buscar os subs: ${err instanceof Error ? err.message : err}`;
    }
    return NextResponse.json({ id: g.id, warning });
  } catch (err) {
    return handleError(err);
  }
}
