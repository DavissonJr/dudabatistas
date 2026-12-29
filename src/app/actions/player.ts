"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { AppError, asPlayer, toInt } from "@/lib/act";
import { duelPick, duelQuit, joinQueue, startFromChallenge, startTraining, type DuelView } from "@/lib/arena";
import { db } from "@/lib/db";
import { say, tryCatch } from "@/lib/live";
import { CLIPS_PER_WEEK, CLIP_DAYS, clipSlug } from "@/lib/clips";
import { getChannel, getOwner, type PlayerRow } from "@/lib/player";
import { species, type MonRow } from "@/lib/pokemon/dex";
import { BALLS, STARTERS, TYPES, type Ball } from "@/lib/pokemon/meta";
import { getClip } from "@/lib/twitch";

const refresh = () => revalidatePath("/", "layout");

export async function createTrainer(specialty: string, starter: number) {
  return asPlayer(async (p) => {
    if (!Object.hasOwn(TYPES, specialty)) throw new AppError("Escolha uma especialidade.");
    if (!STARTERS.includes(starter)) throw new AppError("Escolha um pokémon inicial.");
    const sql = await db();
    await sql`SELECT pf_start(${p.twitch_id}, ${specialty}, ${starter})`;
    refresh();
    return { message: `Personagem criado! ${species(starter).name} entrou no seu time.` };
  });
}

export async function catchSpawn(spawnId: number, ball: Ball) {
  return asPlayer<{ success: boolean; monId: number | null }>(async (p) => {
    if (!Object.hasOwn(BALLS, ball)) throw new AppError("Pokébola inválida.");
    const sql = await db();
    const { settings } = await getChannel(sql);
    const r = await tryCatch(sql, settings, p, ball, toInt(spawnId));
    refresh();
    return {
      data: { success: r.success, monId: r.monId },
      message: r.success
        ? `Você capturou ${r.spawn.name}!${r.reward ? ` +${r.reward} ${settings.points_name}` : ""}`
        : `${r.spawn.name} escapou da pokébola.`,
    };
  });
}

export async function redeem(itemId: number, cost: number, answer: string) {
  return asPlayer(async (p) => {
    const sql = await db();
    const text = typeof answer === "string" ? answer.slice(0, 200) : "";
    const [made] = await sql`
      SELECT pf_redeem(${p.twitch_id}, ${toInt(itemId)}, ${toInt(cost, "Preço", 0)}, ${text}) AS id`;
    const { settings } = await getChannel(sql);
    if (settings.announce_redemptions) {
      // a resposta da pessoa não vai para o chat: é texto livre que sairia pela conta da Duda
      after(async () => {
        const [r] = await sql`SELECT title, emoji FROM redemptions WHERE id = ${made.id}`;
        await say(await getOwner(sql), `${r.emoji} @${p.display_name} resgatou "${r.title}" na loja!`);
      });
    }
    refresh();
    return { message: "Resgate feito! Ele já está na fila da Duda." };
  });
}

export async function setTeam(ids: number[]) {
  return asPlayer(async (p) => {
    const clean = [...new Set((Array.isArray(ids) ? ids : []).map((i) => toInt(i)))];
    if (clean.length > 3) throw new AppError("O time tem no máximo 3 pokémon.");
    const sql = await db();
    await sql`SELECT pf_team(${p.twitch_id}, ${clean}::int[])`;
    refresh();
    return { message: "Time atualizado." };
  });
}

export async function evolve(monId: number, into: number) {
  return asPlayer(async (p) => {
    const sql = await db();
    const id = toInt(monId);
    const [m] = (await sql`SELECT * FROM pokemon WHERE id = ${id} AND owner_id = ${p.twitch_id}`) as MonRow[];
    if (!m) throw new AppError("Esse pokémon não é seu.");
    const evo = species(m.species_id).evolutions.find(([to]) => to === into);
    if (!evo) throw new AppError("Essa evolução não existe.");
    if (m.level < evo[1]) throw new AppError(`Ele evolui no nível ${evo[1]}.`);
    const done = await sql`
      UPDATE pokemon SET species_id = ${evo[0]}
      WHERE id = ${id} AND owner_id = ${p.twitch_id} AND species_id = ${m.species_id}
        AND NOT EXISTS (SELECT 1 FROM listings WHERE pokemon_id = ${id} AND status = 'open')
      RETURNING id`;
    if (!done.length) throw new AppError("Tire esse pokémon do mercado antes de evoluir.");
    refresh();
    return { message: `${species(m.species_id).name} evoluiu para ${species(evo[0]).name}!` };
  });
}

// ───────────── clipe da semana ─────────────

/** A mesma trava de conta nova dos pontos, para ninguém votar com contas fake. */
function checkAge(p: PlayerRow, days: number) {
  if (p.twitch_created_at && Date.now() - new Date(p.twitch_created_at).getTime() < days * 86_400_000) {
    throw new AppError(`Sua conta da Twitch precisa ter pelo menos ${days} dias para participar.`);
  }
}

