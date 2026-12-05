// Tipos compartilhados entre servidor e navegador.

export type Tier = "1000" | "2000" | "3000";
export type GiveawayStatus = "open" | "closed" | "finished";
/** waiting = aguardando resposta no chat; confirmed = ganhador válido; rerolled = descartado */
export type DrawStatus = "waiting" | "confirmed" | "rerolled";
/** keyword = não-subs digitam o comando no chat; viewers = todo mundo que está na live concorre */
export type EntryMode = "keyword" | "viewers";

export interface SettingsValues {
  title: string;
  entry_mode: EntryMode;
  keyword: string;
  subs_auto_entry: boolean;
  include_gifted: boolean;
  weight_non_sub: number;
  weight_t1: number;
  weight_t2: number;
  weight_t3: number;
  response_seconds: number;
  announce_in_chat: boolean;
  ignored_users: string;
}

export interface GiveawayDTO extends SettingsValues {
  id: number;
  owner_id: string;
  status: GiveawayStatus;
  subs_synced_at: string | null;
  subs_count: number | null;
  subs_sync_error: string | null;
  viewers_synced_at: string | null;
  viewers_count: number | null;
  viewers_sync_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface EntryDTO {
  user_id: string;
  login: string;
  display_name: string;
  tier: Tier | null;
  is_gift: boolean;
  chatted: boolean;
  removed: boolean;
  /** está na live agora (lista de quem está assistindo da Twitch) */
  present: boolean;
  last_seen_at: string | null;
  created_at: string;
  // calculados
  isSub: boolean;
  weight: number;
  chance: number;
  reason: string | null;
  alreadyDrawn: boolean;
}

export interface DrawDTO {
  id: number;
  giveaway_id: number;
  user_id: string;
  login: string;
  display_name: string;
  profile_image: string | null;
  tier: Tier | null;
  is_sub: boolean;
  weight: number;
  chance: number;
  needs_response: boolean;
  status: DrawStatus;
  drawn_at: string;
  deadline_at: string | null;
  responded_at: string | null;
  response_message: string | null;
}

export interface RoomStats {
  subs: number;
  nonSubs: number;
  eligible: number;
  /** quantos estão na live agora (pela última atualização) */
  present: number;
  totalWeight: number;
  totalEntries: number;
}

export interface RoomState {
  giveaway: GiveawayDTO;
  entries: EntryDTO[];
  draws: DrawDTO[];
  stats: RoomStats;
  serverNow: string;
}

export function tierLabel(t: Tier | null): string {
  if (t === "3000") return "T3";
  if (t === "2000") return "T2";
  return "T1";
}
