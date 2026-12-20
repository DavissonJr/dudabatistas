// Configurações da plataforma que a Duda pode mudar em Painel → Ajustes.
import { DEFAULT_SETTINGS } from "./defaults";

export interface PlatformSettings {
  points_name: string;
  /** ganha `points_amount` a cada `points_minutes` minutos assistidos */
  points_amount: number;
  points_minutes: number;
  mult_t1: number;
  mult_t2: number;
  mult_t3: number;
  /** contas da Twitch mais novas que isso não ganham pontos (evita conta fake) */
  min_account_days: number;
  /** sequência: minutos para o dia contar, pontos por dia seguido e a partir de que dia o bônus para de crescer */
  streak_minutes: number;
  streak_bonus: number;
  streak_cap: number;
  /** prêmio de quem enviou o clipe da semana */
  clip_prize: number;
  ignored_users: string;
  announce_redemptions: boolean;

  /** desligado, nenhum pokémon aparece e o comando de captura é ignorado (botão em Ao vivo) */
  captures_enabled: boolean;
  spawn_auto: boolean;
  spawn_min_minutes: number;
  spawn_max_minutes: number;
  spawn_seconds: number;
  spawn_command: string;
  max_generation: number;
  /** pesos e chances na ordem: comum, incomum, raro, épico, lendário */
  rarity_weights: number[];
  catch_rates: number[];
  /** pontos por captura, na mesma ordem; shiny vale o dobro */
  catch_rewards: number[];
  shiny_odds: number;
  great_cost: number;
  ultra_cost: number;
  /** minutos de live sem épico/lendário até o próximo vir garantido (0 = sem garantia) */
  epic_every: number;
  legendary_every: number;

  /** cartão da overlay do OBS, em pixels numa tela de 1920×1080 */
  overlay_right: number;
  overlay_top: number;
  overlay_size: number;
  overlay_shiny: boolean;

  market_enabled: boolean;
  market_fee: number;
  arena_enabled: boolean;
  arena_daily: number;
  arena_reward: number;

  /** Pontos do Canal da Twitch → pontos da plataforma */
  bridge_reward_id: string;
  bridge_points: number;
}

export const PLATFORM_DEFAULTS: PlatformSettings = {
  points_name: "Dudacoins",
  points_amount: 10,
  points_minutes: 5,
  mult_t1: 1.5,
  mult_t2: 2,
  mult_t3: 3,
  min_account_days: 7,
  streak_minutes: 15,
  streak_bonus: 10,
  streak_cap: 5,
  clip_prize: 500,
  ignored_users: DEFAULT_SETTINGS.ignored_users,
  announce_redemptions: true,

  captures_enabled: true,
  spawn_auto: true,
  spawn_min_minutes: 10,
  spawn_max_minutes: 20,
  spawn_seconds: 120,
  spawn_command: "!capturar",
  max_generation: 4,
  rarity_weights: [50, 28, 16, 5, 1],
  catch_rates: [70, 50, 30, 15, 5],
  // pequeno perto dos 120 por hora assistindo: capturando tudo, uns 17 a mais por hora, e os preços da loja continuam valendo
  catch_rewards: [2, 5, 15, 50, 200],
  shiny_odds: 100,
  great_cost: 30,
  ultra_cost: 80,
  epic_every: 90,
  legendary_every: 360,

  // à esquerda do chat e abaixo do tempo da Zona Dimensional, no layout atual da Duda
  overlay_right: 320,
  overlay_top: 120,
  overlay_size: 68,
  overlay_shiny: true,

  market_enabled: true,
  market_fee: 5,
  arena_enabled: true,
  arena_daily: 10,
  arena_reward: 5,

  bridge_reward_id: "",
  bridge_points: 100,
};

const num = (v: unknown, def: number, min: number, max: number, int = true): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(",", ".")) : NaN;
  if (!Number.isFinite(n)) return def;
  const c = Math.min(max, Math.max(min, n));
  return int ? Math.round(c) : Math.round(c * 100) / 100;
};
const bool = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);
const text = (v: unknown, def: string, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : def);

