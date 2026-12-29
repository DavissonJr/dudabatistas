import "server-only";
import { effectiveness, rand, species, statsAt, type MonRow } from "./dex";
import { MAX_LEVEL, xpToNext, type BattleHit, type BattleLog, type Gain } from "./meta";

function fighter(m: MonRow) {
  const s = species(m.species_id);
  const st = statsAt(s, m.level);
  return { ...st, max: st.hp, level: m.level, types: s.types };
}

/** Batalha automática: um pokémon por vez, o mais rápido bate primeiro, até um time cair. */
export function simulate(a: MonRow[], b: MonRow[]): { won: boolean; log: BattleLog } {
  const sides = [a.map(fighter), b.map(fighter)];
  const active = [0, 0];
  const hits: BattleHit[] = [];

  while (active[0] < sides[0].length && active[1] < sides[1].length) {
    const [x, y] = [sides[0][active[0]], sides[1][active[1]]];
    const first = x.spe === y.spe ? (rand() < 0.5 ? 0 : 1) : x.spe > y.spe ? 0 : 1;
    for (const side of [first, 1 - first] as (0 | 1)[]) {
      const other = (1 - side) as 0 | 1;
      const att = sides[side][active[side]];
      const def = sides[other][active[other]];
      // "sem efeito" ainda arranha, senão dois pokémon imunes um ao outro nunca terminariam
      const eff = Math.max(0.25, effectiveness(att.types, def.types));
      const base = (((2 * att.level) / 5 + 2) * 60 * (att.atk / def.def)) / 50 + 2;
      const dmg = Math.max(1, Math.round(base * 1.5 * eff * (0.8 + rand() * 0.25)));
      def.hp = Math.max(0, def.hp - dmg);
      hits.push({ side, from: active[side], to: active[other], dmg, hp: def.hp, eff });
      if (def.hp === 0) {
        active[other]++;
        break;
      }
    }
  }

  const team = (rows: MonRow[], i: 0 | 1) =>
    rows.map((m, k) => ({
      speciesId: m.species_id,
      name: species(m.species_id).name,
      level: m.level,
      shiny: m.shiny,
      hp: sides[i][k].max,
    }));
  return { won: active[0] < sides[0].length, log: { teams: [team(a, 0), team(b, 1)], hits } };
}

export function gainXp(m: { id: number; level: number; xp: number }, amount: number, max = MAX_LEVEL) {
  let { level } = m;
  let xp = m.xp + amount;
  while (level < max && xp >= xpToNext(level)) {
    xp -= xpToNext(level);
    level++;
  }
  return { id: m.id, level, xp: level >= max ? 0 : xp };
}

/** Experiência de um pokémon, com o antes e o depois para a tela do resultado. Quem já está em `max` fica como está. */
export function gainFor(m: MonRow, owner: string, xpWon: number, max = MAX_LEVEL): Gain {
  const s = species(m.species_id);
  const amount = m.level >= max ? 0 : xpWon;
  const { level, xp } = amount ? gainXp(m, amount, max) : m;
  return {
    id: m.id, owner, speciesId: s.id, name: s.name, shiny: m.shiny, amount, before: m.level, level, xp,
    evolves: s.evolutions.some(([, at]) => level >= at),
  };
}
