// Regras do duelo por turnos: os dois escolhem em segredo e as jogadas são reveladas juntas.
// Não usa banco nem rede. O navegador importa daqui os tipos e os tempos da animação; quem resolve o turno é o servidor.

export type Move = "attack" | "defend" | "charge" | "special";
/** "mon:N" põe em campo o pokémon da posição N: escolha inicial, troca ou substituto de quem caiu. */
export type Pick = Move | `mon:${number}`;
export type Role = "fast" | "strong" | "tank";
export type SideIx = 0 | 1;

export interface Fighter {
  /** id na coleção; nulo nos pokémon do robô */
  mon: number | null;
  speciesId: number;
  name: string;
  types: string[];
  level: number;
  shiny: boolean;
  role: Role;
  hp: number;
  max: number;
  atk: number;
  def: number;
  spe: number;
}

export interface Side {
  team: Fighter[];
  /** -1 antes da escolha inicial */
  active: number;
  /** quais pokémon o adversário já viu */
  shown: boolean[];
  energy: number;
  /** turnos até poder trocar de novo */
  cooldown: number;
  /** escolhas seguidas perdidas por tempo */
  afk: number;
}

export type DuelEvent =
  | { k: "auto"; side: SideIx }
  | { k: "reveal"; picks: [Pick, Pick] }
  | { k: "enter"; side: SideIx; to: number }
  | { k: "hit"; side: SideIx; move: "attack" | "charge" | "special" | "counter"; type: string; dmg: number; hp: number; eff: number; blocked: boolean }
  | { k: "stop"; side: SideIx }
  | { k: "calm" }
  | { k: "faint"; side: SideIx };

export interface Snapshot {
  active: [number, number];
  hp: [number[], number[]];
}

export interface DuelState {
  phase: "lead" | "turn" | "replace" | "done";
  turn: number;
  sides: [Side, Side];
  /** como estava antes de `events`, para a tela animar a partir dali */
  before: Snapshot;
  events: DuelEvent[];
  /** nulo com phase "done": os dois sumiram e ninguém ganhou */
  winner: SideIx | null;
  reason: "ko" | "afk" | "quit" | "time" | null;
}

export interface Env {
  rand: () => number;
  /** multiplicador do melhor tipo do atacante contra o defensor */
  eff: (attacker: string[], defender: string[]) => number;
}

export const ENERGY_MAX = 3;
export const AFK_LIMIT = 3;
export const TURN_SECONDS = 10;
/** a escolha inicial é mais longa: quem foi desafiado ainda está abrindo a tela */
export const LEAD_SECONDS = 20;
/** folga para a rede: o servidor espera um pouco além do que o cronômetro mostra */
export const GRACE_MS = 1500;
export const FURY_TURN = 15;
const MAX_TURN = 40;

const POWER = { attack: 30, blocked: 6, punish: 42, charge: 54, counter: 38, special: 62 };

export const ROLES: Record<Role, { label: string; hint: string }> = {
  fast: { label: "Veloz", hint: "Se os dois atacarem, bate primeiro e mais forte" },
  strong: { label: "Forte", hint: "Carregar causa mais dano" },
  tank: { label: "Resistente", hint: "Defender devolve mais dano" },
};

export const eventMs = (e: DuelEvent) => (e.k === "reveal" ? 1300 : e.k === "hit" ? 1000 : 750);
export const animMs = (events: DuelEvent[]) => events.reduce((a, e) => a + eventMs(e), 0);
export const phaseSeconds = (phase: DuelState["phase"]) => (phase === "lead" ? LEAD_SECONDS : TURN_SECONDS);
export const windowMs = (s: DuelState) => phaseSeconds(s.phase) * 1000 + animMs(s.events) + GRACE_MS;

export const monPick = (i: number): Pick => `mon:${i}`;
export const monOf = (p: Pick): number | null => (p.startsWith("mon:") ? Number(p.slice(4)) : null);

/**
 * Todos lutam quase iguais: os atributos são puxados para a média, e o nível só aumenta o dano, em até 10%.
 * Assim, acertar a jogada do outro vale mais que ter o pokémon mais forte.
 */
export function makeFighter(
  s: { id: number; name: string; types: string[]; hp: number; atk: number; def: number; spe: number },
  m: { id: number | null; level: number; shiny: boolean },
): Fighter {
  const near = (v: number) => 75 + (Math.min(180, Math.max(20, v)) - 75) * 0.2;
  const bulk = (s.hp + s.def) / 2;
  const role: Role = s.spe >= s.atk && s.spe >= bulk ? "fast" : s.atk >= bulk ? "strong" : "tank";
  const hp = Math.round(near(s.hp) * 1.4);
  return {
    mon: m.id, speciesId: s.id, name: s.name, types: s.types, level: m.level, shiny: m.shiny, role,
    hp, max: hp, atk: near(s.atk), def: near(s.def), spe: s.spe,
  };
}

