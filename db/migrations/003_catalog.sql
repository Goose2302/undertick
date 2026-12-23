-- Prezzi reali dei game pass, posizioni nelle classifiche Roblox, totale dei giocatori seguiti.
ALTER TABLE universe_stats
  ADD COLUMN first_playing integer,
  ADD COLUMN visits_day    double precision,
  ADD COLUMN visits_basis  smallint;          -- 2 misurate su circa 24 ore, 1 finestra più corta, 0 dedotte dai giocatori
UPDATE universe_stats SET rev_low=NULL, rev_mid=NULL, rev_high=NULL, rev_conf=NULL;

CREATE TABLE stores (
  universe_id bigint PRIMARY KEY REFERENCES universes ON DELETE CASCADE,
  passes      jsonb NOT NULL,                 -- [[nome, prezzo in Robux], …] solo quelli in vendita
  median      integer,
  at          timestamptz NOT NULL
);
CREATE TABLE chart_ranks (
  sort_id     text NOT NULL,
  rank        integer NOT NULL,
  universe_id bigint NOT NULL REFERENCES universes ON DELETE CASCADE,
  PRIMARY KEY (sort_id, rank)
);
CREATE INDEX chart_ranks_game ON chart_ranks (universe_id);
CREATE TABLE chart_lists (
  sort_id text PRIMARY KEY, name text NOT NULL, pos integer NOT NULL, at timestamptz NOT NULL
);
CREATE TABLE market (ts timestamptz PRIMARY KEY, ccu bigint NOT NULL, games integer NOT NULL);
CREATE TABLE search_words (word text PRIMARY KEY, seen integer NOT NULL DEFAULT 1, next_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX search_due ON search_words (next_at, seen DESC);
-- Variazione dal confronto più vicino a 24 ore fa, usata finché le 24 ore piene non ci sono.
ALTER TABLE universe_stats ADD COLUMN d_base real, ADD COLUMN base_at timestamptz;
-- Correzione che rispetta l'ordine vero della classifica Top Earning di Roblox. NULL per i giochi fuori classifica.
ALTER TABLE universe_stats ADD COLUMN earn_factor double precision, ADD COLUMN rev_factor double precision;
CREATE INDEX universes_icon ON universes (icon_at NULLS FIRST);
