import "server-only";
import type { Sql } from "./db";
import { DEFAULT_SETTINGS, parseIgnored } from "./defaults";
import { getAllChatters, getAllSubscriptions, type UserRow } from "./twitch";
import type {
  DrawDTO,
  EntryDTO,
  GiveawayDTO,
  GiveawayStatus,
  RoomState,
  SettingsValues,
  Tier,
} from "./types";

type EntryRow = Omit<EntryDTO, "isSub" | "weight" | "chance" | "reason" | "alreadyDrawn">;

// ───────────────────────── configurações ─────────────────────────

function num(v: unknown, min: number, max: number): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
  if (!Number.isFinite(n)) return undefined;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

/** Valida e limpa o que vem do formulário. Só devolve os campos presentes. */
export function sanitizeSettings(input: Record<string, unknown>): Partial<SettingsValues> {
  const out: Partial<SettingsValues> = {};
  if (input.title !== undefined) out.title = String(input.title).trim().slice(0, 80) || "Sorteio";
  if (input.entry_mode === "keyword" || input.entry_mode === "viewers") out.entry_mode = input.entry_mode;
  if (input.keyword !== undefined) {
    const k = String(input.keyword).trim().split(/\s+/)[0]?.slice(0, 30);
    out.keyword = k || "!vip";
  }
  for (const key of ["subs_auto_entry", "include_gifted", "announce_in_chat"] as const) {
    if (typeof input[key] === "boolean") out[key] = input[key] as boolean;
  }
  for (const key of ["weight_non_sub", "weight_t1", "weight_t2", "weight_t3"] as const) {
    const n = num(input[key], 0, 1000);
    if (n !== undefined) out[key] = n;
  }
  const secs = num(input.response_seconds, 10, 3600);
  if (secs !== undefined) out.response_seconds = Math.round(secs);
  if (input.ignored_users !== undefined) out.ignored_users = String(input.ignored_users).slice(0, 4000);
  return out;
}

export function withDefaults(s: Partial<SettingsValues>): SettingsValues {
  return { ...DEFAULT_SETTINGS, ...s };
}

export function isStatus(v: unknown): v is GiveawayStatus {
  return v === "open" || v === "closed" || v === "finished";
}

// ───────────────────────── regras de chance ─────────────────────────

function tierWeight(g: GiveawayDTO, tier: Tier | null): number {
  if (tier === "3000") return g.weight_t3;
  if (tier === "2000") return g.weight_t2;
  return g.weight_t1;
}

/**
 * Regras (modo "keyword"):
 *  - Sub (pela lista da Twitch) entra sozinho, mesmo fora da live, com o peso do tier.
 *  - Não-sub só entra se digitou o comando no chat, com o peso de não-sub.
 * Regras (modo "viewers"):
 *  - Concorre quem está na live agora (lista de quem está assistindo da Twitch). Ninguém precisa digitar nada.
 *  - Sub ganha o peso do tier, não-sub o peso de não-sub.
 *  - Com "subs participam automaticamente" ligado, sub concorre mesmo sem estar na live.
 * Nos dois modos, sub de presente pode contar como sub ou não (configurável).
 */
