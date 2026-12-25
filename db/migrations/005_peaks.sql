-- Picco massimo: quello letto da Undertick con la sua ora, e quello più vecchio pubblicato da altri con la fonte (data/peaks.json).
ALTER TABLE universe_stats ADD COLUMN peak_at timestamptz;
UPDATE universe_stats s SET peak_at = COALESCE(
  (SELECT min(x.ts) FROM samples x WHERE x.universe_id=s.universe_id AND x.playing=s.peak_all),
  (SELECT min(d.bucket) FROM ccu_1d d WHERE d.universe_id=s.universe_id AND d.h=s.peak_all)) WHERE s.peak_all > 0;
CREATE TABLE known_peaks (
  universe_id bigint PRIMARY KEY REFERENCES universes ON DELETE CASCADE,
  players     integer NOT NULL,
  at_least    boolean NOT NULL,               -- la fonte dà una cifra minima, non quella esatta
  since       date NOT NULL,                  -- giorno del picco, oppure inizio del periodo in cui è stato visto
  until       date NOT NULL,
  source      text NOT NULL,
  url         text NOT NULL
);
