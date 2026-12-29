import "server-only";
import { AppError } from "./act";
import type { Sql } from "./db";
import { getChannel, type PlayerRow } from "./player";
import { gainFor, simulate } from "./pokemon/battle";
import { effectiveness, rand, species, type MonRow } from "./pokemon/dex";
import {
  GRACE_MS, botPick, finish, legal, makeFighter, needsPick, newDuel, other, resolve, windowMs,
  type DuelEvent, type DuelState, type Env, type Fighter, type Pick, type SideIx, type Snapshot,
} from "./pokemon/duel";
import { flipLog, type BattleLog, type Gain } from "./pokemon/meta";

// Duelo por turnos no banco. Não há servidor de partidas: cada tela pergunta como está o duelo, e quem chegar primeiro
// depois das duas escolhas (ou do fim do tempo) resolve o turno. A coluna `version` garante que só um resolve.

const env: Env = { rand, eff: effectiveness };
const TEAM = 3;
/** o mesmo prazo de pf_duel_of: sem ninguém na tela por esse tempo, o duelo é descartado */
const STALE_MS = 90_000;

const BOT_NAME = "Robô de treino";
/** Beedrill, Butterfree, Raticate, Fearow, Arbok, Sandslash, Golbat, Parasect e Venomoth */
const BOT_TEAM = [15, 12, 20, 22, 24, 28, 42, 47, 49];
const BOT_LEVEL = 25;

interface DuelRow {
  id: number;
  a_id: string;
  b_id: string | null;
  status: "active" | "done" | "cancelled";
  state: DuelState;
  version: number;
  pick_a: Pick | null;
  pick_b: Pick | null;
  left_ms: number;
  delta: number;
  friendly: boolean;
  xp: Gain[];
}

// ───────────── o que cada pessoa pode ver ─────────────

export interface FoeMon {
  /** nulo enquanto esse pokémon não entrou em campo */
  mon: Fighter | null;
}
export interface DuelView {
  id: number;
  version: number;
  training: boolean;
  phase: DuelState["phase"];
  turn: number;
  me: { name: string; image: string | null; team: Fighter[]; active: number; energy: number; cooldown: number };
  foe: { name: string; image: string | null; team: FoeMon[]; active: number; energy: number };
  /** o lado 0 é sempre quem está vendo */
  before: Snapshot;
  events: DuelEvent[];
  mustPick: boolean;
  picked: Pick | null;
  foePicked: boolean;
  /** milissegundos que a pessoa ainda tem para escolher, contando a animação do turno anterior */
  left: number;
  /** força do meu tipo contra o pokémon em campo do outro, e a dele contra o meu, para cada um do meu time */
  matchup: { out: number; in: number }[];
  result: { won: boolean | null; reason: DuelState["reason"]; delta: number; friendly: boolean; gains: Gain[] } | null;
}

function flip(e: DuelEvent): DuelEvent {
  if (e.k === "calm") return e;
  if (e.k === "reveal") return { ...e, picks: [e.picks[1], e.picks[0]] };
  return { ...e, side: other(e.side) };
}

interface Face { display_name: string; profile_image: string | null }

function view(d: DuelRow, i: SideIx, me: Face, foe: Face | null): DuelView {
  const s = d.state;
  const [mine, theirs] = [s.sides[i], s.sides[other(i)]];
  const picks = [d.pick_a, d.pick_b];
  const target = theirs.team[theirs.active];
  // nem a vida máxima dos escondidos sai daqui: ela entregaria quem são
  const foeHp = s.before.hp[other(i)].map((hp, k) => (theirs.shown[k] ? hp : 1));
  return {
    id: d.id,
    version: d.version,
    training: d.b_id === null,
    phase: s.phase,
    turn: s.turn,
    me: { name: me.display_name, image: me.profile_image, team: mine.team, active: mine.active, energy: mine.energy, cooldown: mine.cooldown },
    foe: {
      name: foe?.display_name ?? BOT_NAME,
      image: foe?.profile_image ?? null,
      team: theirs.team.map((f, k) => ({ mon: theirs.shown[k] ? f : null })),
      active: theirs.active,
      energy: theirs.energy,
    },
    before: { active: [s.before.active[i], s.before.active[other(i)]], hp: [s.before.hp[i], foeHp] },
    events: i === 0 ? s.events : s.events.map(flip),
    mustPick: d.status === "active" && needsPick(s, i) && !picks[i],
    picked: picks[i],
    foePicked: d.b_id === null || !needsPick(s, other(i)) || !!picks[other(i)],
    left: Math.max(0, Math.round(d.left_ms - GRACE_MS)),
    matchup: mine.team.map((f) => (target ? { out: effectiveness(f.types, target.types), in: effectiveness(target.types, f.types) } : { out: 1, in: 1 })),
    result:
      d.status === "active"
        ? null
        : {
            won: d.status === "cancelled" || s.winner === null ? null : s.winner === i,
            reason: s.reason,
            delta: i === 0 ? d.delta : -d.delta,
            friendly: d.friendly,
            gains: d.xp.filter((g) => g.owner === (i === 0 ? d.a_id : d.b_id)),
          },
  };
}

