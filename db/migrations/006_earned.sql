-- Guadagno stimato dall'uscita del gioco. Lo calcola refreshRevenue insieme alla stima al giorno.
ALTER TABLE universe_stats ADD COLUMN earned_low double precision, ADD COLUMN earned_mid double precision, ADD COLUMN earned_high double precision,
  ADD COLUMN earned_pace double precision; -- visite al giorno usate per il conto, misurate fino a 14 giorni
CREATE INDEX stats_earned ON universe_stats (earned_mid DESC NULLS LAST, universe_id);