export function newDuel(a: Fighter[], b: Fighter[]): DuelState {
  const side = (team: Fighter[]): Side => ({ team, active: -1, shown: team.map(() => false), energy: 0, cooldown: 0, afk: 0 });
  const s: DuelState = {
    phase: "lead", turn: 0, sides: [side(a), side(b)], before: { active: [-1, -1], hp: [[], []] }, events: [], winner: null, reason: null,
  };
  s.before = snapshot(s);
  return s;
}

const snapshot = (s: DuelState): Snapshot => ({
  active: [s.sides[0].active, s.sides[1].active],
  hp: [s.sides[0].team.map((f) => f.hp), s.sides[1].team.map((f) => f.hp)],
});

/** Esta pessoa precisa escolher agora? Quando um pokémon cai, só o dono dele escolhe. */
export function needsPick(s: DuelState, i: SideIx): boolean {
  if (s.phase === "done") return false;
  if (s.phase === "replace") return s.sides[i].team[s.sides[i].active].hp === 0;
  return true;
}

export function legal(s: DuelState, i: SideIx, p: Pick): boolean {
  if (!needsPick(s, i)) return false;
  const me = s.sides[i];
  const to = monOf(p);
  if (to !== null) {
    if (!me.team[to] || me.team[to].hp === 0 || to === me.active) return false;
    return s.phase !== "turn" || me.cooldown === 0;
  }
  if (s.phase !== "turn") return false;
  return p === "attack" || p === "defend" || p === "charge" || (p === "special" && me.energy >= ENERGY_MAX);
}

const autoPick = (s: DuelState, i: SideIx): Pick =>
  s.phase === "turn" ? "defend" : monPick(s.sides[i].team.findIndex((f) => f.hp > 0));

/** O tipo pesa menos que nos jogos, menos no especial, onde ele pode virar a luta. */
function typeFactor(eff: number, special: boolean): number {
  if (eff >= 4) return special ? 1.7 : 1.4;
  if (eff >= 2) return special ? 1.5 : 1.25;
  if (eff >= 1) return 1;
  return eff >= 0.5 ? 0.8 : 0.65;
}

