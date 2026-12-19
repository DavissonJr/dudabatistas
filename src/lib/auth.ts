import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { db } from "./db";
import { isLoginAllowed } from "./env";
import { isOverlayKey } from "./overlay";
import { readSession } from "./session";
import { TwitchError, type UserRow } from "./twitch";
import type { GiveawayDTO } from "./types";

export const getCurrentUser = cache(async (): Promise<UserRow | null> => {
  const s = await readSession();
  if (!s) return null;
  const sql = await db();
  const rows = (await sql`SELECT * FROM users WHERE twitch_id = ${s.uid}`) as UserRow[];
  const user = rows[0];
  if (!user || !isLoginAllowed(user.login)) return null;
  return user;
});

/** Para as páginas do painel. O layout não protege as páginas sozinho: cada uma chama isto. */
export async function requireAdmin(): Promise<UserRow> {
  return (await getCurrentUser()) ?? redirect("/");
}

/** Painel logado ou overlay do OBS, que não tem login e manda a chave dela no cabeçalho. */
export async function canRunEngine(req: Request): Promise<boolean> {
  return (await isOverlayKey(req.headers.get("x-overlay-key"))) || !!(await getCurrentUser());
}

export async function getOwnedGiveaway(user: UserRow, id: number): Promise<GiveawayDTO | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const sql = await db();
  const rows = (await sql`
    SELECT * FROM giveaways WHERE id = ${id} AND owner_id = ${user.twitch_id}`) as GiveawayDTO[];
  return rows[0] ?? null;
}

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** Converte erros inesperados em resposta JSON legível. */
export function handleError(err: unknown) {
  if (err instanceof TwitchError) return jsonError(err.message, 502);
  console.error(err);
  const msg = err instanceof Error ? err.message : "Erro inesperado";
  return jsonError(msg, 500);
}

/** Helper para as rotas /api/giveaways/[id]/... */
export async function withGiveaway(
  params: Promise<{ id: string }>,
  fn: (user: UserRow, g: GiveawayDTO) => Promise<Response>,
): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Não autenticado", 401);
    const { id } = await params;
    const g = await getOwnedGiveaway(user, Number(id));
    if (!g) return jsonError("Sorteio não encontrado", 404);
    return await fn(user, g);
  } catch (err) {
    return handleError(err);
  }
}
