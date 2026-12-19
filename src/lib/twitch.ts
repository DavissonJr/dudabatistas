import "server-only";
import { db } from "./db";
import { env } from "./env";
import type { Tier } from "./types";

const AUTH = "https://id.twitch.tv/oauth2";
const HELIX = "https://api.twitch.tv/helix";

/**
 * channel:read:subscriptions → lista de subs
 * user:write:chat            → anunciar ganhador no chat
 * moderator:read:chatters    → lista de quem está na live (modo "todos que estão assistindo" e pontos)
 * moderator:read:followers   → último seguidor na página inicial
 * channel:manage:redemptions → recompensa de Pontos do Canal que vira pontos da plataforma
 *
 * Só quem entra no painel autoriza isso. Viewer entra sem dar permissão nenhuma.
 */
export const CHATTERS_SCOPE = "moderator:read:chatters";
export const FOLLOWERS_SCOPE = "moderator:read:followers";
export const REDEMPTIONS_SCOPE = "channel:manage:redemptions";
export const TWITCH_SCOPES = [
  "channel:read:subscriptions",
  "user:write:chat",
  CHATTERS_SCOPE,
  FOLLOWERS_SCOPE,
  REDEMPTIONS_SCOPE,
];

export function hasScope(user: Pick<UserRow, "scopes">, scope: string): boolean {
  return user.scopes.split(/\s+/).includes(scope);
}

export class TwitchError extends Error {
  constructor(
    message: string,
    public status = 500,
  ) {
    super(message);
  }
}

export interface UserRow {
  twitch_id: string;
  login: string;
  display_name: string;
  profile_image: string | null;
  access_token: string;
  refresh_token: string;
  expires_at: string | Date;
  scopes: string;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  scope?: string[];
}

export interface TwitchUser {
  id: string;
  login: string;
  display_name: string;
  profile_image_url: string;
  created_at?: string;
}

export interface TwitchSub {
  user_id: string;
  user_login: string;
  user_name: string;
  tier: Tier;
  is_gift: boolean;
}

export interface TwitchChatter {
  user_id: string;
  user_login: string;
  user_name: string;
}

export function authorizeUrl(redirectUri: string, state: string, scopes: string[]): string {
  const p = new URLSearchParams({
    client_id: env("TWITCH_CLIENT_ID"),
    redirect_uri: redirectUri,
    response_type: "code",
    scope: scopes.join(" "),
    state,
  });
  return `${AUTH}/authorize?${p}`;
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${AUTH}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("TWITCH_CLIENT_ID"),
      client_secret: env("TWITCH_CLIENT_SECRET"),
      ...body,
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text();
    throw new TwitchError(`Falha ao obter token da Twitch: ${text}`, res.status === 400 ? 401 : res.status);
  }
  return res.json();
}

export function exchangeCode(code: string, redirectUri: string) {
  return tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri });
}

export async function fetchMe(accessToken: string): Promise<TwitchUser> {
  const res = await fetch(`${HELIX}/users`, {
    headers: { Authorization: `Bearer ${accessToken}`, "Client-Id": env("TWITCH_CLIENT_ID") },
    cache: "no-store",
  });
  if (!res.ok) throw new TwitchError("Não foi possível ler o perfil da Twitch", res.status);
  const json = (await res.json()) as { data: TwitchUser[] };
  if (!json.data[0]) throw new TwitchError("Perfil da Twitch vazio", 500);
  return json.data[0];
}

/** Renova o token salvo no banco e atualiza o objeto do usuário em memória. */
async function refreshUserToken(user: UserRow): Promise<string> {
  let tokens: TokenResponse;
  try {
    tokens = await tokenRequest({ grant_type: "refresh_token", refresh_token: user.refresh_token });
  } catch {
    throw new TwitchError("Sua sessão da Twitch expirou. Saia e entre novamente.", 401);
  }
  const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
  const sql = await db();
  await sql`
    UPDATE users SET access_token = ${tokens.access_token}, refresh_token = ${tokens.refresh_token},
      expires_at = ${expiresAt}, updated_at = now()
    WHERE twitch_id = ${user.twitch_id}`;
  user.access_token = tokens.access_token;
  user.refresh_token = tokens.refresh_token;
  user.expires_at = expiresAt;
  return tokens.access_token;
}