// ───────────── andamento do duelo ─────────────

async function load(sql: Sql, id: number): Promise<DuelRow | null> {
  const [d] = (await sql`
    SELECT id, a_id, b_id, status, state, version, pick_a, pick_b, delta, friendly, xp,
      (extract(epoch FROM deadline - now()) * 1000)::float8 AS left_ms
    FROM duels WHERE id = ${id}`) as DuelRow[];
  return d ?? null;
}

/** Base da experiência: a da batalha automática. O duelo por turnos multiplica por TURN_XP. */
const xpAmount = (won: boolean, foes: { level: number }[]) => (won ? 30 : 12) + foes.reduce((a, f) => a + f.level, 0) / foes.length;
/** o duelo por turnos é mais longo e exige os dois presentes, então rende bem mais */
const TURN_XP = 3;

/** XP de cada pokémon que lutou. Lê o nível de agora: a pessoa pode ter evoluído ou vendido alguém durante a luta. */
async function xpFor(sql: Sql, d: DuelRow, s: DuelState): Promise<Gain[]> {
  const ids = s.sides.map((x) => x.team.map((f) => f.mon).filter((m) => m !== null));
  const rows = (await sql`SELECT * FROM pokemon WHERE id = ANY(${ids.flat()}::int[])`) as (MonRow & { owner_id: string })[];
  return ([0, 1] as const).flatMap((i) => {
    // quem desiste ou some não ganha: senão valeria a pena abandonar um duelo atrás do outro
    if (s.winner !== i && (s.reason === "quit" || s.reason === "afk")) return [];
    const owner = i === 0 ? d.a_id : d.b_id!;
    const amount = Math.round(TURN_XP * xpAmount(s.winner === i, s.sides[other(i)].team));
    return rows.filter((r) => ids[i].includes(r.id) && r.owner_id === owner).map((r) => gainFor(r, owner, amount));
  });
}

/** Grava o estado novo. Se outro pedido já resolveu este turno, não faz nada. */
async function save(sql: Sql, d: DuelRow, s: DuelState): Promise<void> {
  const json = JSON.stringify(s);
  if (s.phase === "done") {
    const xp = d.b_id && s.winner !== null ? await xpFor(sql, d, s) : [];
    await sql`SELECT pf_duel_end(${d.id}, ${d.version}, ${json}::jsonb, ${s.winner}::int, ${JSON.stringify(xp)}::jsonb)`;
    return;
  }
  await sql`
    UPDATE duels SET state = ${json}::jsonb, version = version + 1, pick_a = NULL, pick_b = NULL,
      deadline = now() + make_interval(secs => ${windowMs(s)}::int / 1000.0)
    WHERE id = ${d.id} AND version = ${d.version} AND status = 'active'`;
}

/** Resolve o turno se os dois já escolheram ou se o tempo acabou. */
async function advance(sql: Sql, d: DuelRow): Promise<DuelRow> {
  if (d.status !== "active") return d;
  if (d.left_ms < -STALE_MS) {
    await sql`UPDATE duels SET status = 'cancelled' WHERE id = ${d.id} AND status = 'active' AND version = ${d.version}`;
    return (await load(sql, d.id)) ?? d;
  }
  const picks: [Pick | null, Pick | null] = [d.pick_a, d.pick_b];
  const ready = (i: SideIx) => !needsPick(d.state, i) || !!picks[i] || (i === 1 && d.b_id === null);
  if (d.left_ms > 0 && !(ready(0) && ready(1))) return d;
  if (d.b_id === null && needsPick(d.state, 1)) picks[1] = botPick(d.state, 1, env);
  await save(sql, d, resolve(d.state, picks, env));
  return (await load(sql, d.id)) ?? d;
}