/** Completa o que faltar com o padrão e segura valores fora do limite. */
export function cleanSettings(raw: unknown): PlatformSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = PLATFORM_DEFAULTS;
  const list = (v: unknown, def: number[], max: number) =>
    def.map((x, i) => num(Array.isArray(v) ? v[i] : undefined, x, 0, max, false));

  let command = text(r.spawn_command, d.spawn_command, 25).split(/\s+/)[0].toLowerCase();
  if (!command.startsWith("!")) command = `!${command}`;
  if (command.length < 2) command = d.spawn_command;

  const min = num(r.spawn_min_minutes, d.spawn_min_minutes, 1, 240);
  const weights = list(r.rarity_weights, d.rarity_weights, 1000);
  return {
    points_name: text(r.points_name, d.points_name, 24) || d.points_name,
    points_amount: num(r.points_amount, d.points_amount, 0, 10_000),
    points_minutes: num(r.points_minutes, d.points_minutes, 1, 120),
    mult_t1: num(r.mult_t1, d.mult_t1, 1, 20, false),
    mult_t2: num(r.mult_t2, d.mult_t2, 1, 20, false),
    mult_t3: num(r.mult_t3, d.mult_t3, 1, 20, false),
    min_account_days: num(r.min_account_days, d.min_account_days, 0, 365),
    streak_minutes: num(r.streak_minutes, d.streak_minutes, 1, 240),
    streak_bonus: num(r.streak_bonus, d.streak_bonus, 0, 10_000),
    streak_cap: num(r.streak_cap, d.streak_cap, 1, 365),
    clip_prize: num(r.clip_prize, d.clip_prize, 0, 1_000_000),
    ignored_users: text(r.ignored_users, d.ignored_users, 4000),
    announce_redemptions: bool(r.announce_redemptions, d.announce_redemptions),
    captures_enabled: bool(r.captures_enabled, d.captures_enabled),
    spawn_auto: bool(r.spawn_auto, d.spawn_auto),
    spawn_min_minutes: min,
    spawn_max_minutes: Math.max(min, num(r.spawn_max_minutes, d.spawn_max_minutes, 1, 480)),
    spawn_seconds: num(r.spawn_seconds, d.spawn_seconds, 20, 900),
    spawn_command: command,
    max_generation: num(r.max_generation, d.max_generation, 1, 9),
    rarity_weights: weights.some((w) => w > 0) ? weights : d.rarity_weights,
    catch_rates: list(r.catch_rates, d.catch_rates, 100),
    catch_rewards: list(r.catch_rewards, d.catch_rewards, 100_000).map(Math.round),
    shiny_odds: num(r.shiny_odds, d.shiny_odds, 0, 100_000),
    great_cost: num(r.great_cost, d.great_cost, 0, 1_000_000),
    ultra_cost: num(r.ultra_cost, d.ultra_cost, 0, 1_000_000),
    epic_every: num(r.epic_every, d.epic_every, 0, 10_000),
    legendary_every: num(r.legendary_every, d.legendary_every, 0, 10_000),
    overlay_right: num(r.overlay_right, d.overlay_right, 0, 1800),
    overlay_top: num(r.overlay_top, d.overlay_top, 0, 1000),
    overlay_size: num(r.overlay_size, d.overlay_size, 30, 150),
    overlay_shiny: bool(r.overlay_shiny, d.overlay_shiny),
    market_enabled: bool(r.market_enabled, d.market_enabled),
    market_fee: num(r.market_fee, d.market_fee, 0, 50),
    arena_enabled: bool(r.arena_enabled, d.arena_enabled),
    arena_daily: num(r.arena_daily, d.arena_daily, 0, 200),
    arena_reward: num(r.arena_reward, d.arena_reward, 0, 10_000),
    bridge_reward_id: text(r.bridge_reward_id, "", 100),
    bridge_points: num(r.bridge_points, d.bridge_points, 1, 1_000_000),
  };
}