export function evaluate(
  e: EntryRow,
  g: GiveawayDTO,
  ignored: Set<string>,
): { weight: number; isSub: boolean; reason: string | null } {
  const isSub = !!e.tier && (g.include_gifted || !e.is_gift);
  if (e.user_id === g.owner_id) return { weight: 0, isSub, reason: "Dona do canal" };
  if (e.removed) return { weight: 0, isSub, reason: "Removido" };
  if (ignored.has(e.login.toLowerCase())) return { weight: 0, isSub, reason: "Bot / ignorado" };

  if (g.entry_mode === "viewers") {
    if (!e.present && !(isSub && g.subs_auto_entry)) return { weight: 0, isSub, reason: "Não está na live" };
    const w = isSub ? tierWeight(g, e.tier) : g.weight_non_sub;
    return w > 0 ? { weight: w, isSub, reason: null } : { weight: 0, isSub, reason: "Peso 0" };
  }

  if (isSub) {
    if (!g.subs_auto_entry && !e.chatted) return { weight: 0, isSub, reason: `Não digitou ${g.keyword}` };
    const w = tierWeight(g, e.tier);
    return w > 0 ? { weight: w, isSub, reason: null } : { weight: 0, isSub, reason: "Peso 0" };
  }
  if (!e.chatted) {
    return { weight: 0, isSub: false, reason: e.tier ? "Sub de presente (não conta)" : `Não digitou ${g.keyword}` };
  }
  return g.weight_non_sub > 0
    ? { weight: g.weight_non_sub, isSub: false, reason: null }
    : { weight: 0, isSub: false, reason: "Peso 0" };
}

export async function loadEntries(sql: Sql, g: GiveawayDTO, draws: DrawDTO[]): Promise<EntryDTO[]> {
  const rows = (await sql`SELECT * FROM entries WHERE giveaway_id = ${g.id}`) as EntryRow[];
  const ignored = parseIgnored(g.ignored_users);
  const drawn = new Set(draws.map((d) => d.user_id));

  const evaluated = rows.map((e) => ({ ...e, ...evaluate(e, g, ignored), alreadyDrawn: drawn.has(e.user_id) }));
  const total = evaluated.reduce((acc, e) => acc + (e.alreadyDrawn ? 0 : e.weight), 0);

  return evaluated
    .map((e) => ({ ...e, chance: !e.alreadyDrawn && total > 0 ? e.weight / total : 0 }))
    .sort(
      (a, b) =>
        b.chance - a.chance ||
        Number(b.isSub) - Number(a.isSub) ||
        a.display_name.localeCompare(b.display_name, "pt-BR"),
    );
}

export async function loadDraws(sql: Sql, giveawayId: number): Promise<DrawDTO[]> {
  return (await sql`
    SELECT * FROM draws WHERE giveaway_id = ${giveawayId} ORDER BY drawn_at DESC, id DESC`) as DrawDTO[];
}

export async function loadState(sql: Sql, g: GiveawayDTO): Promise<RoomState> {
  const draws = await loadDraws(sql, g.id);
  const entries = await loadEntries(sql, g, draws);
  const eligible = entries.filter((e) => e.chance > 0);
  return {
    giveaway: g,
    entries,
    draws,
    stats: {
      subs: eligible.filter((e) => e.isSub).length,
      nonSubs: eligible.filter((e) => !e.isSub).length,
      eligible: eligible.length,
      present: entries.filter((e) => e.present).length,
      totalWeight: eligible.reduce((a, e) => a + e.weight, 0),
      totalEntries: entries.length,
    },
    serverNow: new Date().toISOString(),
  };
}

// ───────────────────────── subs ─────────────────────────

/** Puxa a lista de subs da Twitch e coloca/atualiza todos como participantes. */
export async function syncSubs(sql: Sql, user: UserRow, g: GiveawayDTO): Promise<number> {
  try {
    const subs = (await getAllSubscriptions(user)).filter((s) => s.user_id !== user.twitch_id);
    const ids = subs.map((s) => s.user_id);
    if (subs.length) {
      await sql`
        INSERT INTO entries (giveaway_id, user_id, login, display_name, tier, is_gift)
        SELECT ${g.id}::int, u.user_id, u.login, u.display_name, u.tier, u.is_gift
        FROM unnest(
          ${ids}::text[],
          ${subs.map((s) => s.user_login)}::text[],
          ${subs.map((s) => s.user_name || s.user_login)}::text[],
          ${subs.map((s) => s.tier)}::text[],
          ${subs.map((s) => s.is_gift)}::boolean[]
        ) AS u(user_id, login, display_name, tier, is_gift)
        ON CONFLICT (giveaway_id, user_id) DO UPDATE SET
          tier = EXCLUDED.tier, is_gift = EXCLUDED.is_gift,
          login = EXCLUDED.login, display_name = EXCLUDED.display_name`;
    }
    // quem deixou de ser sub perde o status (continua participando se digitou o comando)
    await sql`
      UPDATE entries SET tier = NULL, is_gift = false
      WHERE giveaway_id = ${g.id} AND tier IS NOT NULL AND NOT (user_id = ANY(${ids}::text[]))`;
    await sql`
      UPDATE giveaways SET subs_synced_at = now(), subs_count = ${subs.length}, subs_sync_error = NULL
      WHERE id = ${g.id}`;
    return subs.length;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao buscar subs";
    await sql`UPDATE giveaways SET subs_sync_error = ${msg} WHERE id = ${g.id}`;
    throw err;
  }
}

