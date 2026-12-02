import { NextResponse } from "next/server";
import { jsonError, withGiveaway } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseIgnored } from "@/lib/defaults";

type Ctx = { params: Promise<{ id: string }> };

interface ChatEntry {
  userId: string;
  login: string;
  displayName: string;
  subBadge: boolean;
}

/**
 * Recebe em lote quem digitou o comando no chat (o painel lê o chat no navegador).
 * Quem já é sub (da lista da Twitch) só ganha a marca de "digitou"; o resto entra como não-sub.
 */
export function POST(req: Request, { params }: Ctx) {
  return withGiveaway(params, async (_user, g) => {
    if (g.status !== "open") return jsonError("As inscrições estão fechadas", 409);
    const body = (await req.json().catch(() => ({}))) as { entries?: ChatEntry[] };
    const ignored = parseIgnored(g.ignored_users);

    const unique = new Map<string, ChatEntry>();
    for (const e of (body.entries ?? []).slice(0, 1000)) {
      if (!e || typeof e.userId !== "string" || !/^\d+$/.test(e.userId)) continue;
      const login = String(e.login ?? "").toLowerCase().slice(0, 40);
      if (!login || e.userId === g.owner_id || ignored.has(login)) continue;
      unique.set(e.userId, {
        userId: e.userId,
        login,
        displayName: String(e.displayName || login).slice(0, 40),
        subBadge: !!e.subBadge,
      });
    }
    const list = [...unique.values()];
    if (!list.length) return NextResponse.json({ added: 0 });

    // Selo de sub no chat só vale como sub quando subs de presente também contam
    // (o selo não diz se a assinatura foi presente). A lista da Twitch é a fonte oficial.
    const badgeCounts = g.include_gifted;
    const sql = await db();
    await sql`
      INSERT INTO entries (giveaway_id, user_id, login, display_name, tier, chatted)
      SELECT ${g.id}::int, u.user_id, u.login, u.display_name,
             CASE WHEN u.sub AND ${badgeCounts}::boolean THEN '1000' ELSE NULL END, true
      FROM unnest(
        ${list.map((e) => e.userId)}::text[],
        ${list.map((e) => e.login)}::text[],
        ${list.map((e) => e.displayName)}::text[],
        ${list.map((e) => e.subBadge)}::boolean[]
      ) AS u(user_id, login, display_name, sub)
      ON CONFLICT (giveaway_id, user_id) DO UPDATE SET
        chatted = true, login = EXCLUDED.login, display_name = EXCLUDED.display_name`;
    return NextResponse.json({ added: list.length });
  });
}

/** Remove (ou devolve) alguém do sorteio. */
export function PATCH(req: Request, { params }: Ctx) {
  return withGiveaway(params, async (_user, g) => {
    const body = (await req.json().catch(() => ({}))) as { userId?: string; removed?: boolean };
    if (typeof body.userId !== "string") return jsonError("userId obrigatório");
    const sql = await db();
    await sql`
      UPDATE entries SET removed = ${!!body.removed}
      WHERE giveaway_id = ${g.id} AND user_id = ${body.userId}`;
    return NextResponse.json({ ok: true });
  });
}
