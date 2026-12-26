-- Letture fatte da altri prima che Undertick seguisse il gioco, ognuna con la sua fonte (data/past.ndjson.gz).
CREATE TABLE past_readings (
  universe_id bigint NOT NULL,
  ts          timestamptz NOT NULL,
  playing     integer,
  visits      bigint,                         -- totale dall'uscita, non del giorno
  source      text NOT NULL,
  url         text NOT NULL,
  PRIMARY KEY (universe_id, ts),
  CHECK (playing IS NOT NULL OR visits IS NOT NULL)
);