// ───────────────────────── quem está assistindo ─────────────────────────

/** De quanto em quanto tempo a lista de subs é renovada junto com a de quem está na live. */
const SUBS_REFRESH_MS = 5 * 60_000;

/**
 * Puxa quem está na live agora e marca como presente; quem saiu fica como ausente.
 * Aproveita para renovar a lista de subs de vez em quando (pega quem assinou durante a live).
 */
export async function syncViewers(sql: Sql, user: UserRow, g: GiveawayDTO): Promise<{ count: number; warning?: string }> {
  let warning: string | undefined;
  const subsAge = g.subs_synced_at ? Date.now() - new Date(g.subs_synced_at).getTime() : Infinity;
  if (subsAge > SUBS_REFRESH_MS) {
    try {
      await syncSubs(sql, user, g);
    } catch (err) {
      warning = `Não consegui atualizar os subs: ${err instanceof Error ? err.message : err}`;
    }
  }

  try {
    const { chatters, total } = await getAllChatters(user);
    const list = chatters.filter((c) => c.user_id !== user.twitch_id);
    const ids = list.map((c) => c.user_id);
    if (list.length) {
      await sql`
        INSERT INTO entries (giveaway_id, user_id, login, display_name, present, last_seen_at)
        SELECT ${g.id}::int, u.user_id, u.login, u.display_name, true, now()
        FROM unnest(
          ${ids}::text[],
          ${list.map((c) => c.user_login)}::text[],
          ${list.map((c) => c.user_name || c.user_login)}::text[]
        ) AS u(user_id, login, display_name)
        ON CONFLICT (giveaway_id, user_id) DO UPDATE SET
          present = true, last_seen_at = now(),
          login = EXCLUDED.login, display_name = EXCLUDED.display_name`;
    }
    await sql`
      UPDATE entries SET present = false
      WHERE giveaway_id = ${g.id} AND present AND NOT (user_id = ANY(${ids}::text[]))`;
    await sql`
      UPDATE giveaways SET viewers_synced_at = now(), viewers_count = ${total}, viewers_sync_error = NULL
      WHERE id = ${g.id}`;
    return { count: list.length, warning };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao buscar quem está na live";
    await sql`UPDATE giveaways SET viewers_sync_error = ${msg} WHERE id = ${g.id}`;
    throw err;
  }
}

// ───────────────────────── sorteio ─────────────────────────

function randomFloat(): number {
  const buf = new Uint32Array(2);
  crypto.getRandomValues(buf);
  // 53 bits de aleatoriedade criptográfica → [0, 1)
  return (buf[0] * 2 ** 21 + (buf[1] >>> 11)) / 2 ** 53;
}

export function pickWeighted<T extends { weight: number }>(pool: T[]): T | null {
  const total = pool.reduce((a, e) => a + e.weight, 0);
  if (total <= 0) return null;
  let r = randomFloat() * total;
  for (const e of pool) {
    r -= e.weight;
    if (r < 0) return e;
  }
  return pool[pool.length - 1];
}

export function tierName(t: Tier | null): string {
  return t === "3000" ? "Tier 3" : t === "2000" ? "Tier 2" : "Tier 1";
}
