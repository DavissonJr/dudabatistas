import "server-only";
import data from "./dex.json";
import type { PlatformSettings } from "../platform-settings";
import type { MonDTO, SpawnDTO } from "./meta";

export interface Species {
  id: number;
  name: string;
  gen: number;
  types: string[];
  hp: number;
  atk: number;
  def: number;
  spe: number;
  rarity: number;
  evolutions: [number, number][];
}

type Raw = [number, string, number, string[], number, number, number, number, number, [number, number][]];

const { chart, dex: raw } = data as unknown as { chart: Record<string, Record<string, number>>; dex: Raw[] };

export const DEX: Species[] = raw.map(([id, name, gen, types, hp, atk, def, spe, rarity, evolutions]) => ({
  id, name, gen, types, hp, atk, def, spe, rarity, evolutions,
}));
const byId = new Map(DEX.map((s) => [s.id, s]));

export function species(id: number): Species {
  const s = byId.get(id);
  if (!s) throw new Error(`Pokémon ${id} não existe`);
  return s;
}

/** Procura por número ou nome ("25", "pikachu"). */
export function findSpecies(q: string): Species | null {
  const t = q.trim().toLowerCase();
  if (!t) return null;
  return byId.get(Number(t)) ?? DEX.find((s) => s.name.toLowerCase() === t) ?? null;
}

/** Multiplicador do melhor tipo do atacante contra o defensor. */
export function effectiveness(attacker: string[], defender: string[]): number {
  return Math.max(...attacker.map((a) => defender.reduce((m, d) => m * (chart[a]?.[d] ?? 1), 1)));
}

/** Número aleatório em [0, 1) com a mesma fonte criptográfica do sorteio. */
export function rand(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
}
export const randInt = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const pick = <T,>(list: T[]): T => list[Math.floor(rand() * list.length)];

export function statsAt(s: Species, level: number) {
  const st = (base: number) => Math.floor((2 * base * level) / 100) + 5;
  return { hp: Math.floor((2 * s.hp * level) / 100) + level + 10, atk: st(s.atk), def: st(s.def), spe: st(s.spe) };
}

export function power(s: Species, level: number): number {
  const t = statsAt(s, level);
  return t.hp + t.atk + t.def + t.spe;
}

const LEVELS: [number, number][] = [[3, 18], [10, 28], [18, 38], [30, 50], [50, 70]];

/** Escolhe qual pokémon aparece: primeiro a raridade, depois um pokémon dela. */
export function rollSpawn(s: PlatformSettings, opts: { rarity?: number; speciesId?: number } = {}) {
  let sp: Species;
  if (opts.speciesId) {
    sp = species(opts.speciesId);
  } else {
    const pool = DEX.filter((d) => d.gen <= s.max_generation);
    let rarity = opts.rarity;
    if (rarity === undefined) {
      let r = rand() * s.rarity_weights.reduce((a, b) => a + b, 0);
      rarity = s.rarity_weights.findIndex((w) => (r -= w) < 0);
      if (rarity < 0) rarity = 0;
    }
    sp = pick(pool.filter((d) => d.rarity === rarity));
  }
  return {
    species: sp,
    level: randInt(...LEVELS[sp.rarity]),
    shiny: s.shiny_odds > 0 && rand() * s.shiny_odds < 1,
  };
}

/** Chance final de captura, em %: bola, especialidade do treinador e nível do primeiro pokémon do time. */
export function effectiveCatchRate(base: number, b: { ball: number; specialty: boolean; leadLevel: number }): number {
  if (base <= 0 || base >= 100) return base;
  return Math.min(95, base * b.ball * (b.specialty ? 1.25 : 1) * (1 + b.leadLevel / 200));
}

export interface MonRow {
  id: number;
  species_id: number;
  level: number;
  xp: number;
  shiny: boolean;
  team_slot: number | null;
  listing_id?: number | null;
}

export function toMon(r: MonRow): MonDTO {
  const s = species(r.species_id);
  return {
    id: r.id,
    speciesId: s.id,
    name: s.name,
    types: s.types,
    rarity: s.rarity,
    level: r.level,
    xp: r.xp,
    shiny: r.shiny,
    power: power(s, r.level),
    teamSlot: r.team_slot,
    listingId: r.listing_id ?? null,
    evolutions: s.evolutions.map(([id, level]) => ({ id, level, name: species(id).name })),
  };
}

export interface SpawnRow {
  id: number;
  species_id: number;
  level: number;
  shiny: boolean;
  ends_at: string | Date;
}

export function toSpawn(r: SpawnRow): SpawnDTO {
  const s = species(r.species_id);
  return {
    id: r.id,
    speciesId: s.id,
    name: s.name,
    types: s.types,
    rarity: s.rarity,
    level: r.level,
    shiny: r.shiny,
    endsAt: new Date(r.ends_at).toISOString(),
  };
}
