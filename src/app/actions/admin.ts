"use server";

import { revalidatePath } from "next/cache";
import { AppError, asAdmin, toInt } from "@/lib/act";
import { db } from "@/lib/db";
import { say, spawnPokemon } from "@/lib/live";
import { getChannel, getOwner } from "@/lib/player";
import { cleanSettings, type PlatformSettings } from "@/lib/platform-settings";
import { findSpecies } from "@/lib/pokemon/dex";
import { createReward, deleteReward } from "@/lib/twitch";

const refresh = () => revalidatePath("/", "layout");
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// ───────────── loja ─────────────

export interface ItemInput {
  id?: number;
  title: string;
  description: string;
  emoji: string;
  image_url: string;
  cost: number;
  stock: number | null;
  per_user: number | null;
  question: string;
  subs_only: boolean;
  active: boolean;
}

export async function saveItem(i: ItemInput) {
  return asAdmin(async () => {
    const title = txt(i.title, 60);
    if (!title) throw new AppError("Dê um nome para o item.");
    const image = txt(i.image_url, 500);
    if (image && !/^https:\/\//i.test(image)) throw new AppError("O link da imagem precisa começar com https://");
    const v = {
      title,
      description: txt(i.description, 300),
      emoji: txt(i.emoji, 12) || "🎁",
      image: image || null,
      cost: toInt(i.cost, "Preço", 0, 10_000_000),
      stock: i.stock === null ? null : toInt(i.stock, "Estoque", 0, 1_000_000),
      perUser: i.per_user === null ? null : toInt(i.per_user, "Limite por pessoa", 1, 1_000_000),
      question: txt(i.question, 120) || null,
      subs: i.subs_only === true,
      active: i.active === true,
    };
    const sql = await db();
    if (i.id) {
      await sql`
        UPDATE shop_items SET title = ${v.title}, description = ${v.description}, emoji = ${v.emoji}, image_url = ${v.image},
          cost = ${v.cost}, stock = ${v.stock}, per_user = ${v.perUser}, question = ${v.question},
          subs_only = ${v.subs}, active = ${v.active}
        WHERE id = ${toInt(i.id)}`;
    } else {
      await sql`
        INSERT INTO shop_items (title, description, emoji, image_url, cost, stock, per_user, question, subs_only, active)
        VALUES (${v.title}, ${v.description}, ${v.emoji}, ${v.image}, ${v.cost}, ${v.stock}, ${v.perUser}, ${v.question},
                ${v.subs}, ${v.active})`;
    }
    refresh();
    return { message: i.id ? "Item salvo." : "Item criado." };
  });
}

/** Some da loja, mas os resgates já feitos continuam na fila e no histórico. */
export async function removeItem(id: number) {
  return asAdmin(async () => {
    const sql = await db();
    await sql`UPDATE shop_items SET archived = true, active = false WHERE id = ${toInt(id)}`;
    refresh();
    return { message: "Item removido da loja." };
  });
}

export async function addExampleItems() {
  return asAdmin(async () => {
    const sql = await db();
    const [c] = await sql`SELECT count(*)::int AS n FROM shop_items WHERE NOT archived`;
    if (c.n > 0) throw new AppError("A loja já tem itens.");
    await sql`
      INSERT INTO shop_items (title, description, emoji, cost, stock, question, active) VALUES
        ('VIP na PXG', 'VIP no PokeXGames, entregue pela Duda.', '👑', 75000, 1, 'Qual o nick do seu personagem?', false),
        ('VIP no PStory', 'VIP no PStory, entregue pela Duda.', '🌟', 55000, 1, 'Qual o nick do seu personagem?', false),
        ('Projeto de 1h de shiny 50% (PXG)', 'A Duda caça com você por 1 hora.', '✨', 15000, NULL, 'Qual shiny você quer?', false)`;
    refresh();
    return { message: "Exemplos criados como rascunho. Ajuste os preços e ative." };
  });
}

// ───────────── resgates ─────────────

export async function resolveRedemption(id: number, refund: boolean, note: string) {
  return asAdmin(async () => {
    const sql = await db();
    await sql`SELECT pf_resolve(${toInt(id)}, ${refund ? "refunded" : "done"}, ${txt(note, 200) || null})`;
    refresh();
    return { message: refund ? "Pontos devolvidos." : "Resgate entregue!" };
  });
}

// ───────────── ao vivo ─────────────

export async function spawnNow(rarity: number | null, name: string) {
  return asAdmin(async () => {
    const sql = await db();
    const { settings } = await getChannel(sql);
    const wanted = txt(name, 40);
    const found = wanted ? findSpecies(wanted) : null;
    if (wanted && !found) throw new AppError(`Não achei nenhum pokémon chamado "${wanted}". Use o nome em inglês ou o número.`);
    const { spawn, warning } = await spawnPokemon(sql, await getOwner(sql), settings, {
      speciesId: found?.id,
      rarity: rarity === null ? undefined : toInt(rarity, "Raridade", 0, 4),
    });
    refresh();
    return { message: `${spawn.name} apareceu!${warning ? ` ${warning}` : ""}` };
  });
}

/** Liga ou desliga as capturas. O resto da live (pontos, sequência, sorteio) continua igual. */
export async function setCaptures(on: boolean) {
  return asAdmin(async () => {
    const sql = await db();
    // o pokémon que estiver solto vai embora sem aviso no chat, e a contagem para o próximo recomeça
    await sql`
      WITH ajuste AS (
        UPDATE channel_state SET settings = settings || jsonb_build_object('captures_enabled', ${on === true}::boolean), next_spawn_at = NULL
        WHERE id = 1
      )
      UPDATE spawns SET closed = true, ends_at = least(ends_at, now() - interval '5 minutes') WHERE NOT closed AND NOT ${on === true}::boolean`;
    refresh();
    return { message: on ? "Capturas ligadas." : "Capturas desligadas. Nenhum pokémon aparece até você ligar de novo." };
  });
}

export async function sayInChat(text: string) {
  return asAdmin(async () => {
    const msg = txt(text, 450);
    if (!msg) throw new AppError("Escreva a mensagem.");
    const err = await say(await getOwner(await db()), msg);
    if (err) throw new AppError(err);
    return { message: "Mensagem enviada no chat." };
  });
}

// ───────────── clipes ─────────────

/** Tira da votação. Um clipe que já venceu também sai da página. */
export async function setClipRemoved(id: number, removed: boolean) {
  return asAdmin(async () => {
    const sql = await db();
    await sql`UPDATE clips SET removed = ${removed === true} WHERE id = ${toInt(id)}`;
    refresh();
    return { message: removed ? "Clipe removido." : "Clipe de volta." };
  });
}

export async function saveClipTiktok(id: number, url: string) {
  return asAdmin(async () => {
    const link = txt(url, 300);
    if (link && !/^https:\/\/([a-z0-9-]+\.)*tiktok\.com\//i.test(link)) throw new AppError("Cole o link do vídeo no TikTok, começando com https://");
    const sql = await db();
    await sql`UPDATE clips SET tiktok_url = ${link || null} WHERE id = ${toInt(id)}`;
    refresh();
    return { message: link ? "Link do TikTok publicado na página de clipes." : "Link retirado." };
  });
}

// ───────────── comunidade ─────────────

export async function adjustPoints(userId: string, delta: number, reason: string) {
  return asAdmin(async (u) => {
    const n = toInt(delta, "Quantidade", -10_000_000, 10_000_000);
    if (!n) throw new AppError("Informe quantos pontos dar ou tirar.");
    const sql = await db();
    await sql`SELECT pf_points(${String(userId)}, ${n}, ${`Ajuste de ${u.display_name}${txt(reason, 80) ? `: ${txt(reason, 80)}` : ""}`})`;
    refresh();
    return { message: n > 0 ? "Pontos adicionados." : "Pontos retirados." };
  });
}

/** Bloqueado não ganha pontos, não captura, não resgata, e os anúncios dele saem do mercado. */
export async function setBlocked(userId: string, blocked: boolean) {
  return asAdmin(async () => {
    const sql = await db();
    const id = String(userId);
    await sql`UPDATE players SET blocked = ${blocked === true} WHERE twitch_id = ${id}`;
    if (blocked) {
      await sql`SELECT pf_unlist(${id}, id, true) FROM listings WHERE seller_id = ${id} AND status = 'open'`;
    }
    refresh();
    return { message: blocked ? "Conta bloqueada." : "Conta desbloqueada." };
  });
}

// ───────────── ajustes ─────────────

export async function saveSettings(input: Partial<PlatformSettings>) {
  return asAdmin(async () => {
    const sql = await db();
    const { settings } = await getChannel(sql);
    // a ligação com a Twitch só muda por createBridge/removeBridge, e as capturas, pelo botão em Ao vivo
    const next = cleanSettings({ ...settings, ...input, captures_enabled: settings.captures_enabled, bridge_reward_id: settings.bridge_reward_id, bridge_points: settings.bridge_points });
    await sql`
      UPDATE channel_state SET settings = ${JSON.stringify(next)}::jsonb, next_spawn_at = NULL WHERE id = 1`;
    refresh();
    return { message: "Ajustes salvos." };
  });
}

/** Guarda a posição do cartão e mostra um lendário de mentira na overlay, para a Duda ajustar no OBS. */
export async function testOverlay(v: Pick<PlatformSettings, "overlay_right" | "overlay_top" | "overlay_size">) {
  return asAdmin(async () => {
    const sql = await db();
    const { settings } = await getChannel(sql);
    const next = cleanSettings({ ...settings, overlay_right: v.overlay_right, overlay_top: v.overlay_top, overlay_size: v.overlay_size });
    await sql`UPDATE channel_state SET settings = ${JSON.stringify(next)}::jsonb, overlay_test_at = now() WHERE id = 1`;
    refresh();
    return { message: "Posição salva. O teste aparece no OBS em alguns segundos." };
  });
}

/** Para quando o link vazar: o antigo para de funcionar na hora. */
export async function renewOverlayKey() {
  return asAdmin(async () => {
    const sql = await db();
    await sql`UPDATE channel_state SET overlay_key = replace(gen_random_uuid()::text, '-', '') WHERE id = 1`;
    refresh();
    return { message: "Link novo criado. Copie de novo e troque no OBS." };
  });
}

export async function saveDonate(name: string, info: string) {
  return asAdmin(async () => {
    const sql = await db();
    await sql`UPDATE channel_state SET last_donate = ${txt(name, 40) || null}, last_donate_info = ${txt(info, 40) || null} WHERE id = 1`;
    refresh();
    return { message: "Último donate atualizado na página inicial." };
  });
}

/** Cria no canal a recompensa de Pontos do Canal que vira pontos da plataforma. */
export async function createBridge(cost: number, points: number) {
  return asAdmin(async () => {
    const sql = await db();
    const owner = await getOwner(sql);
    if (!owner) throw new AppError("A Duda precisa entrar no painel com a conta dela primeiro.");
    const { settings } = await getChannel(sql);
    if (settings.bridge_reward_id) throw new AppError("A recompensa já existe.");
    const c = toInt(cost, "Custo", 1, 10_000_000);
    const p = toInt(points, "Pontos", 1, 1_000_000);
    const id = await createReward(owner, `Trocar por ${p} ${settings.points_name}`.slice(0, 45), c, "Os pontos caem na plataforma da Duda em até 1 minuto.");
    const next = { ...settings, bridge_reward_id: id, bridge_points: p };
    await sql`UPDATE channel_state SET settings = ${JSON.stringify(next)}::jsonb WHERE id = 1`;
    refresh();
    return { message: "Recompensa criada na Twitch!" };
  });
}

export async function removeBridge() {
  return asAdmin(async () => {
    const sql = await db();
    const owner = await getOwner(sql);
    const { settings } = await getChannel(sql);
    if (owner && settings.bridge_reward_id) {
      try {
        await deleteReward(owner, settings.bridge_reward_id);
      } catch (err) {
        // 404: alguém já apagou pelo painel da Twitch
        if ((err as { status?: number }).status !== 404) throw err;
      }
    }
    await sql`
      UPDATE channel_state SET settings = ${JSON.stringify({ ...settings, bridge_reward_id: "" })}::jsonb WHERE id = 1`;
    refresh();
    return { message: "Recompensa removida da Twitch." };
  });
}
