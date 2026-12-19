import { NextResponse } from "next/server";
import { handleError, jsonError } from "@/lib/auth";
import { pulse } from "@/lib/live";

export const maxDuration = 60;

/**
 * Opcional: um serviço de cron chamando isto a cada minuto mantém pontos e aparições rodando
 * mesmo com o painel fechado. Os comandos do chat ainda dependem do painel aberto.
 */
export async function GET(req: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return jsonError("Não autorizado", 401);
    const { live, warnings } = await pulse();
    return NextResponse.json({ live, warnings });
  } catch (err) {
    return handleError(err);
  }
}