/** Resolve a escolha dos dois. `null` quer dizer que o tempo acabou: a pessoa defende sozinha. */
export function resolve(prev: DuelState, picks: [Pick | null, Pick | null], env: Env): DuelState {
  const s = structuredClone(prev);
  s.before = snapshot(prev);
  s.events = [];
  const ev = s.events;

  const chosen = ([0, 1] as const).map((i): Pick | null => {
    if (!needsPick(prev, i)) return null;
    const p = picks[i];
    if (p && legal(prev, i, p)) {
      s.sides[i].afk = 0;
      return p;
    }
    s.sides[i].afk++;
    ev.push({ k: "auto", side: i });
    return autoPick(prev, i);
  });

  const gone = ([0, 1] as const).filter((i) => s.sides[i].afk >= AFK_LIMIT);
  if (gone.length) return finish(s, gone.length === 2 ? null : other(gone[0]), "afk");

  const enter = (i: SideIx, to: number) => {
    s.sides[i].active = to;
    s.sides[i].shown[to] = true;
    ev.push({ k: "enter", side: i, to });
  };

  if (s.phase !== "turn") {
    for (const i of [0, 1] as const) if (chosen[i]) enter(i, monOf(chosen[i])!);
    if (s.phase === "lead") s.turn = 1;
    s.phase = "turn";
    return s;
  }

  const [p0, p1] = chosen as [Pick, Pick];
  ev.push({ k: "reveal", picks: [p0, p1] });
  const kind = [p0, p1].map((p) => (monOf(p) === null ? (p as Move) : "switch"));
  for (const i of [0, 1] as const) {
    s.sides[i].cooldown = Math.max(0, s.sides[i].cooldown - 1);
    if (kind[i] === "special") s.sides[i].energy = 0;
    if (kind[i] === "switch") {
      enter(i, monOf(chosen[i]!)!);
      s.sides[i].cooldown = 2;
    }
  }

  const on = (i: SideIx) => s.sides[i].team[s.sides[i].active];
  /** leu a jogada do outro: enche a barra do especial */
  const read = (i: SideIx) => { s.sides[i].energy = Math.min(ENERGY_MAX, s.sides[i].energy + 1); };
  const fury = 1 + 0.1 * Math.max(0, s.turn - FURY_TURN);
  const strike = (i: SideIx, move: "attack" | "charge" | "special" | "counter", base: number, blocked = false) => {
    const [a, d] = [on(i), on(other(i))];
    const type = a.types.reduce((best, t) => (env.eff([t], d.types) > env.eff([best], d.types) ? t : best));
    const eff = env.eff([type], d.types);
    const raw = base * (a.atk / d.def) * (1 + a.level / 1000) * typeFactor(eff, move === "special") * fury * (0.96 + env.rand() * 0.08);
    // um golpe defendido nunca derruba: defender na hora certa tem que valer a pena
    const dmg = Math.min(blocked && move === "attack" ? d.hp - 1 : d.hp, Math.max(1, Math.round(raw)));
    d.hp -= dmg;
    ev.push({ k: "hit", side: i, move, type, dmg, hp: d.hp, eff, blocked });
  };

  const [f0, f1] = [on(0), on(1)];
  const speed = (f0.role === "fast" ? 1000 : 0) + f0.spe - ((f1.role === "fast" ? 1000 : 0) + f1.spe);
  let first: SideIx = speed === 0 ? (env.rand() < 0.5 ? 0 : 1) : speed > 0 ? 0 : 1;
  // o especial sai antes de tudo
  if (kind[0] === "special" && kind[1] !== "special") first = 0;
  if (kind[1] === "special" && kind[0] !== "special") first = 1;

  for (const i of [first, other(first)]) {
    const j = other(i);
    const [mine, foe] = [kind[i], kind[j]];
    if (mine === "special") {
      strike(i, "special", POWER.special * (foe === "defend" ? 0.5 : 1), foe === "defend");
      if (foe === "defend") read(j);
      if (foe === "charge" && on(j).hp > 0) ev.push({ k: "stop", side: j });
    } else if (mine === "attack") {
      if (foe === "defend") {
        strike(i, "attack", POWER.blocked, true);
        read(j);
        strike(j, "counter", POWER.counter * (on(j).role === "tank" ? 1.2 : 1));
      } else if (foe === "charge") {
        strike(i, "attack", POWER.punish);
        read(i);
        if (on(j).hp > 0) ev.push({ k: "stop", side: j });
      } else {
        strike(i, "attack", POWER.attack * (foe === "attack" && on(i).role === "fast" ? 1.2 : 1));
      }
    } else if (mine === "charge" && foe !== "attack" && foe !== "special") {
      strike(i, "charge", POWER.charge * (on(i).role === "strong" ? 1.2 : 1));
      if (foe !== "charge") read(i);
    }
    if (on(0).hp === 0 || on(1).hp === 0) break;
  }
  if (!ev.some((e) => e.k === "hit" || e.k === "enter")) ev.push({ k: "calm" });

  s.turn++;
  for (const i of [0, 1] as const) {
    if (on(i).hp > 0) continue;
    ev.push({ k: "faint", side: i });
    if (s.sides[i].team.every((f) => f.hp === 0)) return finish(s, other(i), "ko");
    read(i); // perder um pokémon dá um empurrão para a virada
    s.sides[i].cooldown = 0;
    s.phase = "replace";
  }
  if (s.turn > MAX_TURN) {
    const life = (i: SideIx) => s.sides[i].team.reduce((a, f) => a + f.hp / f.max, 0);
    const d = life(0) - life(1);
    return finish(s, d === 0 ? (env.rand() < 0.5 ? 0 : 1) : d > 0 ? 0 : 1, "time");
  }
  return s;
}

export const other = (i: SideIx): SideIx => (i === 0 ? 1 : 0);

export function finish(s: DuelState, winner: SideIx | null, reason: DuelState["reason"]): DuelState {
  s.phase = "done";
  s.winner = winner;
  s.reason = reason;
  return s;
}

/** Robô de treino: joga com o que está na mesa, sem nunca olhar a escolha da pessoa. */
export function botPick(s: DuelState, i: SideIx, env: Env): Pick {
  const me = s.sides[i];
  const foe = s.sides[other(i)];
  const options = me.team.map((_, k) => monPick(k)).filter((p) => legal(s, i, p));
  if (s.phase !== "turn") return options[Math.floor(env.rand() * options.length)];
  if (me.energy >= ENERGY_MAX && env.rand() < 0.55) return "special";
  const threat = env.eff(foe.team[foe.active].types, me.team[me.active].types);
  if (options.length && env.rand() < (threat >= 2 ? 0.2 : 0.05)) return options[Math.floor(env.rand() * options.length)];
  const r = env.rand();
  return r < 0.45 ? "attack" : r < 0.75 ? "defend" : "charge";
}
