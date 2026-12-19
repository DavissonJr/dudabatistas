import { NextResponse } from "next/server";
import { getCurrentUser, handleError, jsonError } from "@/lib/auth";
import { pulse } from "@/lib/live";

export const maxDuration = 60;

/** Batimento do motor da live, chamado pelo painel aberto. */
export async function POST() {
  try {
    if (!(await getCurrentUser())) return jsonError("Não autenticado", 401);
    return NextResponse.json(await pulse());
  } catch (err) {
    return handleError(err);
  }
}
