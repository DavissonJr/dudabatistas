// Nomes, cores e imagens dos pokémon. Pode ser usado no navegador (não carrega a lista inteira).

export const TYPES: Record<string, { label: string; color: string; title: string }> = {
  normal: { label: "Normal", color: "#b9b3a3", title: "Treinador Nato" },
  fire: { label: "Fogo", color: "#ff8a4c", title: "Mestre das Chamas" },
  water: { label: "Água", color: "#5fb0ff", title: "Mestre das Marés" },
  grass: { label: "Planta", color: "#6fd67a", title: "Guardião da Floresta" },
  electric: { label: "Elétrico", color: "#ffd84d", title: "Mestre do Trovão" },
  ice: { label: "Gelo", color: "#8fe5f2", title: "Mestre da Nevasca" },
  fighting: { label: "Lutador", color: "#f0705f", title: "Mestre do Dojo" },
  poison: { label: "Venenoso", color: "#c77be0", title: "Mestre das Toxinas" },
  ground: { label: "Terra", color: "#dcb06a", title: "Senhor do Deserto" },
  flying: { label: "Voador", color: "#a9b8ff", title: "Dono dos Céus" },
  psychic: { label: "Psíquico", color: "#ff86b3", title: "Mente Suprema" },
  bug: { label: "Inseto", color: "#b5d24a", title: "Caçador de Insetos" },
  rock: { label: "Pedra", color: "#cbbd80", title: "Coração de Pedra" },
  ghost: { label: "Fantasma", color: "#a58bea", title: "Amigo dos Fantasmas" },
  dragon: { label: "Dragão", color: "#8f83ff", title: "Domador de Dragões" },
  dark: { label: "Sombrio", color: "#a3948c", title: "Mestre das Sombras" },
  steel: { label: "Aço", color: "#b3c3d1", title: "Punho de Aço" },
  fairy: { label: "Fada", color: "#ffaee0", title: "Encanto de Fada" },
};

export const RARITIES = [
  { label: "Comum", color: "#6f6288" },
  { label: "Incomum", color: "#1f7a49" },
  { label: "Raro", color: "#2a67b0" },
  { label: "Épico", color: "#7c50cc" },
  { label: "Lendário", color: "#c23c83" },
] as const;
export const EPIC = 3;
export const LEGENDARY = 4;

export const BALLS = {
  poke: { label: "Poké Ball", word: "", bonus: 1 },
  great: { label: "Great Ball", word: "great", bonus: 1.5 },
  ultra: { label: "Ultra Ball", word: "ultra", bonus: 2 },
} as const;
export type Ball = keyof typeof BALLS;

/** Pontos de quem captura: o valor da raridade, em dobro se for shiny. */
export const catchReward = (rewards: number[], rarity: number, shiny: boolean) => (rewards[rarity] ?? 0) * (shiny ? 2 : 1);

/** Iniciais que o viewer pode escolher ao criar o personagem. */
export const STARTERS = [1, 4, 7, 25, 133, 152, 155, 158, 252, 255, 258, 387, 390, 393];

const SPRITES = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";
/** Pixel art pequena, para listas. */
export const spriteUrl = (id: number, shiny = false) => `${SPRITES}/${shiny ? "shiny/" : ""}${id}.png`;
/** Arte grande, para destaque. */
export const artUrl = (id: number, shiny = false) =>
  `${SPRITES}/other/official-artwork/${shiny ? "shiny/" : ""}${id}.png`;

export const MAX_LEVEL = 100;
/** nas batalhas automáticas o pokémon só sobe até aqui; depois, só no duelo por turnos */
export const AUTO_MAX_LEVEL = 50;
export const xpToNext = (level: number) => 20 + level * 6;

export interface MonDTO {
  id: number;
  speciesId: number;
  name: string;
  types: string[];
  rarity: number;
  level: number;
  xp: number;
  shiny: boolean;
  power: number;
  teamSlot: number | null;
  /** id do anúncio aberto no mercado */
  listingId: number | null;
  evolutions: { id: number; name: string; level: number }[];
}

export interface SpawnDTO {
  id: number;
  speciesId: number;
  name: string;
  types: string[];
  rarity: number;
  level: number;
  shiny: boolean;
  endsAt: string;
}

/** Nome do golpe especial de cada tipo na arena. */
export const SPECIALS: Record<string, string> = {
  normal: "Hiper Raio", fire: "Lança-chamas", water: "Hidro Bomba", grass: "Raio Solar", electric: "Trovão", ice: "Nevasca",
  fighting: "Mega Soco", poison: "Bomba de Lodo", ground: "Terremoto", flying: "Ataque Aéreo", psychic: "Psíquico", bug: "Zumbido",
  rock: "Deslize de Pedras", ghost: "Bola Sombria", dragon: "Garra de Dragão", dark: "Pulso Sombrio", steel: "Cauda de Ferro",
  fairy: "Explosão Lunar",
};

/** O que um pokémon ganhou numa batalha. level e xp são de depois dela. */
export interface Gain {
  id: number;
  owner: string;
  speciesId: number;
  name: string;
  shiny: boolean;
  amount: number;
  before: number;
  level: number;
  xp: number;
  evolves: boolean;
}

/** Um golpe da batalha automática. side 0 = desafiante, 1 = desafiado. */
export interface BattleHit {
  side: 0 | 1;
  /** posição de quem bate e de quem apanha em cada time */
  from: number;
  to: number;
  dmg: number;
  hp: number;
  eff: number;
}
export interface BattleMon {
  speciesId: number;
  name: string;
  level: number;
  shiny: boolean;
  hp: number;
}
export interface BattleLog {
  teams: [BattleMon[], BattleMon[]];
  hits: BattleHit[];
}

/** O mesmo combate visto pelo outro lado: quem assiste é sempre o time da esquerda. */
export const flipLog = (l: BattleLog): BattleLog => ({
  teams: [l.teams[1], l.teams[0]],
  hits: l.hits.map((h) => ({ ...h, side: (1 - h.side) as 0 | 1 })),
});
