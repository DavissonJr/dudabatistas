import { NextResponse } from "next/server";
import { withGiveaway } from "@/lib/auth";
import { db } from "@/lib/db";
import { isStatus, loadState, sanitizeSettings } from "@/lib/giveaway";
import type { GiveawayDTO } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

export function GET(_req: Request, { params }: Ctx) {
  return withGiveaway(params, async (_user, g) => {
    const sql = await db();
    return NextResponse.json(await loadState(sql, g));
  });
}

/** Atualiza configurações (pesos, comando, tempo…) e/ou status. */
export function PATCH(req: Request, { params }: Ctx) {
  return withGiveaway(params, async (_user, g) => {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const s = sanitizeSettings(body);
    const status = isStatus(body.status) ? body.status : null;
    const sql = await db();
    const rows = (await sql`
      UPDATE giveaways SET
        title            = COALESCE(${s.title ?? null}, title),
        entry_mode       = COALESCE(${s.entry_mode ?? null}, entry_mode),
        keyword          = COALESCE(${s.keyword ?? null}, keyword),
        subs_auto_entry  = COALESCE(${s.subs_auto_entry ?? null}, subs_auto_entry),
        include_gifted   = COALESCE(${s.include_gifted ?? null}, include_gifted),
        weight_non_sub   = COALESCE(${s.weight_non_sub ?? null}, weight_non_sub),
        weight_t1        = COALESCE(${s.weight_t1 ?? null}, weight_t1),
        weight_t2        = COALESCE(${s.weight_t2 ?? null}, weight_t2),
        weight_t3        = COALESCE(${s.weight_t3 ?? null}, weight_t3),
        response_seconds = COALESCE(${s.response_seconds ?? null}, response_seconds),
        announce_in_chat = COALESCE(${s.announce_in_chat ?? null}, announce_in_chat),
        ignored_users    = COALESCE(${s.ignored_users ?? null}, ignored_users),
        status           = COALESCE(${status}, status),
        updated_at       = now()
      WHERE id = ${g.id}
      RETURNING *`) as GiveawayDTO[];
    return NextResponse.json(await loadState(sql, rows[0]));
  });
}

export function DELETE(_req: Request, { params }: Ctx) {
  return withGiveaway(params, async (_user, g) => {
    const sql = await db();
    await sql`DELETE FROM giveaways WHERE id = ${g.id}`;
    return NextResponse.json({ ok: true });
  });
}