async function mine(sql: Sql, p: PlayerRow, id: number): Promise<{ d: DuelRow; i: SideIx }> {
  const d = await load(sql, id);
  if (!d || (d.a_id !== p.twitch_id && d.b_id !== p.twitch_id)) throw new AppError("Esse duelo não existe mais.");
  return { d, i: d.a_id === p.twitch_id ? 0 : 1 };
}

async function show(sql: Sql, p: PlayerRow, d: DuelRow, i: SideIx): Promise<DuelView> {
  const foeId = i === 0 ? d.b_id : d.a_id;
  const [foe] = foeId ? ((await sql`SELECT display_name, profile_image FROM players WHERE twitch_id = ${foeId}`) as Face[]) : [];
  return view(d, i, p, foe ?? null);
}

export async function duelView(sql: Sql, p: PlayerRow, id: number): Promise<DuelView> {
  const { d, i } = await mine(sql, p, id);
  return show(sql, p, await advance(sql, d), i);
}

export async function duelPick(sql: Sql, p: PlayerRow, id: number, version: number, raw: string): Promise<DuelView> {
  const { d, i } = await mine(sql, p, id);
  if (!/^(attack|defend|charge|special|mon:[0-2])$/.test(raw)) throw new AppError("Jogada inválida.");
  const pick = raw as Pick;
  // clique que chegou depois do fim do turno: só mostra como ficou
  if (d.version === version && d.status === "active") {
    if (!legal(d.state, i, pick)) throw new AppError("Você não pode usar essa jogada agora.");
    // a primeira escolha vale, e só dentro do prazo
    if (i === 0) await sql`UPDATE duels SET pick_a = ${pick} WHERE id = ${id} AND version = ${version} AND status = 'active' AND pick_a IS NULL AND deadline > now()`;
    else await sql`UPDATE duels SET pick_b = ${pick} WHERE id = ${id} AND version = ${version} AND status = 'active' AND pick_b IS NULL AND deadline > now()`;
  }
  return duelView(sql, p, id);
}

export async function duelQuit(sql: Sql, p: PlayerRow, id: number): Promise<DuelView> {
  // se o turno virar bem na hora, tenta de novo com o estado novo
  for (let n = 0; n < 4; n++) {
    const { d, i } = await mine(sql, p, id);
    if (d.status !== "active") return show(sql, p, d, i);
    const s = structuredClone(d.state);
    s.before = { active: [s.sides[0].active, s.sides[1].active], hp: [s.sides[0].team.map((f) => f.hp), s.sides[1].team.map((f) => f.hp)] };
    s.events = [];
    await save(sql, d, finish(s, other(i), "quit"));
  }
  return duelView(sql, p, id);
}

// ───────────── começar um duelo ─────────────

const fighters = (rows: MonRow[]) => rows.map((m) => makeFighter(species(m.species_id), m));
const teamOf = async (sql: Sql, owner: string) =>
  (await sql`SELECT * FROM pokemon WHERE owner_id = ${owner} AND team_slot IS NOT NULL ORDER BY team_slot`) as MonRow[];

async function start(sql: Sql, a: string, b: string | null, state: DuelState, challenge: number | null): Promise<number> {
  const [r] = await sql`
    SELECT pf_duel_start(${a}, ${b}::text, ${JSON.stringify(state)}::jsonb, ${windowMs(state)}, ${challenge}::int) AS id`;
  return r.id;
}

async function checkOpen(sql: Sql): Promise<void> {
  const { settings } = await getChannel(sql);
  if (!settings.arena_enabled) throw new AppError("A arena está fechada no momento.");
}

const NEED_TEAM = "O duelo é 3 contra 3. Complete seu time na página Pokémon.";

