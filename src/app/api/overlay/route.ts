import { NextResponse } from "next/server";
import { canRunEngine, handleError, jsonError } from "@/lib/auth";
import { overlayState } from "@/lib/overlay";

/** O que a overlay do OBS deve mostrar agora. */
export async function GET(req: Request) {
  try {
    if (!(await canRunEngine(req))) return jsonError("Chave da overlay inválida", 401);
    return NextResponse.json(await overlayState(), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleError(err);
  }
}
