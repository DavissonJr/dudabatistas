import "server-only";
import { getCurrentUser } from "./auth";
import { getPlayer, type PlayerRow } from "./player";
import { TwitchError, type UserRow } from "./twitch";

export type Result<T = unknown> = { ok: true; message?: string; data?: T } | { ok: false; error: string };

/** Erro que pode ser mostrado para quem está usando o site. */
export class AppError extends Error {}

export function friendlyError(err: unknown): string {
  if (err instanceof AppError || err instanceof TwitchError) return err.message;
  const msg = err instanceof Error ? err.message : "";
  const app = msg.match(/APP:(.*)/); // RAISE EXCEPTION das funções do banco
  if (app) return app[1].trim();
  console.error(err);
  return "Algo deu errado. Tente de novo.";
}

async function run<T>(fn: () => Promise<{ message?: string; data?: T } | void>): Promise<Result<T>> {
  try {
    return { ok: true, ...(await fn()) };
  } catch (err) {
    return { ok: false, error: friendlyError(err) };
  }
}

/** Ação de viewer: exige login e conta não bloqueada. */
export function asPlayer<T>(fn: (p: PlayerRow) => Promise<{ message?: string; data?: T } | void>): Promise<Result<T>> {
  return run(async () => {
    const p = await getPlayer();
    if (!p) throw new AppError("Entre com a Twitch primeiro.");
    if (p.blocked) throw new AppError("Sua conta está bloqueada na plataforma.");
    return fn(p);
  });
}

/** Ação do painel: exige conta com acesso à gestão. */
export function asAdmin<T>(fn: (u: UserRow) => Promise<{ message?: string; data?: T } | void>): Promise<Result<T>> {
  return run(async () => {
    const u = await getCurrentUser();
    if (!u) throw new AppError("Sem acesso ao painel.");
    return fn(u);
  });
}

export function toInt(v: unknown, what = "Valor", min = 1, max = 2_000_000_000): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new AppError(`${what} inválido.`);
  return n;
}