/** Treino contra o robô: não muda ranking, pontos, nem experiência. */
export async function startTraining(sql: Sql, p: PlayerRow): Promise<number> {
  await checkOpen(sql);
  const team = await teamOf(sql, p.twitch_id);
  if (!team.length) throw new AppError("Monte seu time primeiro, na página Pokémon.");
  // quem ainda não tem 3 pokémon também pode treinar: o robô traz a mesma quantidade
  const pool = [...BOT_TEAM];
  const bot = team.map(() => {
    const [id] = pool.splice(Math.floor(rand() * pool.length), 1);
    return makeFighter(species(id), { id: null, level: BOT_LEVEL, shiny: false });
  });
  return start(sql, p.twitch_id, null, newDuel(fighters(team), bot), null);
}

/** Aceitar um desafio começa o duelo por turnos ou, no modo sem turnos, já resolve a batalha. */
export async function acceptInvite(sql: Sql, p: PlayerRow, id: number): Promise<{ duel?: number; battle?: number }> {
  await checkOpen(sql);
  const [c] = await sql`SELECT from_id, mode FROM challenges WHERE id = ${id} AND to_id = ${p.twitch_id} AND status = 'pending'`;
  if (!c) throw new AppError("Esse desafio não vale mais.");
  const [theirs, own] = await Promise.all([teamOf(sql, c.from_id), teamOf(sql, p.twitch_id)]);
  if (own.length < TEAM) throw new AppError(NEED_TEAM);
  if (theirs.length < TEAM) throw new AppError("Esse treinador está sem time completo agora.");
  if (c.mode === "auto") return { battle: await fight(sql, [c.from_id, theirs], [p.twitch_id, own], id) };
  return { duel: await start(sql, c.from_id, p.twitch_id, newDuel(fighters(theirs), fighters(own)), id) };
}

// ───────────── batalha automática ─────────────

/** quantas batalhas automáticas por dia dão experiência */
const AUTO_XP_DAILY = 10;

/** Calcula e grava a batalha inteira. Sem desafio é a batalha rápida, e o outro time não ganha nem perde nada. */
async function fight(sql: Sql, a: [string, MonRow[]], b: [string, MonRow[]], challenge: number | null): Promise<number> {
  const { won, log } = simulate(a[1], b[1]);
  const gains = (side: [string, MonRow[]], foes: MonRow[], victory: boolean) =>
    side[1].map((m) => gainFor(m, side[0], Math.round(xpAmount(victory, foes))));
  const xp = [...gains(a, b[1], won), ...(challenge === null ? [] : gains(b, a[1], !won))];
  const [r] = await sql`
    SELECT pf_auto(${a[0]}, ${b[0]}, ${challenge}::int, ${won}, ${JSON.stringify(log)}::jsonb, ${JSON.stringify(xp)}::jsonb, ${AUTO_XP_DAILY}) AS id`;
  return r.id;
}

/** Batalha rápida: um treinador de ranking parecido, online ou não. Sorteia entre os 10 mais próximos para variar. */
export async function quickBattle(sql: Sql, p: PlayerRow): Promise<number> {
  await checkOpen(sql);
  const own = await teamOf(sql, p.twitch_id);
  if (!own.length) throw new AppError("Monte seu time primeiro, na página Pokémon.");
  const [foe] = await sql`
    SELECT id FROM (
      SELECT q.twitch_id AS id FROM players q
      JOIN (SELECT owner_id, count(*)::int AS n FROM pokemon WHERE team_slot IS NOT NULL GROUP BY owner_id) t ON t.owner_id = q.twitch_id
      WHERE q.twitch_id <> ${p.twitch_id} AND NOT q.blocked AND q.registered_at IS NOT NULL
      ORDER BY abs(t.n - ${own.length}::int), abs(q.rating - ${p.rating}::int) LIMIT 10
    ) x ORDER BY random() LIMIT 1`;
  const theirs = foe ? await teamOf(sql, foe.id) : [];
  if (!theirs.length) throw new AppError("Ainda não há outro treinador com time montado.");
  return fight(sql, [p.twitch_id, own], [foe.id, theirs], null);
}

export interface BattleView {
  id: number;
  foe: string;
  won: boolean;
  kind: "turn" | "auto" | "quick";
  /** já virado: o lado 0 é quem está vendo */
  log: BattleLog;
  gains: Gain[];
}

