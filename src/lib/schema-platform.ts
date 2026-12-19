// Tabelas e funções da plataforma (pontos, loja, pokémon, mercado, arena).
//
// Tudo que mexe em mais de uma tabela (gastar pontos, vender, trocar…) é uma função no banco:
// ou acontece inteiro ou não acontece nada, mesmo com dois cliques ao mesmo tempo.
// Erros que o viewer pode ver começam com "APP:" (ver lib/act.ts).

export const PLATFORM_SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS players (
    twitch_id          TEXT PRIMARY KEY,
    login              TEXT NOT NULL,
    display_name       TEXT NOT NULL,
    profile_image      TEXT,
    twitch_created_at  TIMESTAMPTZ,
    registered_at      TIMESTAMPTZ,
    specialty          TEXT,
    points             INT NOT NULL DEFAULT 0 CHECK (points >= 0),
    watch_minutes      INT NOT NULL DEFAULT 0,
    sub_tier           TEXT,
    rating             INT NOT NULL DEFAULT 1000,
    wins               INT NOT NULL DEFAULT 0,
    losses             INT NOT NULL DEFAULT 0,
    blocked            BOOLEAN NOT NULL DEFAULT false,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at       TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS channel_state (
    id               INT PRIMARY KEY CHECK (id = 1),
    settings         JSONB NOT NULL DEFAULT '{}',
    live             BOOLEAN NOT NULL DEFAULT false,
    live_title       TEXT,
    live_game        TEXT,
    live_viewers     INT,
    minute_at        TIMESTAMPTZ,
    subs_at          TIMESTAMPTZ,
    next_spawn_at    TIMESTAMPTZ,
    last_follower    TEXT,
    last_sub         TEXT,
    last_donate      TEXT,
    last_donate_info TEXT
  )`,
  `INSERT INTO channel_state (id) VALUES (1) ON CONFLICT DO NOTHING`,
  // minutos de live desde o último épico e o último lendário (continuam de uma live para a outra)
  `ALTER TABLE channel_state ADD COLUMN IF NOT EXISTS epic_minutes INT NOT NULL DEFAULT 0`,
  `ALTER TABLE channel_state ADD COLUMN IF NOT EXISTS legendary_minutes INT NOT NULL DEFAULT 0`,
  // a overlay do OBS não tem login: quem tem esta chave pode abri-la e tocar o motor da live
  `ALTER TABLE channel_state ADD COLUMN IF NOT EXISTS overlay_key TEXT`,
  `ALTER TABLE channel_state ADD COLUMN IF NOT EXISTS overlay_test_at TIMESTAMPTZ`,
  `UPDATE channel_state SET overlay_key = replace(gen_random_uuid()::text, '-', '') WHERE overlay_key IS NULL`,
  `CREATE TABLE IF NOT EXISTS points_ledger (
    id          BIGSERIAL PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    delta       INT NOT NULL,
    balance     INT NOT NULL,
    reason      TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS points_ledger_user_idx ON points_ledger(user_id, id DESC)`,
  `CREATE TABLE IF NOT EXISTS shop_items (
    id           SERIAL PRIMARY KEY,
    title        TEXT NOT NULL,
    description  TEXT NOT NULL DEFAULT '',
    emoji        TEXT NOT NULL DEFAULT '🎁',
    image_url    TEXT,
    cost         INT NOT NULL CHECK (cost >= 0),
    stock        INT CHECK (stock >= 0),
    per_user     INT,
    question     TEXT,
    subs_only    BOOLEAN NOT NULL DEFAULT false,
    active       BOOLEAN NOT NULL DEFAULT true,
    archived     BOOLEAN NOT NULL DEFAULT false,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS redemptions (
    id           SERIAL PRIMARY KEY,
    item_id      INT NOT NULL REFERENCES shop_items(id),
    user_id      TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    title        TEXT NOT NULL,
    emoji        TEXT NOT NULL,
    cost         INT NOT NULL,
    question     TEXT,
    answer       TEXT,
    status       TEXT NOT NULL DEFAULT 'pending',
    note         TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at  TIMESTAMPTZ
  )`,
  `CREATE INDEX IF NOT EXISTS redemptions_queue_idx ON redemptions(status, created_at)`,
  `CREATE INDEX IF NOT EXISTS redemptions_user_idx ON redemptions(user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS spawns (
    id          SERIAL PRIMARY KEY,
    species_id  INT NOT NULL,
    level       INT NOT NULL,
    shiny       BOOLEAN NOT NULL DEFAULT false,
    started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    ends_at     TIMESTAMPTZ NOT NULL,
    closed      BOOLEAN NOT NULL DEFAULT false
  )`,
  // só pode existir um pokémon solto por vez
  `CREATE UNIQUE INDEX IF NOT EXISTS spawns_one_open_idx ON spawns((true)) WHERE NOT closed`,
  `CREATE TABLE IF NOT EXISTS catches (
    spawn_id    INT NOT NULL REFERENCES spawns(id) ON DELETE CASCADE,
    user_id     TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    ball        TEXT NOT NULL,
    success     BOOLEAN NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (spawn_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS pokemon (
    id          SERIAL PRIMARY KEY,
    owner_id    TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    species_id  INT NOT NULL,
    level       INT NOT NULL DEFAULT 5,
    xp          INT NOT NULL DEFAULT 0,
    shiny       BOOLEAN NOT NULL DEFAULT false,
    starter     BOOLEAN NOT NULL DEFAULT false,
    team_slot   INT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS pokemon_owner_idx ON pokemon(owner_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS pokemon_starter_idx ON pokemon(owner_id) WHERE starter`,
  `CREATE TABLE IF NOT EXISTS listings (
    id          SERIAL PRIMARY KEY,
    pokemon_id  INT NOT NULL REFERENCES pokemon(id) ON DELETE CASCADE,
    seller_id   TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    buyer_id    TEXT,
    price       INT CHECK (price > 0),
    wants       TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'open',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    closed_at   TIMESTAMPTZ
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS listings_open_idx ON listings(pokemon_id) WHERE status = 'open'`,
  `CREATE TABLE IF NOT EXISTS trade_offers (
    id          SERIAL PRIMARY KEY,
    listing_id  INT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    user_id     TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    pokemon_id  INT NOT NULL REFERENCES pokemon(id) ON DELETE CASCADE,
    status      TEXT NOT NULL DEFAULT 'pending',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS trade_offers_one_idx ON trade_offers(listing_id, pokemon_id) WHERE status = 'pending'`,
  `CREATE TABLE IF NOT EXISTS battles (
    id           SERIAL PRIMARY KEY,
    attacker_id  TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    defender_id  TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    won          BOOLEAN NOT NULL,
    delta        INT NOT NULL,
    log          JSONB NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS battles_attacker_idx ON battles(attacker_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS battles_defender_idx ON battles(defender_id, created_at DESC)`,
  // resgates de Pontos do Canal (Twitch) já convertidos: impede creditar duas vezes
  `CREATE TABLE IF NOT EXISTS twitch_redemptions (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL,
    points      INT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  // mensagens do chat já tratadas: o painel pode estar aberto em várias abas
  `CREATE TABLE IF NOT EXISTS chat_seen (
    id       TEXT PRIMARY KEY,
    seen_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,

  // ───────── funções ─────────
  `CREATE OR REPLACE FUNCTION pf_points(p_uid TEXT, p_delta INT, p_reason TEXT) RETURNS INT AS $$
  DECLARE v INT;
  BEGIN
    UPDATE players SET points = points + p_delta WHERE twitch_id = p_uid AND points + p_delta >= 0 RETURNING points INTO v;
    IF v IS NULL THEN RAISE EXCEPTION 'APP:Pontos insuficientes.'; END IF;
    IF p_delta <> 0 THEN
      INSERT INTO points_ledger (user_id, delta, balance, reason) VALUES (p_uid, p_delta, v, p_reason);
    END IF;
    RETURN v;
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_redeem(p_uid TEXT, p_item INT, p_cost INT, p_answer TEXT) RETURNS INT AS $$
  DECLARE i shop_items%ROWTYPE; n INT; v INT;
  BEGIN
    SELECT * INTO i FROM shop_items WHERE id = p_item FOR UPDATE;
    IF NOT FOUND OR NOT i.active OR i.archived THEN RAISE EXCEPTION 'APP:Esse item não está mais na loja.'; END IF;
    IF i.cost <> p_cost THEN RAISE EXCEPTION 'APP:O preço desse item mudou. Atualize a página.'; END IF;
    IF i.stock = 0 THEN RAISE EXCEPTION 'APP:Esse item esgotou.'; END IF;
    IF i.question IS NOT NULL AND coalesce(trim(p_answer), '') = '' THEN RAISE EXCEPTION 'APP:Responda: %', i.question; END IF;
    IF i.subs_only AND NOT EXISTS (SELECT 1 FROM players WHERE twitch_id = p_uid AND sub_tier IS NOT NULL) THEN
      RAISE EXCEPTION 'APP:Esse item é só para subs.';
    END IF;
    IF i.per_user IS NOT NULL THEN
      SELECT count(*) INTO n FROM redemptions WHERE item_id = i.id AND user_id = p_uid AND status <> 'refunded';
      IF n >= i.per_user THEN RAISE EXCEPTION 'APP:Você já atingiu o limite de resgates desse item.'; END IF;
    END IF;
    PERFORM pf_points(p_uid, -i.cost, 'Loja: ' || i.title);
    UPDATE shop_items SET stock = stock - 1 WHERE id = i.id AND stock IS NOT NULL;
    INSERT INTO redemptions (item_id, user_id, title, emoji, cost, question, answer)
      VALUES (i.id, p_uid, i.title, i.emoji, i.cost, i.question, CASE WHEN i.question IS NULL THEN NULL ELSE trim(p_answer) END)
      RETURNING id INTO v;
    RETURN v;
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_resolve(p_id INT, p_status TEXT, p_note TEXT) RETURNS TEXT AS $$
  DECLARE r redemptions%ROWTYPE;
  BEGIN
    SELECT * INTO r FROM redemptions WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'APP:Resgate não encontrado.'; END IF;
    IF r.status <> 'pending' THEN RAISE EXCEPTION 'APP:Esse resgate já foi finalizado.'; END IF;
    UPDATE redemptions SET status = p_status, note = p_note, resolved_at = now() WHERE id = p_id;
    IF p_status = 'refunded' THEN
      PERFORM pf_points(r.user_id, r.cost, 'Devolução: ' || r.title);
      UPDATE shop_items SET stock = stock + 1 WHERE id = r.item_id AND stock IS NOT NULL;
    END IF;
    RETURN r.user_id;
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_catch(p_spawn INT, p_uid TEXT, p_ball TEXT, p_cost INT, p_success BOOLEAN) RETURNS INT AS $$
  DECLARE s spawns%ROWTYPE; v INT;
  BEGIN
    SELECT * INTO s FROM spawns WHERE id = p_spawn FOR SHARE;
    IF NOT FOUND OR s.closed OR s.ends_at < now() THEN RAISE EXCEPTION 'APP:O pokémon já fugiu!'; END IF;
    INSERT INTO catches (spawn_id, user_id, ball, success) VALUES (p_spawn, p_uid, p_ball, p_success) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RAISE EXCEPTION 'APP:Você já tentou capturar esse pokémon.'; END IF;
    PERFORM pf_points(p_uid, -p_cost, 'Pokébola melhor');
    IF p_success THEN
      INSERT INTO pokemon (owner_id, species_id, level, shiny) VALUES (p_uid, s.species_id, s.level, s.shiny) RETURNING id INTO v;
    END IF;
    RETURN v;
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_start(p_uid TEXT, p_specialty TEXT, p_species INT) RETURNS VOID AS $$
  BEGIN
    IF EXISTS (SELECT 1 FROM pokemon WHERE owner_id = p_uid AND starter) OR
       EXISTS (SELECT 1 FROM players WHERE twitch_id = p_uid AND specialty IS NOT NULL) THEN
      RAISE EXCEPTION 'APP:Seu personagem já foi criado.';
    END IF;
    UPDATE players SET specialty = p_specialty WHERE twitch_id = p_uid;
    INSERT INTO pokemon (owner_id, species_id, level, starter, team_slot) VALUES (p_uid, p_species, 10, true,
      (SELECT min(s) FROM generate_series(1, 3) s WHERE NOT EXISTS (SELECT 1 FROM pokemon WHERE owner_id = p_uid AND team_slot = s)));
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_team(p_uid TEXT, p_ids INT[]) RETURNS VOID AS $$
  DECLARE n INT;
  BEGIN
    PERFORM 1 FROM pokemon WHERE owner_id = p_uid AND (id = ANY(p_ids) OR team_slot IS NOT NULL) ORDER BY id FOR UPDATE;
    SELECT count(*) INTO n FROM pokemon p WHERE p.owner_id = p_uid AND p.id = ANY(p_ids)
      AND NOT EXISTS (SELECT 1 FROM listings l WHERE l.pokemon_id = p.id AND l.status = 'open');
    IF n <> cardinality(p_ids) OR n > 3 THEN RAISE EXCEPTION 'APP:Time inválido: escolha até 3 pokémon seus que não estejam à venda.'; END IF;
    UPDATE pokemon SET team_slot = NULL WHERE owner_id = p_uid AND team_slot IS NOT NULL;
    UPDATE pokemon SET team_slot = array_position(p_ids, id) WHERE owner_id = p_uid AND id = ANY(p_ids);
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_list(p_uid TEXT, p_mon INT, p_price INT, p_wants TEXT) RETURNS INT AS $$
  DECLARE v INT; n INT;
  BEGIN
    PERFORM 1 FROM pokemon WHERE id = p_mon AND owner_id = p_uid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'APP:Esse pokémon não é seu.'; END IF;
    IF EXISTS (SELECT 1 FROM listings WHERE pokemon_id = p_mon AND status = 'open') THEN
      RAISE EXCEPTION 'APP:Esse pokémon já está no mercado.';
    END IF;
    SELECT count(*) INTO n FROM listings WHERE seller_id = p_uid AND status = 'open';
    IF n >= 20 THEN RAISE EXCEPTION 'APP:Você já tem 20 anúncios abertos.'; END IF;
    UPDATE pokemon SET team_slot = NULL WHERE id = p_mon;
    UPDATE trade_offers SET status = 'cancelled' WHERE pokemon_id = p_mon AND status = 'pending';
    INSERT INTO listings (pokemon_id, seller_id, price, wants) VALUES (p_mon, p_uid, p_price, p_wants) RETURNING id INTO v;
    RETURN v;
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_unlist(p_uid TEXT, p_listing INT, p_force BOOLEAN) RETURNS VOID AS $$
  BEGIN
    UPDATE listings SET status = 'cancelled', closed_at = now()
      WHERE id = p_listing AND status = 'open' AND (p_force OR seller_id = p_uid);
    IF NOT FOUND THEN RAISE EXCEPTION 'APP:Esse anúncio não está mais aberto.'; END IF;
    UPDATE trade_offers SET status = 'rejected' WHERE listing_id = p_listing AND status = 'pending';
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_buy(p_uid TEXT, p_listing INT, p_price INT, p_fee INT, p_name TEXT) RETURNS VOID AS $$
  DECLARE l listings%ROWTYPE;
  BEGIN
    SELECT * INTO l FROM listings WHERE id = p_listing FOR UPDATE;
    IF NOT FOUND OR l.status <> 'open' THEN RAISE EXCEPTION 'APP:Esse anúncio não está mais aberto.'; END IF;
    IF l.seller_id = p_uid THEN RAISE EXCEPTION 'APP:Esse anúncio é seu.'; END IF;
    IF l.price IS NULL OR l.price <> p_price THEN RAISE EXCEPTION 'APP:O preço mudou. Atualize a página.'; END IF;
    PERFORM 1 FROM players WHERE twitch_id IN (p_uid, l.seller_id) ORDER BY twitch_id FOR UPDATE;
    PERFORM pf_points(p_uid, -l.price, 'Mercado: comprou ' || p_name);
    PERFORM pf_points(l.seller_id, l.price - (l.price::bigint * p_fee / 100)::int, 'Mercado: vendeu ' || p_name);
    UPDATE pokemon SET owner_id = p_uid, team_slot = NULL, starter = false WHERE id = l.pokemon_id;
    UPDATE listings SET status = 'sold', buyer_id = p_uid, closed_at = now() WHERE id = l.id;
    UPDATE trade_offers SET status = 'rejected' WHERE listing_id = l.id AND status = 'pending';
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_offer(p_uid TEXT, p_listing INT, p_mon INT) RETURNS VOID AS $$
  DECLARE l listings%ROWTYPE;
  BEGIN
    SELECT * INTO l FROM listings WHERE id = p_listing FOR UPDATE;
    IF NOT FOUND OR l.status <> 'open' THEN RAISE EXCEPTION 'APP:Esse anúncio não está mais aberto.'; END IF;
    IF l.seller_id = p_uid THEN RAISE EXCEPTION 'APP:Esse anúncio é seu.'; END IF;
    PERFORM 1 FROM pokemon WHERE id = p_mon AND owner_id = p_uid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'APP:Esse pokémon não é seu.'; END IF;
    IF EXISTS (SELECT 1 FROM listings WHERE pokemon_id = p_mon AND status = 'open') THEN
      RAISE EXCEPTION 'APP:Tire esse pokémon do mercado antes de oferecer.';
    END IF;
    INSERT INTO trade_offers (listing_id, user_id, pokemon_id) VALUES (p_listing, p_uid, p_mon) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RAISE EXCEPTION 'APP:Você já ofereceu esse pokémon.'; END IF;
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_answer_offer(p_uid TEXT, p_offer INT, p_accept BOOLEAN) RETURNS VOID AS $$
  DECLARE o trade_offers%ROWTYPE; l listings%ROWTYPE;
  BEGIN
    SELECT * INTO o FROM trade_offers WHERE id = p_offer;
    IF NOT FOUND THEN RAISE EXCEPTION 'APP:Essa proposta não existe mais.'; END IF;
    SELECT * INTO l FROM listings WHERE id = o.listing_id FOR UPDATE;
    SELECT * INTO o FROM trade_offers WHERE id = p_offer FOR UPDATE;
    IF l.seller_id <> p_uid AND NOT (o.user_id = p_uid AND NOT p_accept) THEN RAISE EXCEPTION 'APP:Essa proposta não é sua.'; END IF;
    IF l.status <> 'open' OR o.status <> 'pending' THEN RAISE EXCEPTION 'APP:Essa proposta não vale mais.'; END IF;
    IF NOT p_accept THEN
      UPDATE trade_offers SET status = 'rejected' WHERE id = o.id;
      RETURN;
    END IF;
    PERFORM 1 FROM pokemon WHERE id IN (l.pokemon_id, o.pokemon_id) ORDER BY id FOR UPDATE;
    IF NOT EXISTS (SELECT 1 FROM pokemon WHERE id = o.pokemon_id AND owner_id = o.user_id)
       OR EXISTS (SELECT 1 FROM listings WHERE pokemon_id = o.pokemon_id AND status = 'open') THEN
      RAISE EXCEPTION 'APP:Quem ofereceu não tem mais esse pokémon disponível.';
    END IF;
    UPDATE pokemon SET owner_id = o.user_id, team_slot = NULL, starter = false WHERE id = l.pokemon_id;
    UPDATE pokemon SET owner_id = l.seller_id, team_slot = NULL, starter = false WHERE id = o.pokemon_id;
    UPDATE listings SET status = 'traded', buyer_id = o.user_id, closed_at = now() WHERE id = l.id;
    UPDATE trade_offers SET status = 'accepted' WHERE id = o.id;
    UPDATE trade_offers SET status = 'rejected'
      WHERE status = 'pending' AND (listing_id = l.id OR pokemon_id IN (l.pokemon_id, o.pokemon_id));
  END $$ LANGUAGE plpgsql`,

  // devolve quanto o rating do atacante mudou
  `CREATE OR REPLACE FUNCTION pf_battle(p_att TEXT, p_def TEXT, p_won BOOLEAN, p_log JSONB, p_xp JSONB, p_limit INT, p_reward INT)
  RETURNS INT AS $$
  DECLARE ra INT; rd INT; d INT; today TIMESTAMPTZ; n INT;
  BEGIN
    PERFORM 1 FROM players WHERE twitch_id IN (p_att, p_def) ORDER BY twitch_id FOR UPDATE;
    SELECT rating INTO ra FROM players WHERE twitch_id = p_att;
    SELECT rating INTO rd FROM players WHERE twitch_id = p_def;
    today := date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';
    SELECT count(*) INTO n FROM battles WHERE attacker_id = p_att AND created_at >= today;
    IF n >= p_limit THEN RAISE EXCEPTION 'APP:Você já usou todas as batalhas de hoje. Amanhã tem mais!'; END IF;
    SELECT count(*) INTO n FROM battles WHERE attacker_id = p_att AND defender_id = p_def AND created_at >= today;
    IF n >= 3 THEN RAISE EXCEPTION 'APP:Você já desafiou esse treinador 3 vezes hoje.'; END IF;
    d := round(24 * ((CASE WHEN p_won THEN 1 ELSE 0 END) - 1 / (1 + power(10, (rd - ra) / 400.0))));
    UPDATE players SET rating = greatest(0, rating + d), wins = wins + p_won::int, losses = losses + (NOT p_won)::int WHERE twitch_id = p_att;
    UPDATE players SET rating = greatest(0, rating - d / 2) WHERE twitch_id = p_def;
    UPDATE pokemon p SET level = x.level, xp = x.xp
      FROM jsonb_to_recordset(p_xp) AS x(id INT, level INT, xp INT) WHERE p.id = x.id AND p.owner_id = p_att;
    IF p_won THEN PERFORM pf_points(p_att, p_reward, 'Vitória na arena'); END IF;
    INSERT INTO battles (attacker_id, defender_id, won, delta, log) VALUES (p_att, p_def, p_won, d, p_log);
    RETURN d;
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_bridge(p_id TEXT, p_uid TEXT, p_login TEXT, p_name TEXT, p_points INT) RETURNS BOOLEAN AS $$
  BEGIN
    INSERT INTO players (twitch_id, login, display_name) VALUES (p_uid, p_login, p_name) ON CONFLICT DO NOTHING;
    INSERT INTO twitch_redemptions (id, user_id, points) VALUES (p_id, p_uid, p_points) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RETURN false; END IF;
    PERFORM pf_points(p_uid, p_points, 'Troca de Pontos do Canal');
    RETURN true;
  END $$ LANGUAGE plpgsql`,
];
