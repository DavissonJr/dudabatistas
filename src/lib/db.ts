import "server-only";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { channelLogin } from "./env";
import { PLATFORM_SCHEMA } from "./schema-platform";

export type Sql = NeonQueryFunction<false, false>;

let client: Sql | null = null;
let schemaReady: Promise<void> | null = null;

/** Aumente este número sempre que mudar SCHEMA ou PLATFORM_SCHEMA: é o que faz o banco ser atualizado. */
const SCHEMA_VERSION = 11;

// O schema é criado sozinho na primeira requisição: basta configurar a DATABASE_URL.
const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    twitch_id      TEXT PRIMARY KEY,
    login          TEXT NOT NULL,
    display_name   TEXT NOT NULL,
    profile_image  TEXT,
    access_token   TEXT NOT NULL,
    refresh_token  TEXT NOT NULL,
    expires_at     TIMESTAMPTZ NOT NULL,
    scopes         TEXT NOT NULL DEFAULT '',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS giveaways (
    id                SERIAL PRIMARY KEY,
    owner_id          TEXT NOT NULL REFERENCES users(twitch_id) ON DELETE CASCADE,
    title             TEXT NOT NULL,
    keyword           TEXT NOT NULL,
    status            TEXT NOT NULL DEFAULT 'open',
    subs_auto_entry   BOOLEAN NOT NULL DEFAULT true,
    include_gifted    BOOLEAN NOT NULL DEFAULT true,
    weight_non_sub    REAL NOT NULL DEFAULT 1,
    weight_t1         REAL NOT NULL DEFAULT 2,
    weight_t2         REAL NOT NULL DEFAULT 3,
    weight_t3         REAL NOT NULL DEFAULT 5,
    response_seconds  INT  NOT NULL DEFAULT 120,
    announce_in_chat  BOOLEAN NOT NULL DEFAULT true,
    ignored_users     TEXT NOT NULL DEFAULT '',
    subs_synced_at    TIMESTAMPTZ,
    subs_count        INT,
    subs_sync_error   TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS giveaways_owner_idx ON giveaways(owner_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS entries (
    giveaway_id   INT  NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
    user_id       TEXT NOT NULL,
    login         TEXT NOT NULL,
    display_name  TEXT NOT NULL,
    tier          TEXT,
    is_gift       BOOLEAN NOT NULL DEFAULT false,
    chatted       BOOLEAN NOT NULL DEFAULT false,
    removed       BOOLEAN NOT NULL DEFAULT false,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (giveaway_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS draws (
    id                SERIAL PRIMARY KEY,
    giveaway_id       INT  NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
    user_id           TEXT NOT NULL,
    login             TEXT NOT NULL,
    display_name      TEXT NOT NULL,
    profile_image     TEXT,
    tier              TEXT,
    is_sub            BOOLEAN NOT NULL,
    weight            REAL NOT NULL,
    chance            REAL NOT NULL,
    needs_response    BOOLEAN NOT NULL,
    status            TEXT NOT NULL,
    drawn_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    deadline_at       TIMESTAMPTZ,
    responded_at      TIMESTAMPTZ,
    response_message  TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS draws_giveaway_idx ON draws(giveaway_id, drawn_at DESC)`,
  // modo "todos que estão assistindo"
  `ALTER TABLE giveaways ADD COLUMN IF NOT EXISTS entry_mode TEXT NOT NULL DEFAULT 'keyword'`,
  `ALTER TABLE giveaways ADD COLUMN IF NOT EXISTS viewers_synced_at TIMESTAMPTZ`,
  `ALTER TABLE giveaways ADD COLUMN IF NOT EXISTS viewers_count INT`,
  `ALTER TABLE giveaways ADD COLUMN IF NOT EXISTS viewers_sync_error TEXT`,
  `ALTER TABLE entries ADD COLUMN IF NOT EXISTS present BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE entries ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ`,
];

/** Só roda o schema quando a versão do banco está atrás da do código. */
async function migrate(c: Sql): Promise<void> {
  try {
    const rows = await c`SELECT version FROM schema_meta WHERE id = 1`;
    if (Number(rows[0]?.version) >= SCHEMA_VERSION) return;
  } catch (err) {
    if ((err as { code?: string }).code !== "42P01") throw err; // tabela ainda não existe
  }
  await c.transaction([
    c.query("SELECT pg_advisory_xact_lock(728301)"), // duas instâncias subindo juntas não se atropelam
    ...[...SCHEMA, ...PLATFORM_SCHEMA].map((stmt) => c.query(stmt)),
    c.query("UPDATE players SET streamer = (login = $1) WHERE streamer <> (login = $1)", [channelLogin()]),
    c.query("CREATE TABLE IF NOT EXISTS schema_meta (id INT PRIMARY KEY, version INT NOT NULL)"),
    c.query(
      `INSERT INTO schema_meta (id, version) VALUES (1, ${SCHEMA_VERSION})
       ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version`,
    ),
  ]);
}

export async function db(): Promise<Sql> {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL não configurada");
    client = neon(url);
  }
  if (!schemaReady) {
    schemaReady = migrate(client).catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  await schemaReady;
  return client;
}
