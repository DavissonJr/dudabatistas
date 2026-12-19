import { NextResponse } from "next/server";
import { canRunEngine, handleError, jsonError } from "@/lib/auth";
import { pulse } from "@/lib/live";

export const maxDuration = 60;

/** Batimento do motor da live, chamado pelo painel aberto e pela overlay do OBS. */
export async function POST(req: Request) {
  try {
    if (!(await canRunEngine(req))) return jsonError("Não autenticado", 401);
    return NextResponse.json(await pulse());
  } catch (err) {
    return handleError(err);
  }
}