async function accessTokenFor(user: UserRow): Promise<string> {
  if (new Date(user.expires_at).getTime() - Date.now() > 60_000) return user.access_token;
  return refreshUserToken(user);
}

export async function helix<T>(user: UserRow, path: string, init: RequestInit = {}): Promise<T> {
  const call = (token: string) =>
    fetch(`${HELIX}${path}`, {
      ...init,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${token}`,
        "Client-Id": env("TWITCH_CLIENT_ID"),
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  let res = await call(await accessTokenFor(user));
  if (res.status === 401) res = await call(await refreshUserToken(user));
  if (!res.ok) {
    let msg = `Twitch respondeu ${res.status}`;
    try {
      const j = (await res.json()) as { message?: string };
      if (j.message) msg = j.message;
    } catch {}
    throw new TwitchError(msg, res.status);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** Busca TODOS os subs do canal (paginado de 100 em 100). */
export async function getAllSubscriptions(user: UserRow): Promise<TwitchSub[]> {
  const byId = new Map<string, TwitchSub>();
  let cursor: string | undefined;
  for (let page = 0; page < 300; page++) {
    const q = new URLSearchParams({ broadcaster_id: user.twitch_id, first: "100" });
    if (cursor) q.set("after", cursor);
    const res = await helix<{ data: TwitchSub[]; pagination?: { cursor?: string } }>(
      user,
      `/subscriptions?${q}`,
    );
    for (const s of res.data) byId.set(s.user_id, s);
    cursor = res.pagination?.cursor;
    if (!cursor || res.data.length === 0) break;
  }
  return [...byId.values()];
}

/**
 * Busca TODO mundo que está conectado na live agora (paginado de 1000 em 1000).
 * Inclui quem só está assistindo sem falar nada, desde que esteja logado na Twitch.
 * A própria dona do canal consulta como "moderadora" dela mesma.
 */
export async function getAllChatters(user: UserRow): Promise<{ chatters: TwitchChatter[]; total: number }> {
  if (!hasScope(user, CHATTERS_SCOPE)) {
    throw new TwitchError(
      "Falta permissão para ver quem está na live. Clique em \"Reconectar com a Twitch\" para liberar.",
      403,
    );
  }
  const byId = new Map<string, TwitchChatter>();
  let total = 0;
  let cursor: string | undefined;
  for (let page = 0; page < 100; page++) {
    const q = new URLSearchParams({ broadcaster_id: user.twitch_id, moderator_id: user.twitch_id, first: "1000" });
    if (cursor) q.set("after", cursor);
    const res = await helix<{ data: TwitchChatter[]; total: number; pagination?: { cursor?: string } }>(
      user,
      `/chat/chatters?${q}`,
    );
    for (const c of res.data) byId.set(c.user_id, c);
    total = res.total ?? byId.size;
    cursor = res.pagination?.cursor;
    if (!cursor || res.data.length === 0) break;
  }
  return { chatters: [...byId.values()], total };
}

/** Perfis públicos, de 100 em 100 (limite da Twitch). */
export async function getUsers(user: UserRow, ids: string[]): Promise<TwitchUser[]> {
  const pages: Promise<{ data: TwitchUser[] }>[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const q = new URLSearchParams(ids.slice(i, i + 100).map((id) => ["id", id]));
    pages.push(helix<{ data: TwitchUser[] }>(user, `/users?${q}`));
  }
  return (await Promise.all(pages)).flatMap((p) => p.data);
}

export async function getProfileImage(user: UserRow, userId: string): Promise<string | null> {
  try {
    const res = await helix<{ data: TwitchUser[] }>(user, `/users?id=${encodeURIComponent(userId)}`);
    return res.data[0]?.profile_image_url ?? null;
  } catch {
    return null;
  }
}

/** Envia uma mensagem no chat do próprio canal, com a conta da streamer. */
export async function sendChatMessage(user: UserRow, message: string): Promise<void> {
  const res = await helix<{ data: { is_sent: boolean; drop_reason?: { message: string } | null }[] }>(
    user,
    "/chat/messages",
    {
      method: "POST",
      body: JSON.stringify({
        broadcaster_id: user.twitch_id,
        sender_id: user.twitch_id,
        message: message.slice(0, 500),
      }),
    },
  );
  const r = res.data?.[0];
  if (r && !r.is_sent) throw new TwitchError(r.drop_reason?.message ?? "Mensagem não enviada", 400);
}

// ───────────── plataforma ─────────────

export interface TwitchStream {
  id: string;
  title: string;
  game_name: string;
  viewer_count: number;
  started_at: string;
}

export interface TwitchClip {
  id: string;
  broadcaster_id: string;
  title: string;
  thumbnail_url: string;
  duration: number;
  created_at: string;
}

export async function getClip(user: UserRow, slug: string): Promise<TwitchClip | null> {
  const res = await helix<{ data: TwitchClip[] }>(user, `/clips?id=${encodeURIComponent(slug)}`);
  return res.data[0] ?? null;
}

/** A live que está no ar agora, ou null se o canal estiver offline. */
export async function getStream(user: UserRow): Promise<TwitchStream | null> {
  const res = await helix<{ data: TwitchStream[] }>(user, `/streams?user_id=${user.twitch_id}`);
  return res.data[0] ?? null;
}

export async function getLastFollower(user: UserRow): Promise<string | null> {
  const res = await helix<{ data: { user_name: string }[] }>(
    user,
    `/channels/followers?broadcaster_id=${user.twitch_id}&first=1`,
  );
  return res.data[0]?.user_name ?? null;
}

// Pontos do Canal. A Twitch só deixa um app ver e concluir resgates de recompensas que ELE criou,
// por isso a recompensa de troca nasce por aqui e não pelo painel da Twitch.

export async function createReward(user: UserRow, title: string, cost: number, prompt: string): Promise<string> {
  const res = await helix<{ data: { id: string }[] }>(
    user,
    `/channel_points/custom_rewards?broadcaster_id=${user.twitch_id}`,
    { method: "POST", body: JSON.stringify({ title, cost, prompt, is_enabled: true, background_color: "#FF8FD0" }) },
  );
  return res.data[0].id;
}

export async function deleteReward(user: UserRow, rewardId: string): Promise<void> {
  const q = new URLSearchParams({ broadcaster_id: user.twitch_id, id: rewardId });
  await helix(user, `/channel_points/custom_rewards?${q}`, { method: "DELETE" });
}

export interface TwitchRedemption {
  id: string;
  user_id: string;
  user_login: string;
  user_name: string;
}

export async function getPendingRedemptions(user: UserRow, rewardId: string): Promise<TwitchRedemption[]> {
  const q = new URLSearchParams({
    broadcaster_id: user.twitch_id,
    reward_id: rewardId,
    status: "UNFULFILLED",
    first: "50",
  });
  return (await helix<{ data: TwitchRedemption[] }>(user, `/channel_points/custom_rewards/redemptions?${q}`)).data;
}

export async function fulfillRedemptions(user: UserRow, rewardId: string, ids: string[]): Promise<void> {
  const q = new URLSearchParams({ broadcaster_id: user.twitch_id, reward_id: rewardId });
  for (const id of ids) q.append("id", id);
  await helix(user, `/channel_points/custom_rewards/redemptions?${q}`, {
    method: "PATCH",
    body: JSON.stringify({ status: "FULFILLED" }),
  });
}
