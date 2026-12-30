import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db, type Sql } from "./db";
import { channelLogin } from "./env";
import { cleanSettings, type PlatformSettings } from "./platform-settings";
import { readSession } from "./session";
import type { TwitchUser, UserRow } from "./twitch";
import { toMon, type MonRow } from "./pokemon/dex";
import type { MonDTO } from "./pokemon/meta";

export interface PlayerRow {
  twitch_id: string;
  login: string;
  display_name: string;
  profile_image: string | null;
  twitch_created_at: Date | null;
  registered_at: Date | null;
  specialty: string | null;
  points: number;
  watch_minutes: number;
  sub_tier: string | null;
  rating: number;
  wins: number;
  losses: number;
  blocked: boolean;
  /** a dona do canal: `points` vem como infinito, e ela não aparece nos rankings de presença */
  streamer: boolean;
  streak: number;
  best_streak: number;
  /** último dia de live que contou para a sequência (id em lives) */
  streak_live: number | null;
  last_seen_at: Date;
}

export interface ChannelState {
  settings: PlatformSettings;
  live: boolean;
  live_title: string | null;
  live_game: string | null;
  live_viewers: number | null;
  minute_at: Date | null;
  next_spawn_at: Date | null;
  overlay_key: string;
  last_follower: string | null;
  last_sub: string | null;
  last_donate: string | null;
  last_donate_info: string | null;
}

export async function getChannel(sql: Sql): Promise<ChannelState> {
  const [row] = (await sql`SELECT * FROM channel_state WHERE id = 1`) as ChannelState[];
  // sem notícia da Twitch há mais de 5 min (painel fechado): não dá para afirmar que está ao vivo
  const fresh = !!row.minute_at && Date.now() - new Date(row.minute_at).getTime() < 5 * 60_000;
  return { ...row, live: row.live && fresh, settings: cleanSettings(row.settings) };
}

/** Conta da dona do canal (a única que consegue ler chatters, subs e falar no chat por ela). */
export async function getOwner(sql: Sql): Promise<UserRow | null> {
  const rows = (await sql`SELECT * FROM users WHERE login = ${channelLogin()}`) as UserRow[];
  return rows[0] ?? null;
}

export async function registerPlayer(sql: Sql, me: TwitchUser): Promise<void> {
  await sql`
    INSERT INTO players (twitch_id, login, display_name, profile_image, twitch_created_at, registered_at)
    VALUES (${me.id}, ${me.login}, ${me.display_name}, ${me.profile_image_url}, ${me.created_at ?? null}, now())
    ON CONFLICT (twitch_id) DO UPDATE SET
      login = EXCLUDED.login, display_name = EXCLUDED.display_name, profile_image = EXCLUDED.profile_image,
      twitch_created_at = coalesce(EXCLUDED.twitch_created_at, players.twitch_created_at),
      registered_at = coalesce(players.registered_at, now()), last_seen_at = now()`;
}

/** Reconhece a conta da dona do canal, que joga com pontos infinitos. O banco também sabe: pf_points não desconta nada dela. */
export async function withStreamer(sql: Sql, p: PlayerRow): Promise<PlayerRow> {
  if (p.login !== channelLogin()) return p;
  if (!p.streamer) await sql`UPDATE players SET streamer = true WHERE twitch_id = ${p.twitch_id}`;
  return { ...p, streamer: true, points: Infinity };
}

export const getPlayer = cache(async (): Promise<PlayerRow | null> => {
  const s = await readSession();
  if (!s) return null;
  const sql = await db();
  const find = async () => ((await sql`SELECT * FROM players WHERE twitch_id = ${s.uid}`) as PlayerRow[])[0] ?? null;
  const player = await find();
  if (player) return withStreamer(sql, player);
  // quem já estava logado no painel antes da plataforma existir
  await sql`
    INSERT INTO players (twitch_id, login, display_name, profile_image, registered_at)
    SELECT twitch_id, login, display_name, profile_image, now() FROM users WHERE twitch_id = ${s.uid}
    ON CONFLICT DO NOTHING`;
  const created = await find();
  return created && withStreamer(sql, created);
});

/** Para páginas que só fazem sentido logado. */
export async function requirePlayer(): Promise<PlayerRow> {
  return (await getPlayer()) ?? redirect("/?entrar=1");
}

export async function getMons(sql: Sql, ownerId: string): Promise<MonDTO[]> {
  const rows = (await sql`
    SELECT p.*, l.id AS listing_id FROM pokemon p
    LEFT JOIN listings l ON l.pokemon_id = p.id AND l.status = 'open'
    WHERE p.owner_id = ${ownerId}
    ORDER BY p.team_slot NULLS LAST, p.id DESC`) as MonRow[];
  return rows.map(toMon);
}
