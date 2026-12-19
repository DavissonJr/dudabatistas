import "server-only";
import { timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { getChannel } from "./player";
import { toSpawn, type SpawnRow } from "./pokemon/dex";
import { EPIC, LEGENDARY } from "./pokemon/meta";

// O que a fonte de navegador do OBS mostra: só épico, lendário e (se ligado) shiny.

export interface OverlayMon {
  id: number;
  speciesId: number;
  name: string;
  rarity: number;
  level: number;
  shiny: boolean;
  /** segundos que faltam; zero ou menos quer dizer que acabou e o resultado já vale */
  left: number;
  total: number;
  /** segundos desde que apareceu */
  age: number;
  attempts: number;
  winners: string[];
}

export interface OverlayState {
  command: string;
  right: number;
  top: number;
  size: number;
  mon: OverlayMon | null;
}

/** Por quanto tempo depois do fim o resultado ainda é enviado. */
const RESULT_SECONDS = 20;
const TEST = { open: 20, speciesId: 384, level: 62 };

export async function isOverlayKey(key: string | null | undefined): Promise<boolean> {
  if (!key) return false;
  const sql = await db();
  const [row] = await sql`SELECT overlay_key FROM channel_state WHERE id = 1`;
  const a = Buffer.from(key);
  const b = Buffer.from(String(row?.overlay_key ?? ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

type Row = SpawnRow & { left_s: number; age_s: number; attempts: number; winners: string[] };

function pack(r: Row): OverlayMon {
  const sp = toSpawn(r);
  return {
    id: sp.id,
    speciesId: sp.speciesId,
    name: sp.name,
    rarity: sp.rarity,
    level: sp.level,
    shiny: sp.shiny,
    left: r.left_s,
    total: r.left_s + r.age_s,
    age: r.age_s,
    attempts: r.attempts,
    winners: r.winners,
  };
}

export async function overlayState(): Promise<OverlayState> {
  const sql = await db();
  // os segundos são contados no banco: o relógio do PC da live pode estar errado
  const [{ settings: s }, spawns, tests] = await Promise.all([
    getChannel(sql),
    sql`
      SELECT s.*, extract(epoch FROM s.ends_at - now())::float8 AS left_s, extract(epoch FROM now() - s.started_at)::float8 AS age_s,
        (SELECT count(*)::int FROM catches c WHERE c.spawn_id = s.id) AS attempts,
        (SELECT coalesce(json_agg(p.display_name ORDER BY c.created_at), '[]'::json)
         FROM catches c JOIN players p ON p.twitch_id = c.user_id WHERE c.spawn_id = s.id AND c.success) AS winners
      FROM (SELECT * FROM spawns ORDER BY id DESC LIMIT 3) s
      WHERE s.ends_at > now() - make_interval(secs => ${RESULT_SECONDS}::int)
      ORDER BY s.id DESC`,
    sql`
      SELECT extract(epoch FROM overlay_test_at)::float8 AS at, extract(epoch FROM now() - overlay_test_at)::float8 AS age
      FROM channel_state WHERE id = 1 AND overlay_test_at > now() - make_interval(secs => ${TEST.open + RESULT_SECONDS}::int)`,
  ]);

  const real = (spawns as Row[]).map(pack).find((m) => m.rarity === EPIC || m.rarity === LEGENDARY || (m.shiny && s.overlay_shiny));
  const test = tests[0] as { at: number; age: number } | undefined;
  let mon = real ?? null;
  // um pokémon de verdade solto agora vale mais que o teste
  if (test && !(real && real.left > 0)) {
    mon = pack({
      id: -Math.round(test.at),
      species_id: TEST.speciesId,
      level: TEST.level,
      shiny: false,
      ends_at: new Date(),
      left_s: TEST.open - test.age,
      age_s: test.age,
      attempts: 12,
      winners: ["viewer_um", "viewer_dois"],
    });
  }
  return { command: s.spawn_command, right: s.overlay_right, top: s.overlay_top, size: s.overlay_size, mon };
}
