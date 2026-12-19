import "server-only";
import type { Sql } from "./db";
import type { PlatformSettings } from "./platform-settings";
import type { PlayerRow } from "./player";

// Sequência de dias de live. Quem conta é pf_attend, no banco; aqui só se lê para mostrar.

export interface StreakDay {
  id: number;
  /** dia/mês */
  day: string;
  state: "hit" | "missed" | "now";
}

export interface Streak {
  /** zero se a sequência já foi perdida */
  current: number;
  best: number;
  /** últimos dias de live, do mais antigo para o mais novo */
  days: StreakDay[];
  live: boolean;
  /** live no ar e o dia ainda não contou: minutos que faltam */
  left: number | null;
  /** faltou no último dia de live: se faltar de novo, recomeça */
  atRisk: boolean;
  /** pontos que o próximo dia vai dar */
  nextBonus: number;
}

interface Row {
  id: number;
  day: string;
  now: boolean;
  mine: number;
  counted: boolean;
}

export async function getStreak(sql: Sql, p: PlayerRow, s: PlatformSettings): Promise<Streak> {
  const rows = (await sql`
    SELECT l.id, to_char(l.day, 'DD/MM') AS day, l.last_seen_at > now() - interval '5 minutes' AS now,
      coalesce(a.minutes, 0) AS mine, coalesce(a.counted, false) AS counted
    FROM lives l LEFT JOIN attendance a ON a.live_id = l.id AND a.user_id = ${p.twitch_id}
    WHERE l.minutes >= 30 OR l.last_seen_at > now() - interval '5 minutes' OR a.counted
    ORDER BY l.id DESC LIMIT 7`) as Row[];

  const today = rows[0]?.now ? rows[0] : null;
  const pending = !!today && !today.counted;
  const missed = p.streak_live === null ? 0 : rows.filter((r) => r.id > p.streak_live! && !r.now).length;
  const current = p.streak_live !== null && missed <= 1 ? p.streak : 0;
  return {
    current,
    best: p.best_streak,
    days: rows.reverse().map((r) => ({ id: r.id, day: r.day, state: r.counted ? "hit" : r.now ? "now" : "missed" })),
    live: !!today,
    left: pending ? Math.max(1, s.streak_minutes - today.mine) : null,
    atRisk: current > 0 && missed === 1,
    nextBonus: Math.min(current + 1, s.streak_cap) * s.streak_bonus,
  };
}

export const daysText = (n: number) => `${n} ${n === 1 ? "dia de live" : "dias de live seguidos"}`;

/** O que falta fazer agora, em uma frase. */
export function streakHint(k: Streak, pointsName: string): string {
  const prize = k.nextBonus > 0 ? ` e ganhar ${k.nextBonus.toLocaleString("pt-BR")} ${pointsName}` : "";
  if (k.left !== null) {
    const warn = k.atRisk ? " Você faltou no último dia, então hoje não dá para perder." : "";
    return `Assista mais ${k.left} min da live de hoje para ${k.current ? `chegar a ${k.current + 1}` : "começar"}${prize}.${warn}`;
  }
  if (k.live) return `Hoje já contou! Volte no próximo dia de live para chegar a ${k.current + 1}${prize}.`;
  if (k.atRisk) return `Você faltou no último dia de live. Venha no próximo para não perder a sequência${prize}.`;
  return `Venha no próximo dia de live para ${k.current ? `chegar a ${k.current + 1}` : "começar"}${prize}.`;
}

/** Resposta do !sequencia no chat. */
export function streakText(k: Streak, pointsName: string): string {
  const now = k.current ? `está com ${daysText(k.current)} 🔥` : "está sem sequência no momento.";
  const best = k.best > k.current ? ` Recorde: ${k.best}.` : "";
  return `${now}${best} ${streakHint(k, pointsName)}`;
}
