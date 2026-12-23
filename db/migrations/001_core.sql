-- Schema di base. Gira identico su PGlite, PostgreSQL e TimescaleDB.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Anagrafica: una riga per universo, inclusi quelli a 0 CCU.
CREATE TABLE universes (
  universe_id    bigint PRIMARY KEY,
  root_place_id  bigint,
  name           text NOT NULL DEFAULT '',
  creator_id     bigint,
  creator_type   text,
  creator_name   text,
  genre          text,
  genre_l2       text,
  price          integer,               -- accesso a pagamento in Robux, NULL se gratuito
  max_players    integer,
  created_at     timestamptz,
  updated_at     timestamptz,
  favorites      bigint,
  up_votes       bigint,
  down_votes     bigint,
  icon_url       text,
  icon_at        timestamptz,
  discovered_via text NOT NULL,         -- seed | explore | creator | search | manual
  first_seen_at  timestamptz NOT NULL DEFAULT now(),
  gone_at        timestamptz            -- valorizzato quando l'API non restituisce più il gioco
);
CREATE INDEX universes_name_trgm ON universes USING gin (name gin_trgm_ops);
CREATE INDEX universes_creator ON universes (creator_type, creator_id);

-- Stato corrente denormalizzato: è la tabella che l'Explorer ordina e filtra.
-- next_poll_at fa anche da coda di lavoro (claim con FOR UPDATE SKIP LOCKED).
CREATE TABLE universe_stats (
  universe_id     bigint PRIMARY KEY REFERENCES universes ON DELETE CASCADE,
  playing         integer,
  visits          bigint,
  last_sync_at    timestamptz,
  first_sample_at timestamptz,
  last_active_at  timestamptz,          -- ultimo campione con almeno 1 giocatore
  sample_count    integer NOT NULL DEFAULT 0,
  zero_streak     integer NOT NULL DEFAULT 0,
  pinned          boolean NOT NULL DEFAULT false,
  next_poll_at    timestamptz NOT NULL DEFAULT now(),
  like_ratio      real,
  avg24           double precision,     -- media delle medie orarie nelle ultime 24 ore
  cov24           integer NOT NULL DEFAULT 0, -- ore distinte osservate nelle ultime 24
  peak_all        integer,
  visits24        bigint,
  d_24h real, d_7d real, d_30d real, d_6m real, d_12m real, d_all real,
  rev_low         double precision,
  rev_mid         double precision,
  rev_high        double precision,
  rev_conf        smallint              -- 0 molto bassa, 1 bassa, 2 media
);
CREATE INDEX stats_due      ON universe_stats (next_poll_at);
CREATE INDEX stats_playing  ON universe_stats (playing DESC NULLS LAST, universe_id);
CREATE INDEX stats_visits   ON universe_stats (visits DESC NULLS LAST, universe_id);
CREATE INDEX stats_rev      ON universe_stats (rev_mid DESC NULLS LAST, universe_id);
CREATE INDEX stats_d24      ON universe_stats (d_24h DESC NULLS LAST, universe_id);
-- La fascia 0 CCU è la più numerosa: indice parziale dedicato.
CREATE INDEX stats_zero     ON universe_stats (last_active_at, universe_id) WHERE playing = 0;

-- Campioni grezzi: vita breve, vedi retention.
CREATE TABLE samples (
  universe_id bigint NOT NULL,
  ts          timestamptz NOT NULL,
  playing     integer NOT NULL,
  visits      bigint,
  PRIMARY KEY (universe_id, ts)
);
CREATE INDEX samples_ts ON samples USING brin (ts);

-- Rollup OHLC aggiornati dal worker nella stessa transazione del campione.
CREATE TABLE ccu_1h (
  universe_id bigint NOT NULL,
  bucket      timestamptz NOT NULL,
  o integer NOT NULL, h integer NOT NULL, l integer NOT NULL, c integer NOT NULL,
  sum double precision NOT NULL, n integer NOT NULL,
  visits_first bigint, visits_last bigint,
  PRIMARY KEY (universe_id, bucket)
);
CREATE INDEX ccu_1h_bucket ON ccu_1h USING brin (bucket);

CREATE TABLE ccu_1d (LIKE ccu_1h INCLUDING ALL);

-- Update del gioco, breakout, ingresso nel catalogo: alimentano i marker sul grafico.
CREATE TABLE events (
  id          bigserial PRIMARY KEY,
  universe_id bigint NOT NULL REFERENCES universes ON DELETE CASCADE,
  ts          timestamptz NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('update','breakout','rename')),
  payload     jsonb NOT NULL DEFAULT '{}'
);
CREATE UNIQUE INDEX events_once ON events (universe_id, kind, ts);
CREATE INDEX events_recent ON events (kind, ts DESC);

-- Creator da espandere: è così che si trovano i giochi a 0 CCU, assenti dalle classifiche.
CREATE TABLE discovery_queue (
  kind       text NOT NULL CHECK (kind IN ('User','Group')),
  key        bigint NOT NULL,
  next_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, key)
);
CREATE INDEX discovery_due ON discovery_queue (next_at);

CREATE TABLE worker_state (
  key text PRIMARY KEY, value jsonb NOT NULL, at timestamptz NOT NULL DEFAULT now()
);

-- Collegamenti Open Cloud. La chiave è cifrata con AES-256-GCM, l'id di sessione è salvato come hash.
CREATE TABLE links (
  session_hash   text PRIMARY KEY,
  key_cipher     text NOT NULL,
  key_name       text,
  roblox_user_id bigint NOT NULL,
  has_analytics  boolean NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL
);
CREATE TABLE link_universes (
  session_hash text NOT NULL REFERENCES links ON DELETE CASCADE,
  universe_id  bigint NOT NULL REFERENCES universes ON DELETE CASCADE,
  PRIMARY KEY (session_hash, universe_id)
);
