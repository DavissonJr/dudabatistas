import "server-only";
import { AppError } from "./act";
import { db, type Sql } from "./db";
import { parseIgnored } from "./defaults";
import { closeClipWeeks } from "./clips";
import { CHAT_WORDS } from "./chat-words";
import { getChannel, getOwner, withStreamer, type PlayerRow } from "./player";
import { getStreak, streakText } from "./streak";
import type { PlatformSettings } from "./platform-settings";
import { rand, randInt, rollSpawn, species, toSpawn, effectiveCatchRate, type SpawnRow } from "./pokemon/dex";
import { BALLS, EPIC, LEGENDARY, RARITIES, catchReward, type Ball, type SpawnDTO } from "./pokemon/meta";
import {
  CHATTERS_SCOPE, FOLLOWERS_SCOPE, REDEMPTIONS_SCOPE, fulfillRedemptions, getAllChatters, getAllSubscriptions,
  getLastFollower, getPendingRedemptions, getStream, getUsers, hasScope, sendChatMessage, type UserRow,
} from "./twitch";

// O "motor" da live. Roda a cada poucos segundos enquanto a overlay do OBS ou qualquer página do painel
// estiver aberta (ou por um cron em /api/cron/pulse). Cada tarefa é reservada no banco antes de rodar, então
// várias abas abertas não dão pontos em dobro nem soltam dois pokémon.

