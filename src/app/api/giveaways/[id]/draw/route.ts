import { NextResponse } from "next/server";
import { jsonError, withGiveaway } from "@/lib/auth";
import { db } from "@/lib/db";
import { loadDraws, loadEntries, pickWeighted, syncViewers, tierName } from "@/lib/giveaway";
import { getProfileImage, sendChatMessage } from "@/lib/twitch";
import { formatDuration } from "@/lib/defaults";
import type { DrawDTO } from "@/lib/types";

/** No modo "todos que estão assistindo", aceita sortear com a lista de até este tempo atrás se a Twitch falhar. */
const VIEWERS_STALE_MS = 2 * 60_000;

/**
 * Sorteia um ganhador.
 * body.reroll = true → descarta o ganhador atual e sorteia outro.
 * Quem já foi sorteado neste sorteio (mesmo descartado) não entra de novo.
 */
export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withGiveaway(params, async (user, g) => {
    const body = (await req.json().catch(() => ({}))) as { reroll?: boolean };
    const sql = await db();
    let warning: string | undefined;

    // Modo "todos que estão assistindo": confere quem está na live AGORA antes de sortear.
    // (com as inscrições fechadas a lista fica congelada no momento em que fechou)
    if (g.entry_mode === "viewers" && g.status === "open") {
      try {
        warning = (await syncViewers(sql, user, g)).warning;
      } catch (err) {
        const age = g.viewers_synced_at ? Date.now() - new Date(g.viewers_synced_at).getTime() : Infinity;
        const msg = err instanceof Error ? err.message : String(err);
        if (age > VIEWERS_STALE_MS) return jsonError(`Não consegui ver quem está na live: ${msg}`, 502);
        warning = `Twitch não respondeu agora, sorteei com a lista de ${Math.round(age / 1000)}s atrás (${msg})`;
      }
    }

    if (body.reroll) {
      await sql`
        UPDATE draws SET status = 'rerolled'
        WHERE id = (
          SELECT id FROM draws WHERE giveaway_id = ${g.id} AND status <> 'rerolled'
          ORDER BY drawn_at DESC, id DESC LIMIT 1
        )`;
    }

    const draws = await loadDraws(sql, g.id);
    const entries = await loadEntries(sql, g, draws);
    const pool = entries.filter((e) => e.chance > 0);
    const winner = pickWeighted(pool);
    if (!winner) {
      return jsonError(
        g.entry_mode === "viewers"
          ? "Ninguém elegível para sortear (ninguém na live ou todos já foram sorteados)."
          : "Ninguém elegível para sortear (todos já foram sorteados ou ninguém entrou).",
        409,
      );
    }

    const needsResponse = !winner.isSub;
    const now = Date.now();
    const deadline = needsResponse ? new Date(now + g.response_seconds * 1000).toISOString() : null;
    const image = await getProfileImage(user, winner.user_id);

    const rows = (await sql`
      INSERT INTO draws (giveaway_id, user_id, login, display_name, profile_image, tier, is_sub, weight, chance,
                         needs_response, status, drawn_at, deadline_at)
      VALUES (${g.id}, ${winner.user_id}, ${winner.login}, ${winner.display_name}, ${image},
              ${winner.isSub ? winner.tier : null}, ${winner.isSub}, ${winner.weight}, ${winner.chance},
              ${needsResponse}, ${needsResponse ? "waiting" : "confirmed"}, ${new Date(now).toISOString()}, ${deadline})
      RETURNING *`) as DrawDTO[];

    if (g.announce_in_chat) {
      const msg = winner.isSub
        ? `🎉 @${winner.display_name} ganhou o sorteio "${g.title}"! Sub ${tierName(winner.tier)} 💜 não precisa responder, parabéns!`
        : `🎉 @${winner.display_name} ganhou o sorteio "${g.title}"! Responda aqui no chat em até ${formatDuration(g.response_seconds)} para confirmar!`;
      try {
        await sendChatMessage(user, msg);
      } catch (err) {
        const w = `Não consegui anunciar no chat: ${err instanceof Error ? err.message : err}`;
        warning = warning ? `${warning} · ${w}` : w;
      }
    }

    return NextResponse.json({ draw: rows[0], warning });
  });
}
