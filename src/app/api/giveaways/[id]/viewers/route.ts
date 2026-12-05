import { NextResponse } from "next/server";
import { jsonError, withGiveaway } from "@/lib/auth";
import { db } from "@/lib/db";
import { loadState, syncViewers } from "@/lib/giveaway";
import type { GiveawayDTO } from "@/lib/types";

/**
 * Atualiza a lista de quem está na live (modo "todos que estão assistindo") e devolve o estado da sala.
 * O painel chama isso a cada poucos segundos enquanto as inscrições estão abertas.
 * Com as inscrições fechadas a lista fica congelada: só devolve o estado.
 */
export function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withGiveaway(params, async (user, g) => {
    if (g.entry_mode !== "viewers") return jsonError("Este sorteio não é do modo \"todos que estão assistindo\"", 409);
    const sql = await db();

    let error: string | undefined;
    let warning: string | undefined;
    if (g.status === "open") {
      try {
        warning = (await syncViewers(sql, user, g)).warning;
      } catch (err) {
        error = err instanceof Error ? err.message : "Erro ao buscar quem está na live";
      }
    }

    const rows = (await sql`SELECT * FROM giveaways WHERE id = ${g.id}`) as GiveawayDTO[];
    const state = await loadState(sql, rows[0] ?? g);
    return NextResponse.json({ ...state, error, warning });
  });
}