export interface Pulse {
  live: boolean;
  title: string | null;
  viewers: number | null;
  command: string;
  spawn: SpawnDTO | null;
  attempts: number;
  nextSpawnAt: string | null;
  pending: number;
  warnings: string[];
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Fala no chat sem derrubar o que estava sendo feito se a Twitch recusar. */
export async function say(owner: UserRow | null, text: string): Promise<string | null> {
  if (!owner) return "A Duda precisa entrar no painel com a conta dela.";
  try {
    await sendChatMessage(owner, text);
    return null;
  } catch (err) {
    return `Não consegui falar no chat: ${message(err)}`;
  }
}

export async function currentSpawn(sql: Sql): Promise<SpawnDTO | null> {
  const rows = (await sql`SELECT * FROM spawns WHERE NOT closed AND ends_at > now()`) as SpawnRow[];
  return rows[0] ? toSpawn(rows[0]) : null;
}

// ───────────── pontos por minuto ─────────────

async function awardWatching(sql: Sql, owner: UserRow, s: PlatformSettings, minutes: number, liveId: number | null) {
  const { chatters } = await getAllChatters(owner);
  const ignored = parseIgnored(s.ignored_users);
  const here = chatters.filter((c) => c.user_id !== owner.twitch_id && !ignored.has(c.user_login.toLowerCase()));
  const ids = here.map((c) => c.user_id);

  // quem está na live junta pontos mesmo sem ter entrado no site; o saldo espera a pessoa na conta da Twitch dela
  await sql`
    INSERT INTO players (twitch_id, login, display_name)
    SELECT * FROM unnest(${ids}::text[], ${here.map((c) => c.user_login)}::text[], ${here.map((c) => c.user_name)}::text[])
    ON CONFLICT DO NOTHING`;
  let failed: unknown = null;
  try {
    await fillProfiles(sql, owner, ids);
  } catch (err) {
    failed = err; // os pontos de quem já é conhecido não dependem disto
  }

  const earned = (await sql`
    UPDATE players SET
      points = points + round(
        ((watch_minutes + ${minutes}::int) / ${s.points_minutes}::int - watch_minutes / ${s.points_minutes}::int)
        * ${s.points_amount}::int
        * CASE sub_tier WHEN '1000' THEN ${s.mult_t1}::numeric WHEN '2000' THEN ${s.mult_t2}::numeric
                        WHEN '3000' THEN ${s.mult_t3}::numeric ELSE 1 END)::int,
      watch_minutes = watch_minutes + ${minutes}::int,
      last_seen_at = now()
    WHERE twitch_id = ANY(${ids}::text[]) AND NOT blocked
      -- idade desconhecida só passa para quem já entrou no site
      AND coalesce(twitch_created_at <= now() - make_interval(days => ${s.min_account_days}::int), registered_at IS NOT NULL)
    RETURNING twitch_id`) as { twitch_id: string }[];
  if (liveId) {
    await sql`
      SELECT pf_attend(${liveId}, ${earned.map((p) => p.twitch_id)}::text[], ${minutes}, ${s.streak_minutes}, ${s.streak_bonus}, ${s.streak_cap})`;
  }
  if (failed) throw failed;
}

/** Busca na Twitch a idade da conta (trava contra conta fake) e a foto de quem ainda não entrou no site. */
async function fillProfiles(sql: Sql, owner: UserRow, ids: string[]) {
  const unknown = (await sql`
    SELECT twitch_id FROM players WHERE twitch_id = ANY(${ids}::text[]) AND twitch_created_at IS NULL LIMIT 500`) as { twitch_id: string }[];
  if (!unknown.length) return;
  const users = await getUsers(owner, unknown.map((u) => u.twitch_id));
  await sql`
    UPDATE players p SET twitch_created_at = u.created_at, profile_image = coalesce(p.profile_image, u.image)
    FROM unnest(${users.map((u) => u.id)}::text[], ${users.map((u) => u.created_at ?? null)}::timestamptz[],
                ${users.map((u) => u.profile_image_url || null)}::text[]) AS u(id, created_at, image)
    WHERE p.twitch_id = u.id`;
}

async function refreshSubs(sql: Sql, owner: UserRow) {
  const subs = (await getAllSubscriptions(owner)).filter((x) => x.user_id !== owner.twitch_id);
  await sql`
    UPDATE players p SET sub_tier = x.tier
    FROM (SELECT q.twitch_id, s.tier FROM players q
          LEFT JOIN unnest(${subs.map((x) => x.user_id)}::text[], ${subs.map((x) => x.tier)}::text[]) AS s(id, tier)
            ON s.id = q.twitch_id) x
    WHERE x.twitch_id = p.twitch_id AND p.sub_tier IS DISTINCT FROM x.tier`;
}

/** Converte os resgates de Pontos do Canal em pontos da plataforma. */
async function runBridge(sql: Sql, owner: UserRow, s: PlatformSettings) {
  const list = await getPendingRedemptions(owner, s.bridge_reward_id);
  if (!list.length) return;
  for (const r of list) {
    await sql`SELECT pf_bridge(${r.id}, ${r.user_id}, ${r.user_login}, ${r.user_name}, ${s.bridge_points})`;
  }
  await fulfillRedemptions(owner, s.bridge_reward_id, list.map((r) => r.id));
}

async function minuteJob(sql: Sql, owner: UserRow, s: PlatformSettings): Promise<string[]> {
  const claim = await sql`
    WITH old AS (SELECT minute_at FROM channel_state WHERE id = 1 FOR UPDATE)
    UPDATE channel_state SET minute_at = now() FROM old
    WHERE id = 1 AND (old.minute_at IS NULL OR old.minute_at < now() - interval '55 seconds')
    RETURNING extract(epoch FROM now() - old.minute_at)::int AS gap`;
  if (!claim.length) return [];

  const warnings: string[] = [];
  const attempt = async (what: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (err) {
      warnings.push(`${what}: ${message(err)}`);
    }
  };

  let live = false;
  let liveId: number | null = null;
  // abas em segundo plano atrasam um pouco; um buraco grande (painel fechado) conta só 1 minuto
  const gap = Number(claim[0].gap) || 60;
  const minutes = gap <= 200 ? Math.max(1, Math.round(gap / 60)) : 1;
  await attempt("Status da live", async () => {
    const st = await getStream(owner);
    live = !!st;
    await sql`
      UPDATE channel_state SET live = ${live}, live_title = ${st?.title ?? null}, live_game = ${st?.game_name ?? null},
        live_viewers = ${st?.viewer_count ?? null}, next_spawn_at = CASE WHEN ${live} THEN next_spawn_at END
      WHERE id = 1`;
    if (st) liveId = (await sql`SELECT pf_live(${st.id}, ${st.started_at}::timestamptz, ${minutes}) AS id`)[0].id;
  });

  const subsDue = await sql`
    UPDATE channel_state SET subs_at = now()
    WHERE id = 1 AND (subs_at IS NULL OR subs_at < now() - interval '10 minutes') RETURNING 1 AS ok`;
  if (subsDue.length) await attempt("Lista de subs", () => refreshSubs(sql, owner));

  if (live) {
    // sem capturas, a espera pelo épico e pelo lendário garantidos fica parada
    if (s.captures_enabled) {
      await sql`
        UPDATE channel_state SET epic_minutes = epic_minutes + ${minutes}::int, legendary_minutes = legendary_minutes + ${minutes}::int
        WHERE id = 1`;
    }
    if (hasScope(owner, CHATTERS_SCOPE)) {
      await attempt("Pontos", () => awardWatching(sql, owner, s, minutes, liveId));
    }
  }
  await attempt("Clipe da semana", async () => {
    await closeClipWeeks(sql, s);
    if (!live) return;
    // só o nick: o título do clipe é texto livre que sairia pela conta da Duda
    const [w] = await sql`
      UPDATE clip_weeks k SET announced = true FROM clips c JOIN players p ON p.twitch_id = c.user_id
      WHERE c.id = k.clip_id AND NOT k.announced AND k.week = pf_week() - 7
      RETURNING p.display_name, k.votes`;
    if (w) {
      await say(owner, `🏆 O clipe da semana foi enviado por @${w.display_name}, com ${w.votes} ${w.votes === 1 ? "voto" : "votos"}! A votação da semana nova já está aberta no site.`);
    }
  });
  if (s.bridge_reward_id && hasScope(owner, REDEMPTIONS_SCOPE)) {
    await attempt("Pontos do Canal", () => runBridge(sql, owner, s));
  }
  if (hasScope(owner, FOLLOWERS_SCOPE)) {
    await attempt("Último seguidor", async () => {
      const name = await getLastFollower(owner);
      if (name) await sql`UPDATE channel_state SET last_follower = ${name} WHERE id = 1`;
    });
  }
  return warnings;
}

// ───────────── pokémon no chat ─────────────

const CAPTURES_OFF = "As capturas estão desligadas. Ligue de novo em Ao vivo.";
const ALREADY_OUT = "Já tem um pokémon solto no chat. Espere ele ir embora.";

const nextDelay = (s: PlatformSettings) =>
  new Date(Date.now() + randInt(s.spawn_min_minutes * 60, s.spawn_max_minutes * 60) * 1000).toISOString();

export async function spawnPokemon(
  sql: Sql,
  owner: UserRow | null,
  s: PlatformSettings,
  opts: { rarity?: number; speciesId?: number } = {},
): Promise<{ spawn: SpawnDTO; warning: string | null }> {
  if (!s.captures_enabled) throw new AppError(CAPTURES_OFF);
  await closeExpired(sql, owner, s);
  const roll = rollSpawn(s, opts);
  // soltar e zerar a espera do épico/lendário é uma coisa só: ou acontecem as duas ou nenhuma
  const rows = (await sql`
    WITH solto AS (
      INSERT INTO spawns (species_id, level, shiny, ends_at)
      SELECT ${roll.species.id}::int, ${roll.level}::int, ${roll.shiny}::boolean, now() + make_interval(secs => ${s.spawn_seconds}::int)
      -- confere de novo: podem ter desligado depois que os ajustes foram lidos
      FROM channel_state WHERE id = 1 AND coalesce((settings->>'captures_enabled')::boolean, true)
      ON CONFLICT DO NOTHING RETURNING *
    ), zera AS (
      UPDATE channel_state SET
        epic_minutes = CASE WHEN ${roll.species.rarity}::int = ${EPIC}::int THEN 0 ELSE epic_minutes END,
        legendary_minutes = CASE WHEN ${roll.species.rarity}::int = ${LEGENDARY}::int THEN 0 ELSE legendary_minutes END
      WHERE id = 1 AND EXISTS (SELECT 1 FROM solto)
    )
    SELECT * FROM solto`) as SpawnRow[];
  if (!rows[0]) throw new AppError(ALREADY_OUT);
  const sp = toSpawn(rows[0]);
  const name = sp.name.toUpperCase();
  const warning = await say(
    owner,
    `${sp.shiny ? "✨ SHINY! " : ""}⚔️ ${name} ${sp.shiny ? "BRILHANTE " : ""}(nv. ${sp.level}, ${RARITIES[sp.rarity].label}) APARECEU NO CHAT! ` +
      `Use ${s.spawn_command} para enfrentá-lo e tentar a captura. Você tem ${s.spawn_seconds} segundos! ` +
      prize(s, sp.rarity, sp.shiny, "Quem capturar ganha") +
      `(${s.spawn_command} great ou ${s.spawn_command} ultra aumentam a chance)`,
  );
  return { spawn: sp, warning };
}

/** Frase do prêmio para o chat, ou nada se a raridade não dá pontos. */
const prize = (s: PlatformSettings, rarity: number, shiny: boolean, text: string) => {
  const n = catchReward(s.catch_rewards, rarity, shiny);
  return n > 0 ? `${text} ${n} ${s.points_name}! ` : "";
};

/** Fecha pokémon cujo tempo acabou e conta no chat quem capturou. */
async function closeExpired(sql: Sql, owner: UserRow | null, s: PlatformSettings) {
  const gone = (await sql`
    UPDATE spawns SET closed = true WHERE NOT closed AND ends_at <= now() RETURNING *`) as SpawnRow[];
  for (const g of gone) {
    const rows = (await sql`
      SELECT p.display_name, c.success FROM catches c JOIN players p ON p.twitch_id = c.user_id
      WHERE c.spawn_id = ${g.id} ORDER BY c.created_at`) as { display_name: string; success: boolean }[];
    const winners = rows.filter((r) => r.success).map((r) => r.display_name);
    const name = species(g.species_id).name;
    const shown = winners.slice(0, 12).map((n) => `@${n}`).join(", ");
    const extra = winners.length > 12 ? ` e mais ${winners.length - 12}` : "";
    const text = winners.length
      ? `🎉 ${name} foi capturado por ${shown}${extra}! ${prize(s, species(g.species_id).rarity, g.shiny, "Cada um ganhou")}`.trim()
      : rows.length
        ? `💨 ${name} escapou de ${rows.length} ${rows.length === 1 ? "treinador" : "treinadores"} e fugiu!`
        : `💨 ${name} foi embora sem ninguém tentar.`;
    await say(owner, text);
  }
}

async function autoSpawn(sql: Sql, owner: UserRow, s: PlatformSettings) {
  if (!s.captures_enabled || !s.spawn_auto) return;
  const next = nextDelay(s);
  // épico ou lendário atrasado não espera o horário, mas respeita 3 minutos de respiro depois do último
  const claim = await sql`
    WITH old AS (
      SELECT next_spawn_at, live,
        ${s.epic_every}::int > 0 AND epic_minutes >= ${s.epic_every}::int AS epic,
        ${s.legendary_every}::int > 0 AND legendary_minutes >= ${s.legendary_every}::int AS legendary
      FROM channel_state WHERE id = 1 FOR UPDATE)
    UPDATE channel_state SET next_spawn_at = ${next} FROM old
    WHERE id = 1 AND old.live AND (
      old.next_spawn_at IS NULL OR old.next_spawn_at <= now()
      OR ((old.epic OR old.legendary) AND NOT EXISTS (SELECT 1 FROM spawns WHERE ends_at > now() - interval '3 minutes')))
    RETURNING old.next_spawn_at IS NOT NULL AS due, old.epic, old.legendary`;
  // a primeira vez depois que a live começa só agenda
  if (!claim[0]?.due) return;
  if (await currentSpawn(sql)) return;
  const rarity = claim[0].legendary ? LEGENDARY : claim[0].epic ? EPIC : undefined;
  try {
    await spawnPokemon(sql, owner, s, { rarity });
  } catch (err) {
    // outra aba soltou no mesmo instante
    if (!(err instanceof AppError && err.message === ALREADY_OUT)) throw err;
  }
}

/** Tenta capturar o pokémon que está solto agora. Vale para o comando do chat e para o botão do site. */
export async function tryCatch(sql: Sql, s: PlatformSettings, player: PlayerRow, ball: Ball, spawnId?: number) {
  const sp = s.captures_enabled ? await currentSpawn(sql) : null;
  if (!sp || (spawnId && sp.id !== spawnId)) throw new AppError("Nenhum pokémon solto agora.");
  const lead = (await sql`
    SELECT level FROM pokemon WHERE owner_id = ${player.twitch_id} AND team_slot IS NOT NULL
    ORDER BY team_slot LIMIT 1`) as { level: number }[];
  const chance = effectiveCatchRate(s.catch_rates[sp.rarity], {
    ball: BALLS[ball].bonus,
    specialty: !!player.specialty && sp.types.includes(player.specialty),
    leadLevel: lead[0]?.level ?? 0,
  });
  const success = rand() * 100 < chance;
  const cost = ball === "great" ? s.great_cost : ball === "ultra" ? s.ultra_cost : 0;
  // conta nova não ganha pontos (a mesma trava de assistir); idade desconhecida só passa para quem já entrou no site
  const old = player.twitch_created_at
    ? Date.now() - new Date(player.twitch_created_at).getTime() >= s.min_account_days * 86_400_000
    : !!player.registered_at;
  const reward = success && old ? catchReward(s.catch_rewards, sp.rarity, sp.shiny) : 0;
  const [caught] = await sql`
    SELECT pf_catch(${sp.id}, ${player.twitch_id}, ${ball}, ${cost}, ${success}, ${reward}, ${sp.name}) AS id`;
  return { success, spawn: sp, monId: caught.id as number | null, reward };
}

// ───────────── entradas ─────────────

export async function pulse(): Promise<Pulse> {
  const sql = await db();
  const owner = await getOwner(sql);
  const { settings: s } = await getChannel(sql);
  const warnings: string[] = [];

  if (!owner) {
    warnings.push("A Duda precisa entrar uma vez com a conta dela para ligar os pontos e o chat.");
  } else {
    if (![CHATTERS_SCOPE, FOLLOWERS_SCOPE, REDEMPTIONS_SCOPE].every((x) => hasScope(owner, x))) {
      warnings.push("Faltam permissões novas da Twitch. A Duda precisa clicar em Reconectar.");
    }
    warnings.push(...(await minuteJob(sql, owner, s)));
    await closeExpired(sql, owner, s);
    await autoSpawn(sql, owner, s);
  }

  const [ch, spawn, [c]] = await Promise.all([
    getChannel(sql),
    currentSpawn(sql),
    sql`SELECT (SELECT count(*)::int FROM redemptions WHERE status = 'pending') AS pending,
               (SELECT count(*)::int FROM catches WHERE spawn_id = (SELECT id FROM spawns WHERE NOT closed)) AS attempts`,
  ]);
  return {
    live: ch.live,
    title: ch.live_title,
    viewers: ch.live_viewers,
    command: s.spawn_command,
    spawn,
    attempts: c.attempts,
    nextSpawnAt: s.captures_enabled && s.spawn_auto && ch.live && ch.next_spawn_at ? new Date(ch.next_spawn_at).toISOString() : null,
    pending: c.pending,
    warnings,
  };
}

export interface ChatCommand {
  id: string;
  userId: string;
  login: string;
  displayName: string;
  text: string;
}

/** Trata os comandos que o painel leu no chat. Devolve o que aconteceu, para mostrar na tela Ao vivo. */
export async function handleCommands(list: ChatCommand[]): Promise<string[]> {
  const sql = await db();
  const { settings: s } = await getChannel(sql);
  const ignored = parseIgnored(s.ignored_users);
  const out: string[] = [];

  for (const m of list) {
    const [word, arg] = m.text.trim().toLowerCase().split(/\s+/);
    const isCatch = word === s.spawn_command;
    if ((!isCatch && !CHAT_WORDS.includes(word)) || ignored.has(m.login.toLowerCase())) continue;
    if (isCatch && !s.captures_enabled) continue;
    const first = await sql`INSERT INTO chat_seen (id) VALUES (${m.id}) ON CONFLICT DO NOTHING RETURNING id`;
    if (!first.length) continue;

    // quem joga pelo chat já ganha uma conta; ela é "completada" quando a pessoa entra no site
    const [row] = (await sql`
      INSERT INTO players (twitch_id, login, display_name) VALUES (${m.userId}, ${m.login}, ${m.displayName})
      ON CONFLICT (twitch_id) DO UPDATE SET login = EXCLUDED.login, display_name = EXCLUDED.display_name, last_seen_at = now()
      RETURNING *`) as PlayerRow[];
    if (row.blocked) continue;
    const player = await withStreamer(sql, row);

    if (isCatch) {
      const ball: Ball = arg === "great" || arg === "ultra" ? arg : "poke";
      try {
        const r = await tryCatch(sql, s, player, ball);
        out.push(`${r.success ? "✅" : "❌"} ${m.displayName} ${r.success ? "capturou" : "não conseguiu capturar"} ${r.spawn.name}${r.reward ? ` (+${r.reward})` : ""}`);
      } catch (err) {
        out.push(`⚠️ ${m.displayName}: ${message(err).replace(/^.*APP:/, "")}`);
      }
    } else if (word !== "!pontos") {
      await say(await getOwner(sql), `@${m.displayName} ${streakText(await getStreak(sql, player, s), s.points_name)}`);
      out.push(`🔥 ${m.displayName} consultou a sequência`);
    } else {
      const text =
        `@${m.displayName} você tem ${player.points.toLocaleString("pt-BR")} ${s.points_name} 💖` +
        (player.registered_at ? "" : " Entre no site com a Twitch para gastar na loja!");
      await say(await getOwner(sql), text);
      out.push(`💰 ${m.displayName} consultou os pontos`);
    }
  }
  if (Math.random() < 0.05) await sql`DELETE FROM chat_seen WHERE seen_at < now() - interval '1 day'`;
  return out;
}
