import { NextResponse } from "next/server";
import { getCurrentUser, handleError, jsonError } from "@/lib/auth";
import { db } from "@/lib/db";
import { sendChatMessage } from "@/lib/twitch";
import type { DrawDTO } from "@/lib/types";

const GRACE_MS = 15_000; // tolerância para atraso do chat/rede

type DrawWithGiveaway = DrawDTO & { owner_id: string; announce_in_chat: boolean };

/**
 * action = "respond" → o painel viu o ganhador falar no chat dentro do prazo
 * action = "confirm" → a streamer confirma manualmente
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Não autenticado", 401);
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      userId?: string;
      message?: string;
    };

    const sql = await db();
    const rows = (await sql`
      SELECT d.*, g.owner_id, g.announce_in_chat FROM draws d
      JOIN giveaways g ON g.id = d.giveaway_id
      WHERE d.id = ${Number(id)} AND g.owner_id = ${user.twitch_id}`) as DrawWithGiveaway[];
    const draw = rows[0];
    if (!draw) return jsonError("Sorteio não encontrado", 404);
    if (draw.status !== "waiting") return jsonError("Esse ganhador não está aguardando resposta", 409);

    if (body.action === "respond") {
      if (body.userId !== draw.user_id) return jsonError("Mensagem de outra pessoa", 400);
      const deadline = draw.deadline_at ? new Date(draw.deadline_at).getTime() : Infinity;
      if (Date.now() > deadline + GRACE_MS) return jsonError(`@${draw.display_name} respondeu depois do prazo`, 409);
      const message = String(body.message ?? "").slice(0, 500);
      await sql`
        UPDATE draws SET status = 'confirmed', responded_at = now(), response_message = ${message}
        WHERE id = ${draw.id}`;
      let warning: string | undefined;
      if (draw.announce_in_chat) {
        try {
          await sendChatMessage(user, `✅ @${draw.display_name} respondeu a tempo! Parabéns pelo prêmio 💜`);
        } catch (err) {
          warning = `Não consegui anunciar no chat: ${err instanceof Error ? err.message : err}`;
        }
      }
      return NextResponse.json({ ok: true, warning });
    }

    if (body.action === "confirm") {
      await sql`UPDATE draws SET status = 'confirmed', responded_at = now() WHERE id = ${draw.id}`;
      return NextResponse.json({ ok: true });
    }

    return jsonError("Ação inválida");
  } catch (err) {
    return handleError(err);
  }
}