export async function battleView(sql: Sql, p: PlayerRow, id: number): Promise<BattleView> {
  const me = p.twitch_id;
  const [b] = await sql`
    SELECT b.id, b.won, b.log, b.xp, b.kind, b.attacker_id = ${me} AS attacked, o.display_name AS foe
    FROM battles b JOIN players o ON o.twitch_id = CASE WHEN b.attacker_id = ${me} THEN b.defender_id ELSE b.attacker_id END
    WHERE b.id = ${id} AND (b.attacker_id = ${me} OR (b.defender_id = ${me} AND b.kind <> 'quick'))`;
  if (!b || !b.log?.hits) throw new AppError("Essa batalha não pode ser assistida.");
  if (b.attacked) await sql`UPDATE battles SET seen = true WHERE id = ${id} AND NOT seen`;
  return {
    id: b.id, foe: b.foe, won: b.won === b.attacked, kind: b.kind,
    log: b.attacked ? b.log : flipLog(b.log),
    gains: (b.xp as Gain[]).filter((g) => g.owner === me),
  };
}

// ───────────── sala de espera ─────────────

export interface Rival { id: string; name: string; image: string | null; rating: number }
export type Mode = "turn" | "auto";
export interface Invite extends Rival { challenge: number; left: number; mode: Mode }
export interface Lobby {
  open: boolean;
  /** duelo em andamento desta pessoa */
  duel: number | null;
  incoming: Invite[];
  sent: { challenge: number; to: string; left: number } | null;
  /** batalha sem turnos que o outro acabou de aceitar e esta pessoa ainda não viu */
  battle: number | null;
  /** batalhas automáticas que ainda dão experiência hoje */
  xpLeft: number;
  online: (Rival & { busy: boolean })[];
}

/** Marca a pessoa como online e devolve o que está acontecendo. `full` traz também quem dá para desafiar. */
export async function lobby(sql: Sql, p: PlayerRow, full: boolean): Promise<Lobby> {
  const { settings: s } = await getChannel(sql);
  const id = p.twitch_id;
  const none: Lobby = { open: s.arena_enabled, duel: null, incoming: [], sent: null, battle: null, xpLeft: 0, online: [] };
  if (!s.arena_enabled || p.blocked) return none;
  const [, [now], incoming, sent, online] = await Promise.all([
    sql`UPDATE players SET arena_seen_at = now() WHERE twitch_id = ${id}`,
    sql`
      SELECT pf_duel_of(${id}) AS duel, pf_auto_today(${id}) AS autos,
        (SELECT max(id) FROM battles WHERE attacker_id = ${id} AND kind = 'auto' AND NOT seen AND created_at > now() - interval '2 minutes') AS battle`,
    sql`
      SELECT c.id AS challenge, c.mode, q.twitch_id AS id, q.display_name AS name, q.profile_image AS image, q.rating,
        (60 - extract(epoch FROM now() - c.created_at))::int AS left
      FROM challenges c JOIN players q ON q.twitch_id = c.from_id AND NOT q.blocked
      WHERE c.to_id = ${id} AND c.status = 'pending' AND c.created_at > now() - interval '60 seconds'
        AND pf_duel_of(c.from_id) IS NULL ORDER BY c.id LIMIT 5`,
    sql`
      SELECT id AS challenge, to_id AS "to", (60 - extract(epoch FROM now() - created_at))::int AS left FROM challenges
      WHERE from_id = ${id} AND status = 'pending' AND created_at > now() - interval '60 seconds' LIMIT 1`,
    full
      ? sql`
          SELECT q.twitch_id AS id, q.display_name AS name, q.profile_image AS image, q.rating, pf_duel_of(q.twitch_id) IS NOT NULL AS busy
          FROM players q
          WHERE q.arena_seen_at > now() - interval '45 seconds' AND q.twitch_id <> ${id} AND NOT q.blocked
            AND (SELECT count(*) FROM pokemon m WHERE m.owner_id = q.twitch_id AND m.team_slot IS NOT NULL) = 3
          ORDER BY busy, abs(q.rating - ${p.rating}::int) LIMIT 24`
      : [],
  ]);
  return {
    ...none,
    duel: now.duel,
    battle: now.battle,
    xpLeft: Math.max(0, AUTO_XP_DAILY - now.autos),
    incoming: incoming as Invite[],
    sent: (sent[0] as Lobby["sent"]) ?? null,
    online: online as Lobby["online"],
  };
}