export async function sendClip(link: string) {
  return asPlayer(async (p) => {
    const slug = clipSlug(String(link ?? ""));
    if (!slug) throw new AppError("Cole o link de um clipe da Twitch, como https://clips.twitch.tv/...");
    const sql = await db();
    const { settings } = await getChannel(sql);
    checkAge(p, settings.min_account_days);
    const owner = await getOwner(sql);
    if (!owner) throw new AppError("Os clipes ainda não foram ligados pela Duda.");
    const clip = await getClip(owner, slug);
    if (!clip) throw new AppError("Não achei esse clipe na Twitch.");
    if (clip.broadcaster_id !== owner.twitch_id) throw new AppError("Esse clipe não é da live da Duda.");
    if (Date.now() - new Date(clip.created_at).getTime() > CLIP_DAYS * 86_400_000) {
      throw new AppError(`Esse clipe é antigo. Envie um dos últimos ${CLIP_DAYS} dias.`);
    }
    await sql`
      SELECT pf_clip_send(${p.twitch_id}, ${clip.id}, ${clip.title.slice(0, 140)}, ${clip.thumbnail_url}, ${Math.round(clip.duration)}, ${CLIPS_PER_WEEK})`;
    refresh();
    return { message: "Clipe enviado! Agora é chamar a galera para votar." };
  });
}

export async function voteClip(clipId: number) {
  return asPlayer(async (p) => {
    const sql = await db();
    const { settings } = await getChannel(sql);
    checkAge(p, settings.min_account_days);
    const [r] = await sql`SELECT pf_clip_vote(${p.twitch_id}, ${toInt(clipId)}) AS voted`;
    refresh();
    return { message: r.voted ? "Voto registrado!" : "Voto retirado." };
  });
}

// ───────────── mercado ─────────────

async function market() {
  const sql = await db();
  const { settings } = await getChannel(sql);
  if (!settings.market_enabled) throw new AppError("O mercado está fechado no momento.");
  return { sql, settings };
}

export async function listMon(monId: number, price: number | null, wants: string) {
  return asPlayer(async (p) => {
    const { sql } = await market();
    const value = price === null ? null : toInt(price, "Preço", 1, 10_000_000);
    const text = String(wants ?? "").trim().slice(0, 80);
    if (value === null && !text) throw new AppError("Coloque um preço ou diga o que aceita em troca.");
    await sql`SELECT pf_list(${p.twitch_id}, ${toInt(monId)}, ${value}::int, ${text})`;
    refresh();
    return { message: "Anúncio publicado no mercado." };
  });
}

export async function unlistMon(listingId: number) {
  return asPlayer(async (p) => {
    const sql = await db();
    await sql`SELECT pf_unlist(${p.twitch_id}, ${toInt(listingId)}, false)`;
    refresh();
    return { message: "Anúncio retirado." };
  });
}

export async function buyMon(listingId: number, price: number) {
  return asPlayer(async (p) => {
    const { sql, settings } = await market();
    const id = toInt(listingId);
    const [m] = await sql`SELECT p.species_id FROM listings l JOIN pokemon p ON p.id = l.pokemon_id WHERE l.id = ${id}`;
    if (!m) throw new AppError("Esse anúncio não está mais aberto.");
    const name = species(m.species_id).name;
    await sql`SELECT pf_buy(${p.twitch_id}, ${id}, ${toInt(price, "Preço")}, ${settings.market_fee}, ${name})`;
    refresh();
    return { message: `${name} agora é seu!` };
  });
}

export async function offerTrade(listingId: number, monId: number) {
  return asPlayer(async (p) => {
    const { sql } = await market();
    await sql`SELECT pf_offer(${p.twitch_id}, ${toInt(listingId)}, ${toInt(monId)})`;
    refresh();
    return { message: "Proposta enviada. Agora é só esperar a resposta." };
  });
}

export async function answerOffer(offerId: number, accept: boolean) {
  return asPlayer(async (p) => {
    const { sql } = await market();
    await sql`SELECT pf_answer_offer(${p.twitch_id}, ${toInt(offerId)}, ${accept === true})`;
    refresh();
    return { message: accept ? "Troca feita!" : "Proposta encerrada." };
  });
}

// ───────────── arena ─────────────

/** Desafio, fila e jogadas não recarregam a página: a tela da arena consulta /api/arena sozinha. */
export async function challenge(opponentId: string) {
  return asPlayer(async (p) => {
    const sql = await db();
    const { settings } = await getChannel(sql);
    if (!settings.arena_enabled) throw new AppError("A arena está fechada no momento.");
    await sql`SELECT pf_challenge(${p.twitch_id}, ${String(opponentId)})`;
    return { message: "Desafio enviado! A pessoa tem 60 segundos para aceitar." };
  });
}

/** Recusa um desafio recebido ou cancela um enviado. */
export async function closeChallenge(id: number) {
  return asPlayer(async (p) => {
    const sql = await db();
    await sql`SELECT pf_challenge_close(${p.twitch_id}, ${toInt(id)})`;
  });
}

export async function acceptChallenge(id: number) {
  return asPlayer<number>(async (p) => ({ data: await startFromChallenge(await db(), p, toInt(id)) }));
}

export async function trainWithBot() {
  return asPlayer<number>(async (p) => ({ data: await startTraining(await db(), p) }));
}

export async function searchBattle(on: boolean) {
  return asPlayer(async (p) => {
    const sql = await db();
    if (on === true) await joinQueue(sql, p);
    else await sql`DELETE FROM arena_queue WHERE player_id = ${p.twitch_id}`;
  });
}

export async function playTurn(id: number, version: number, pick: string) {
  return asPlayer<DuelView>(async (p) => ({ data: await duelPick(await db(), p, toInt(id), toInt(version), String(pick)) }));
}

export async function quitDuel(id: number) {
  return asPlayer<DuelView>(async (p) => ({ data: await duelQuit(await db(), p, toInt(id)) }));
}
