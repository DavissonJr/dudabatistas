import "server-only";
import type { Sql } from "./db";
import type { PlatformSettings } from "./platform-settings";

/** Envios por pessoa em cada semana. */
export const CLIPS_PER_WEEK = 3;
/** Idade máxima do clipe na hora do envio. */
export const CLIP_DAYS = 14;

export interface ClipRow {
  id: number;
  slug: string;
  title: string;
  thumbnail: string;
  seconds: number;
  user_id: string;
  sender: string;
  votes: number;
  mine: boolean;
  removed: boolean;
  tiktok_url: string | null;
}

export interface WinnerRow extends ClipRow {
  /** dia/mês da segunda e do domingo */
  from: string;
  to: string;
  last: boolean;
}

/** Aceita clips.twitch.tv/X, twitch.tv/canal/clip/X, m.twitch.tv/clip/X e o link do player. */
export function clipSlug(link: string): string | null {
  const m = link.trim().match(/^(?:https?:\/\/)?(?:clips\.twitch\.tv\/(?:embed\?clip=)?|(?:www\.|m\.)?twitch\.tv\/(?:\w+\/)?clip\/)([\w-]{5,150})(?:[?&#/].*)?$/i);
  return m ? m[1] : null;
}

export const clipUrl = (slug: string) => `https://clips.twitch.tv/${slug}`;

export async function closeClipWeeks(sql: Sql, s: PlatformSettings) {
  await sql`SELECT pf_clip_close(${s.clip_prize})`;
}

/** Clipes desta semana, do mais votado para o menos. */
export async function weekClips(sql: Sql, me: string | null, withRemoved = false): Promise<ClipRow[]> {
  return (await sql`
    SELECT c.id, c.slug, c.title, c.thumbnail, c.seconds, c.user_id, c.removed, c.tiktok_url, p.display_name AS sender,
      (SELECT count(*)::int FROM clip_votes v JOIN players e ON e.twitch_id = v.user_id AND NOT e.blocked WHERE v.clip_id = c.id) AS votes,
      EXISTS (SELECT 1 FROM clip_votes v WHERE v.clip_id = c.id AND v.user_id = ${me}) AS mine
    FROM clips c JOIN players p ON p.twitch_id = c.user_id
    WHERE c.week = pf_week() AND (${withRemoved} OR (NOT c.removed AND NOT p.blocked))
    ORDER BY c.removed, votes DESC, c.id`) as ClipRow[];
}

/** Vencedores das semanas fechadas, do mais recente para o mais antigo. */
export async function clipWinners(sql: Sql, limit: number, withRemoved = false): Promise<WinnerRow[]> {
  return (await sql`
    SELECT c.id, c.slug, c.title, c.thumbnail, c.seconds, c.user_id, c.removed, c.tiktok_url, p.display_name AS sender,
      k.votes, false AS mine, to_char(k.week, 'DD/MM') AS from, to_char(k.week + 6, 'DD/MM') AS to, k.week = pf_week() - 7 AS last
    FROM clip_weeks k JOIN clips c ON c.id = k.clip_id JOIN players p ON p.twitch_id = c.user_id
    WHERE ${withRemoved} OR (NOT c.removed AND NOT p.blocked)
    ORDER BY k.week DESC LIMIT ${limit}`) as WinnerRow[];
}
