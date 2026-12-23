-- Tutto ciò che un gioco vende (game pass e prodotti), con le novità e i cambi di prezzo visti da Undertick.
CREATE TABLE items (
  universe_id bigint NOT NULL REFERENCES universes ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('pass','product')),
  item_id     bigint NOT NULL,
  name        text NOT NULL,
  price       bigint NOT NULL,
  created_at  timestamptz,
  gone_at     timestamptz,                    -- non più in vendita
  PRIMARY KEY (universe_id, kind, item_id)
);
CREATE TABLE item_changes (
  universe_id bigint NOT NULL REFERENCES universes ON DELETE CASCADE,
  at          timestamptz NOT NULL,
  kind        text NOT NULL,
  item_id     bigint NOT NULL,
  name        text NOT NULL,
  change      text NOT NULL CHECK (change IN ('new','price','gone')),
  old_price   bigint,
  new_price   bigint,
  PRIMARY KEY (universe_id, at, kind, item_id)
);
CREATE TABLE item_reads (
  universe_id bigint PRIMARY KEY REFERENCES universes ON DELETE CASCADE,
  first_at    timestamptz,
  at          timestamptz,
  viewed_at   timestamptz                     -- chi viene guardato si rilegge più spesso
);
-- Stima (USD al giorno) fissata dall'ordine di Top Earning. Sostituisce il moltiplicatore, che saltava a ogni nuova misura delle visite.
ALTER TABLE universe_stats ADD COLUMN earn_mid double precision, DROP COLUMN earn_factor;
