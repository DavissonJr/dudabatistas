// Gera src/lib/pokemon/dex.json a partir dos dados públicos da PokeAPI.
// Só precisa rodar de novo se quiser atualizar a lista: node scripts/build-dex.mjs
import { writeFileSync } from "node:fs";

const BASE = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv";

async function csv(name) {
  const res = await fetch(`${BASE}/${name}.csv`);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const [head, ...lines] = (await res.text()).trim().split(/\r?\n/);
  const cols = head.split(",");
  return lines.map((l) => {
    const v = l.split(",");
    return Object.fromEntries(cols.map((c, i) => [c, v[i]]));
  });
}

const [species, names, ptypes, stats, evolutions, types, efficacy] = await Promise.all(
  ["pokemon_species", "pokemon_species_names", "pokemon_types", "pokemon_stats", "pokemon_evolution", "types", "type_efficacy"].map(csv),
);

const typeName = Object.fromEntries(types.map((t) => [t.id, t.identifier]));
const en = Object.fromEntries(names.filter((n) => n.local_language_id === "9").map((n) => [n.pokemon_species_id, n.name]));
const typesOf = {};
for (const t of ptypes) (typesOf[t.pokemon_id] ??= [])[Number(t.slot) - 1] = typeName[t.type_id];
const statsOf = {};
for (const s of stats) (statsOf[s.pokemon_id] ??= {})[s.stat_id] = Number(s.base_stat);
const minLevel = {};
for (const e of evolutions) {
  const lv = Number(e.minimum_level) || 0;
  if (lv) minLevel[e.evolved_species_id] = Math.min(minLevel[e.evolved_species_id] ?? 999, lv);
}
const parentOf = Object.fromEntries(species.map((s) => [s.id, s.evolves_from_species_id]));

function rarity(s, bst) {
  if (s.is_legendary === "1" || s.is_mythical === "1") return 4;
  const cr = Number(s.capture_rate);
  if (bst >= 570) return 3;
  if (bst >= 480 || cr <= 45) return 2;
  if (bst >= 380 || cr <= 120) return 1;
  return 0;
}

// [id, nome, geração, tipos, hp, ataque, defesa, velocidade, raridade, [[evolui para, nível]]]
const dex = species
  .map((s) => {
    const st = statsOf[s.id];
    const bst = [1, 2, 3, 4, 5, 6].reduce((a, k) => a + st[k], 0);
    const evo = species
      .filter((e) => e.evolves_from_species_id === s.id)
      // evoluções por pedra/troca/amizade viram evolução por nível
      .map((e) => [Number(e.id), minLevel[e.id] ?? (parentOf[s.id] ? 36 : 25)]);
    return [
      Number(s.id), en[s.id] ?? s.identifier, Number(s.generation_id), typesOf[s.id].filter(Boolean),
      st[1], Math.max(st[2], st[4]), Math.round((st[3] + st[5]) / 2), st[6], rarity(s, bst), evo,
    ];
  })
  .sort((a, b) => a[0] - b[0]);

// multiplicadores diferentes de 1x: chart[atacante][defensor]
const chart = {};
for (const e of efficacy) {
  const f = Number(e.damage_factor) / 100;
  const a = typeName[e.damage_type_id];
  const d = typeName[e.target_type_id];
  if (f !== 1) (chart[a] ??= {})[d] = f;
}

writeFileSync(
  new URL("../src/lib/pokemon/dex.json", import.meta.url),
  `{"chart":${JSON.stringify(chart)},\n"dex":[\n${dex.map((d) => JSON.stringify(d)).join(",\n")}\n]}\n`,
);
console.log(dex.length, "pokémon;", [0, 1, 2, 3, 4].map((r) => dex.filter((d) => d[8] === r).length).join("/"));
