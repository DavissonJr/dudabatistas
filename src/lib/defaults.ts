import type { SettingsValues } from "./types";

export const DEFAULT_IGNORED = [
  "nightbot",
  "streamelements",
  "streamlabs",
  "moobot",
  "fossabot",
  "wizebot",
  "soundalerts",
  "sery_bot",
  "kofistreambot",
  "botrixoficial",
  "commanderroot",
].join(", ");

export const DEFAULT_SETTINGS: SettingsValues = {
  title: "Sorteio VIP",
  entry_mode: "keyword",
  keyword: "!vip",
  subs_auto_entry: true,
  include_gifted: true,
  weight_non_sub: 1,
  weight_t1: 2,
  weight_t2: 3,
  weight_t3: 5,
  response_seconds: 120,
  announce_in_chat: true,
  ignored_users: DEFAULT_IGNORED,
};

/** Normaliza a lista de usuários ignorados em um Set de logins minúsculos. */
export function parseIgnored(raw: string): Set<string> {
  return new Set(
    raw
      .split(/[\s,;]+/)
      .map((s) => s.trim().replace(/^@/, "").toLowerCase())
      .filter(Boolean),
  );
}

export function formatDuration(secs: number): string {
  if (secs < 60) return `${secs} segundos`;
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  const min = `${m} minuto${m > 1 ? "s" : ""}`;
  return s ? `${min} e ${s}s` : min;
}

/** A mensagem conta como inscrição se a primeira palavra for o comando. */
export function matchesKeyword(text: string, keyword: string): boolean {
  const first = text
    .replace(/[\u{E0000}\u{E0001}-\u{E007F}​-‍﻿]/gu, "")
    .trim()
    .split(/\s+/)[0];
  return !!first && first.toLowerCase() === keyword.trim().toLowerCase();
}
