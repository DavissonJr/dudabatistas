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
  // quem capturou: o card só diz "Capturei" para essa pessoa, não para quem comprou ou trocou
  `ALTER TABLE pokemon ADD COLUMN IF NOT EXISTS caught_by TEXT`,
  `UPDATE pokemon p SET caught_by = p.owner_id WHERE p.caught_by IS NULL AND NOT p.starter AND EXISTS (
    SELECT 1 FROM catches c JOIN spawns s ON s.id = c.spawn_id
    WHERE c.user_id = p.owner_id AND c.success AND s.species_id = p.species_id AND s.shiny = p.shiny)`,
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
  // falso até quem desafiou assistir: a batalha sem turnos é calculada quando o outro aceita
  `ALTER TABLE battles ADD COLUMN IF NOT EXISTS seen BOOLEAN NOT NULL DEFAULT true`,
  // a batalha só acontece quando o desafiado aceita; sem resposta, o desafio vence em 60 segundos
  `CREATE TABLE IF NOT EXISTS challenges (
    id          SERIAL PRIMARY KEY,
    from_id     TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    to_id       TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    status      TEXT NOT NULL DEFAULT 'pending',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS challenges_one_idx ON challenges(from_id, to_id) WHERE status = 'pending'`,
  `CREATE INDEX IF NOT EXISTS challenges_to_idx ON challenges(to_id) WHERE status = 'pending'`,
  // a dona do canal: pontos infinitos e fora de todos os rankings (marcada em db.ts e player.ts)
  `ALTER TABLE players ADD COLUMN IF NOT EXISTS streamer BOOLEAN NOT NULL DEFAULT false`,
  // quem está com o site aberto agora: só dá para desafiar quem pode responder
  `ALTER TABLE players ADD COLUMN IF NOT EXISTS arena_seen_at TIMESTAMPTZ`,
  `CREATE INDEX IF NOT EXISTS players_arena_seen_idx ON players(arena_seen_at)`,
  // duelo por turnos. b_id nulo = treino contra o robô. version muda a cada turno resolvido,
  // e as escolhas ficam em pick_a e pick_b até o turno ser resolvido (state nunca mostra a escolha em aberto)
  `CREATE TABLE IF NOT EXISTS duels (
    id          SERIAL PRIMARY KEY,
    a_id        TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    b_id        TEXT REFERENCES players(twitch_id) ON DELETE CASCADE,
    status      TEXT NOT NULL DEFAULT 'active',
    state       JSONB NOT NULL,
    version     INT NOT NULL DEFAULT 1,
    pick_a      TEXT,
    pick_b      TEXT,
    deadline    TIMESTAMPTZ NOT NULL,
    delta       INT NOT NULL DEFAULT 0,
    friendly    BOOLEAN NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS duels_a_idx ON duels(a_id) WHERE status = 'active'`,
  `CREATE INDEX IF NOT EXISTS duels_b_idx ON duels(b_id) WHERE status = 'active'`,
  // experiência que cada pokémon ganhou, para a tela do resultado
  `ALTER TABLE duels ADD COLUMN IF NOT EXISTS xp JSONB NOT NULL DEFAULT '[]'`,
  `ALTER TABLE battles ADD COLUMN IF NOT EXISTS xp JSONB NOT NULL DEFAULT '[]'`,
  // turn = duelo por turnos (vale ranking); auto = desafio sem turnos; quick = batalha rápida, em que o defensor nem fica sabendo
  `ALTER TABLE battles ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'turn'`,
  `ALTER TABLE challenges ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'turn'`,
  // resgates de Pontos do Canal (Twitch) já convertidos: impede creditar duas vezes
  `CREATE TABLE IF NOT EXISTS twitch_redemptions (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL,
    points      INT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  // um registro por dia de live: duas transmissões no mesmo dia, ou uma que caiu e voltou, são o mesmo dia
  `CREATE TABLE IF NOT EXISTS lives (
    id            SERIAL PRIMARY KEY,
    day           DATE NOT NULL UNIQUE,
    stream_id     TEXT NOT NULL,
    minutes       INT NOT NULL DEFAULT 0,
    last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS attendance (
    live_id   INT NOT NULL REFERENCES lives(id) ON DELETE CASCADE,
    user_id   TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    minutes   INT NOT NULL DEFAULT 0,
    counted   BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (live_id, user_id)
  )`,
  `ALTER TABLE players ADD COLUMN IF NOT EXISTS streak INT NOT NULL DEFAULT 0`,
  `ALTER TABLE players ADD COLUMN IF NOT EXISTS best_streak INT NOT NULL DEFAULT 0`,
  `ALTER TABLE players ADD COLUMN IF NOT EXISTS streak_live INT`,
  // clipe da semana (a semana vai de segunda a domingo, no horário de Brasília)
  `CREATE TABLE IF NOT EXISTS clips (
    id          SERIAL PRIMARY KEY,
    slug        TEXT NOT NULL UNIQUE,
    week        DATE NOT NULL,
    user_id     TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    thumbnail   TEXT NOT NULL,
    seconds     INT NOT NULL,
    removed     BOOLEAN NOT NULL DEFAULT false,
    tiktok_url  TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS clips_week_idx ON clips(week)`,
  `CREATE TABLE IF NOT EXISTS clip_votes (
    week     DATE NOT NULL,
    user_id  TEXT NOT NULL REFERENCES players(twitch_id) ON DELETE CASCADE,
    clip_id  INT NOT NULL REFERENCES clips(id) ON DELETE CASCADE,
    PRIMARY KEY (week, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS clip_votes_clip_idx ON clip_votes(clip_id)`,
  `CREATE TABLE IF NOT EXISTS clip_weeks (
    week       DATE PRIMARY KEY,
    clip_id    INT REFERENCES clips(id) ON DELETE SET NULL,
    votes      INT NOT NULL DEFAULT 0,
    announced  BOOLEAN NOT NULL DEFAULT false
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
    -- a streamer compra tudo sem gastar, e o que ela receberia também não entra
    SELECT points INTO v FROM players WHERE twitch_id = p_uid AND streamer;
    IF FOUND THEN RETURN v; END IF;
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

  // a versão antiga não pagava pela captura
  `DROP FUNCTION IF EXISTS pf_catch(INT, TEXT, TEXT, INT, BOOLEAN)`,
  `CREATE OR REPLACE FUNCTION pf_catch(p_spawn INT, p_uid TEXT, p_ball TEXT, p_cost INT, p_success BOOLEAN, p_reward INT, p_name TEXT)
  RETURNS INT AS $$
  DECLARE s spawns%ROWTYPE; v INT;
  BEGIN
    SELECT * INTO s FROM spawns WHERE id = p_spawn FOR SHARE;
    IF NOT FOUND OR s.closed OR s.ends_at < now() THEN RAISE EXCEPTION 'APP:O pokémon já fugiu!'; END IF;
    INSERT INTO catches (spawn_id, user_id, ball, success) VALUES (p_spawn, p_uid, p_ball, p_success) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RAISE EXCEPTION 'APP:Você já tentou capturar esse pokémon.'; END IF;
    PERFORM pf_points(p_uid, -p_cost, 'Pokébola melhor');
    IF p_success THEN
      INSERT INTO pokemon (owner_id, caught_by, species_id, level, shiny)
        VALUES (p_uid, p_uid, s.species_id, s.level, s.shiny) RETURNING id INTO v;
      PERFORM pf_points(p_uid, p_reward, 'Captura: ' || p_name);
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

  // a versão antiga batalhava sem o outro aceitar
  `DROP FUNCTION IF EXISTS pf_battle(TEXT, TEXT, BOOLEAN, JSONB, JSONB, INT, INT)`,

  // duelos por turnos de hoje entre duas pessoas
  `CREATE OR REPLACE FUNCTION pf_battles_today(p_uid TEXT, p_with TEXT) RETURNS INT AS $$
    SELECT count(*)::int FROM battles
    WHERE ((attacker_id = p_uid AND defender_id = p_with) OR (attacker_id = p_with AND defender_id = p_uid)) AND kind = 'turn'
      AND created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'
  $$ LANGUAGE sql STABLE`,

  // duelo em andamento da pessoa. Sem ninguém na tela por 90 segundos, ele não conta mais
  `CREATE OR REPLACE FUNCTION pf_duel_of(p_uid TEXT) RETURNS INT AS $$
    SELECT max(id) FROM duels WHERE status = 'active' AND (a_id = p_uid OR b_id = p_uid) AND deadline > now() - interval '90 seconds'
  $$ LANGUAGE sql STABLE`,

  // a versão antiga tinha limite de batalhas por dia
  `DROP FUNCTION IF EXISTS pf_challenge(TEXT, TEXT, INT)`,
  `CREATE OR REPLACE FUNCTION pf_challenge(p_from TEXT, p_to TEXT, p_mode TEXT) RETURNS VOID AS $$
  DECLARE n INT;
  BEGIN
    IF p_from = p_to THEN RAISE EXCEPTION 'APP:Você não pode batalhar contra você.'; END IF;
    PERFORM 1 FROM players WHERE twitch_id IN (p_from, p_to) ORDER BY twitch_id FOR UPDATE;
    UPDATE challenges SET status = 'expired' WHERE status = 'pending' AND created_at <= now() - interval '60 seconds'
      AND (from_id IN (p_from, p_to) OR to_id IN (p_from, p_to));
    IF (SELECT count(*) FROM pokemon WHERE owner_id = p_from AND team_slot IS NOT NULL) < 3 THEN
      RAISE EXCEPTION 'APP:O duelo é 3 contra 3. Complete seu time na página Pokémon.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM players WHERE twitch_id = p_to AND NOT blocked AND arena_seen_at > now() - interval '45 seconds')
       OR (SELECT count(*) FROM pokemon WHERE owner_id = p_to AND team_slot IS NOT NULL) < 3 THEN
      RAISE EXCEPTION 'APP:Esse treinador não pode ser desafiado agora.';
    END IF;
    IF pf_duel_of(p_from) IS NOT NULL THEN RAISE EXCEPTION 'APP:Termine o duelo atual primeiro.'; END IF;
    IF pf_duel_of(p_to) IS NOT NULL THEN RAISE EXCEPTION 'APP:Esse treinador está em um duelo agora.'; END IF;
    IF EXISTS (SELECT 1 FROM challenges WHERE from_id = p_to AND to_id = p_from AND status = 'pending') THEN
      RAISE EXCEPTION 'APP:Esse treinador já desafiou você. É só aceitar.';
    END IF;
    IF EXISTS (SELECT 1 FROM challenges WHERE from_id = p_from AND status = 'pending') THEN
      RAISE EXCEPTION 'APP:Espere a resposta do seu outro desafio.';
    END IF;
    -- sem limite de duelos: aqui só contam os que não foram aceitos, para ninguém ficar insistindo
    SELECT count(*) INTO n FROM challenges WHERE from_id = p_from AND to_id = p_to AND status <> 'accepted'
      AND created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';
    IF n >= 6 THEN RAISE EXCEPTION 'APP:Esse treinador já deixou de aceitar 6 desafios seus hoje.'; END IF;
    INSERT INTO challenges (from_id, to_id, mode) VALUES (p_from, p_to, p_mode);
  END $$ LANGUAGE plpgsql`,

  // recusar (quem recebeu) ou cancelar (quem enviou)
  `CREATE OR REPLACE FUNCTION pf_challenge_close(p_uid TEXT, p_id INT) RETURNS VOID AS $$
  BEGIN
    UPDATE challenges SET status = CASE WHEN from_id = p_uid THEN 'cancelled' ELSE 'rejected' END
      WHERE id = p_id AND status = 'pending' AND p_uid IN (from_id, to_id);
    IF NOT FOUND THEN RAISE EXCEPTION 'APP:Esse desafio não vale mais.'; END IF;
  END $$ LANGUAGE plpgsql`,

  // a versão antiga calculava a batalha inteira na hora do aceite
  `DROP FUNCTION IF EXISTS pf_fight(TEXT, INT, BOOLEAN, JSONB, JSONB, INT, INT)`,

  // Começa um duelo por turnos: treino (p_b nulo) ou desafio aceito.
  `CREATE OR REPLACE FUNCTION pf_duel_start(p_a TEXT, p_b TEXT, p_state JSONB, p_ms INT, p_challenge INT) RETURNS INT AS $$
  DECLARE v INT;
  BEGIN
    PERFORM 1 FROM players WHERE twitch_id IN (p_a, p_b) ORDER BY twitch_id FOR UPDATE;
    UPDATE duels SET status = 'cancelled' WHERE status = 'active' AND deadline <= now() - interval '90 seconds'
      AND (a_id IN (p_a, p_b) OR b_id IN (p_a, p_b));
    DELETE FROM duels WHERE b_id IS NULL AND created_at < now() - interval '1 day';
    IF pf_duel_of(p_a) IS NOT NULL OR (p_b IS NOT NULL AND pf_duel_of(p_b) IS NOT NULL) THEN
      RAISE EXCEPTION 'APP:Um dos treinadores já está em um duelo.';
    END IF;
    IF p_b IS NOT NULL THEN
      IF EXISTS (SELECT 1 FROM players WHERE twitch_id IN (p_a, p_b) AND blocked) THEN RAISE EXCEPTION 'APP:Esse duelo não pode acontecer.'; END IF;
      UPDATE challenges SET status = 'accepted' WHERE id = p_challenge AND from_id = p_a AND to_id = p_b AND status = 'pending'
        AND mode = 'turn' AND created_at > now() - interval '60 seconds';
      IF NOT FOUND THEN RAISE EXCEPTION 'APP:Esse desafio não vale mais.'; END IF;
    END IF;
    INSERT INTO duels (a_id, b_id, state, deadline) VALUES (p_a, p_b, p_state, now() + make_interval(secs => p_ms / 1000.0)) RETURNING id INTO v;
    RETURN v;
  END $$ LANGUAGE plpgsql`,

  // Fecha um duelo entre duas pessoas e grava o resultado para as duas. p_winner: 0 = a, 1 = b, nulo = ninguém.
  // Devolve false se outro pedido já resolveu este turno.
  `CREATE OR REPLACE FUNCTION pf_duel_end(p_id INT, p_version INT, p_state JSONB, p_winner INT, p_xp JSONB) RETURNS BOOLEAN AS $$
  DECLARE u duels%ROWTYPE; ra INT; rb INT; d INT := 0; w BOOLEAN; s BOOLEAN;
  BEGIN
    SELECT * INTO u FROM duels WHERE id = p_id;
    IF NOT FOUND THEN RETURN false; END IF;
    PERFORM 1 FROM players WHERE twitch_id IN (u.a_id, u.b_id) ORDER BY twitch_id FOR UPDATE;
    SELECT * INTO u FROM duels WHERE id = p_id FOR UPDATE;
    IF u.status <> 'active' OR u.version <> p_version THEN RETURN false; END IF;
    IF u.b_id IS NULL OR p_winner IS NULL THEN
      UPDATE duels SET status = CASE WHEN p_winner IS NULL THEN 'cancelled' ELSE 'done' END, state = p_state, version = version + 1 WHERE id = p_id;
      RETURN true;
    END IF;
    w := p_winner = 0;
    -- do 4º duelo do dia em diante entre as mesmas pessoas é amistoso: ninguém sobe no ranking combinando com um amigo
    IF pf_battles_today(u.a_id, u.b_id) >= 3 THEN
      INSERT INTO battles (attacker_id, defender_id, won, delta, log) VALUES (u.a_id, u.b_id, w, 0, '{}');
      UPDATE duels SET status = 'done', state = p_state, version = version + 1, friendly = true WHERE id = p_id;
      RETURN true;
    END IF;
    -- contra a streamer vale experiência, mas não ranking, para nenhum dos dois
    s := EXISTS (SELECT 1 FROM players WHERE twitch_id IN (u.a_id, u.b_id) AND streamer);
    IF NOT s THEN
      SELECT rating INTO ra FROM players WHERE twitch_id = u.a_id;
      SELECT rating INTO rb FROM players WHERE twitch_id = u.b_id;
      d := round(24 * (w::int - 1 / (1 + power(10, (rb - ra) / 400.0))));
      UPDATE players SET rating = greatest(0, rating + d), wins = wins + w::int, losses = losses + (NOT w)::int WHERE twitch_id = u.a_id;
      UPDATE players SET rating = greatest(0, rating - d), wins = wins + (NOT w)::int, losses = losses + w::int WHERE twitch_id = u.b_id;
    END IF;
    UPDATE pokemon p SET level = x.level, xp = x.xp
      FROM jsonb_to_recordset(p_xp) AS x(id INT, level INT, xp INT) WHERE p.id = x.id AND p.owner_id IN (u.a_id, u.b_id);
    INSERT INTO battles (attacker_id, defender_id, won, delta, log) VALUES (u.a_id, u.b_id, w, d, '{}');
    UPDATE duels SET status = 'done', state = p_state, version = version + 1, delta = d, xp = p_xp, friendly = s WHERE id = p_id;
    RETURN true;
  END $$ LANGUAGE plpgsql`,

  // Grava uma batalha automática: rápida (p_challenge nulo) ou desafio sem turnos aceito. Não mexe no ranking.
  // p_xp traz o dono de cada pokémon. Sem limite por dia: é o lugar de farmar experiência.
  `CREATE OR REPLACE FUNCTION pf_auto(p_a TEXT, p_b TEXT, p_challenge INT, p_won BOOLEAN, p_log JSONB, p_xp JSONB) RETURNS INT AS $$
  DECLARE v INT;
  BEGIN
    PERFORM 1 FROM players WHERE twitch_id = p_a OR (p_challenge IS NOT NULL AND twitch_id = p_b) ORDER BY twitch_id FOR UPDATE;
    IF pf_duel_of(p_a) IS NOT NULL OR (p_challenge IS NOT NULL AND pf_duel_of(p_b) IS NOT NULL) THEN
      RAISE EXCEPTION 'APP:Um dos treinadores já está em um duelo.';
    END IF;
    IF EXISTS (SELECT 1 FROM players WHERE twitch_id IN (p_a, p_b) AND blocked) THEN RAISE EXCEPTION 'APP:Essa batalha não pode acontecer.'; END IF;
    IF p_challenge IS NOT NULL THEN
      UPDATE challenges SET status = 'accepted' WHERE id = p_challenge AND from_id = p_a AND to_id = p_b AND status = 'pending'
        AND mode = 'auto' AND created_at > now() - interval '60 seconds';
      IF NOT FOUND THEN RAISE EXCEPTION 'APP:Esse desafio não vale mais.'; END IF;
    ELSE
      -- só a última batalha rápida guarda os golpes, para o banco não crescer à toa
      UPDATE battles SET log = '{}' WHERE attacker_id = p_a AND kind = 'quick' AND log <> '{}';
    END IF;
    UPDATE pokemon p SET level = g.level, xp = g.xp
      FROM jsonb_to_recordset(p_xp) AS g(id INT, owner TEXT, level INT, xp INT) WHERE p.id = g.id AND p.owner_id = g.owner;
    INSERT INTO battles (attacker_id, defender_id, won, delta, log, xp, kind, seen)
      VALUES (p_a, p_b, p_won, 0, p_log, p_xp, CASE WHEN p_challenge IS NULL THEN 'quick' ELSE 'auto' END, p_challenge IS NULL) RETURNING id INTO v;
    RETURN v;
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_bridge(p_id TEXT, p_uid TEXT, p_login TEXT, p_name TEXT, p_points INT) RETURNS BOOLEAN AS $$
  BEGIN
    INSERT INTO players (twitch_id, login, display_name) VALUES (p_uid, p_login, p_name) ON CONFLICT DO NOTHING;
    INSERT INTO twitch_redemptions (id, user_id, points) VALUES (p_id, p_uid, p_points) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RETURN false; END IF;
    PERFORM pf_points(p_uid, p_points, 'Troca de Pontos do Canal');
    RETURN true;
  END $$ LANGUAGE plpgsql`,

  // Soma minutos no dia de live atual e devolve o id dele.
  `CREATE OR REPLACE FUNCTION pf_live(p_stream TEXT, p_started TIMESTAMPTZ, p_minutes INT) RETURNS INT AS $$
  DECLARE l lives%ROWTYPE; d DATE := (p_started AT TIME ZONE 'America/Sao_Paulo')::date; v INT;
  BEGIN
    SELECT * INTO l FROM lives ORDER BY id DESC LIMIT 1 FOR UPDATE;
    IF FOUND AND (l.stream_id = p_stream OR l.day >= d OR l.last_seen_at > now() - interval '2 hours') THEN
      UPDATE lives SET minutes = minutes + p_minutes, stream_id = p_stream, last_seen_at = now() WHERE id = l.id;
      RETURN l.id;
    END IF;
    INSERT INTO lives (day, stream_id, minutes) VALUES (d, p_stream, p_minutes) RETURNING id INTO v;
    RETURN v;
  END $$ LANGUAGE plpgsql`,

  // Conta a presença. Pode faltar 1 dia de live; faltou 2 seguidos, a sequência recomeça.
  // Dias com menos de 30 minutos de live não contam como falta.
  `CREATE OR REPLACE FUNCTION pf_attend(p_live INT, p_ids TEXT[], p_minutes INT, p_need INT, p_bonus INT, p_cap INT) RETURNS VOID AS $$
  DECLARE p players%ROWTYPE; missed INT; n INT;
  BEGIN
    INSERT INTO attendance (live_id, user_id, minutes) SELECT p_live, x, p_minutes FROM unnest(p_ids) x
      ON CONFLICT (live_id, user_id) DO UPDATE SET minutes = attendance.minutes + p_minutes;
    FOR p IN SELECT q.* FROM players q JOIN attendance a ON a.user_id = q.twitch_id
      WHERE a.live_id = p_live AND NOT a.counted AND a.minutes >= p_need AND a.user_id = ANY(p_ids)
      ORDER BY q.twitch_id FOR UPDATE OF q
    LOOP
      UPDATE attendance SET counted = true WHERE live_id = p_live AND user_id = p.twitch_id AND NOT counted;
      CONTINUE WHEN NOT FOUND;
      SELECT count(*) INTO missed FROM lives WHERE id > p.streak_live AND id < p_live AND minutes >= 30;
      n := CASE WHEN p.streak_live IS NOT NULL AND missed <= 1 THEN p.streak + 1 ELSE 1 END;
      UPDATE players SET streak = n, best_streak = greatest(best_streak, n), streak_live = p_live WHERE twitch_id = p.twitch_id;
      PERFORM pf_points(p.twitch_id, least(n, p_cap) * p_bonus,
        CASE WHEN n = 1 THEN 'Presença na live' ELSE 'Sequência de ' || n || ' dias de live' END);
    END LOOP;
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_week() RETURNS DATE AS $$
    SELECT date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo')::date
  $$ LANGUAGE sql STABLE`,

  // Um voto por semana: votar em outro clipe troca o voto, votar no mesmo tira.
  `CREATE OR REPLACE FUNCTION pf_clip_vote(p_uid TEXT, p_clip INT) RETURNS BOOLEAN AS $$
  DECLARE c clips%ROWTYPE;
  BEGIN
    SELECT * INTO c FROM clips WHERE id = p_clip FOR SHARE;
    IF NOT FOUND OR c.removed THEN RAISE EXCEPTION 'APP:Esse clipe não está mais na votação.'; END IF;
    IF c.week <> pf_week() THEN RAISE EXCEPTION 'APP:A votação dessa semana já fechou.'; END IF;
    IF c.user_id = p_uid THEN RAISE EXCEPTION 'APP:Você não pode votar no clipe que enviou.'; END IF;
    DELETE FROM clip_votes WHERE week = c.week AND user_id = p_uid AND clip_id = p_clip;
    IF FOUND THEN RETURN false; END IF;
    INSERT INTO clip_votes (week, user_id, clip_id) VALUES (c.week, p_uid, p_clip)
      ON CONFLICT (week, user_id) DO UPDATE SET clip_id = p_clip;
    RETURN true;
  END $$ LANGUAGE plpgsql`,

  `CREATE OR REPLACE FUNCTION pf_clip_send(p_uid TEXT, p_slug TEXT, p_title TEXT, p_thumb TEXT, p_seconds INT, p_max INT) RETURNS INT AS $$
  DECLARE n INT; v INT;
  BEGIN
    PERFORM 1 FROM players WHERE twitch_id = p_uid FOR UPDATE;
    SELECT count(*) INTO n FROM clips WHERE user_id = p_uid AND week = pf_week();
    IF n >= p_max THEN RAISE EXCEPTION 'APP:Você já enviou % clipes nesta semana.', p_max; END IF;
    INSERT INTO clips (slug, week, user_id, title, thumbnail, seconds) VALUES (p_slug, pf_week(), p_uid, p_title, p_thumb, p_seconds)
      ON CONFLICT (slug) DO NOTHING RETURNING id INTO v;
    IF v IS NULL THEN RAISE EXCEPTION 'APP:Esse clipe já foi enviado.'; END IF;
    RETURN v;
  END $$ LANGUAGE plpgsql`,

  // Fecha as semanas que acabaram e dá o prêmio. Empate: ganha quem enviou primeiro.
  `CREATE OR REPLACE FUNCTION pf_clip_close(p_prize INT) RETURNS VOID AS $$
  DECLARE w DATE; best RECORD;
  BEGIN
    FOR w IN SELECT DISTINCT c.week FROM clips c
      WHERE c.week < pf_week() AND NOT EXISTS (SELECT 1 FROM clip_weeks k WHERE k.week = c.week) ORDER BY 1
    LOOP
      INSERT INTO clip_weeks (week) VALUES (w) ON CONFLICT DO NOTHING;
      CONTINUE WHEN NOT FOUND;
      SELECT c.id, c.user_id, count(*)::int AS votes INTO best
        FROM clips c JOIN clip_votes v ON v.clip_id = c.id
        JOIN players o ON o.twitch_id = c.user_id JOIN players e ON e.twitch_id = v.user_id
        WHERE c.week = w AND NOT c.removed AND NOT o.blocked AND NOT e.blocked
        GROUP BY c.id ORDER BY votes DESC, c.id LIMIT 1;
      IF FOUND THEN
        UPDATE clip_weeks SET clip_id = best.id, votes = best.votes WHERE week = w;
        PERFORM pf_points(best.user_id, p_prize, 'Clipe da semana');
      END IF;
    END LOOP;
  END $$ LANGUAGE plpgsql`,
];
