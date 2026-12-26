-- Guadagno al giorno in media nel tempo, usato solo per il totale dall'uscita. earned_days: quanti giorni pesa la media, fino a 90.
ALTER TABLE universe_stats ADD COLUMN earned_day double precision, ADD COLUMN earned_days double precision, ADD COLUMN earned_day_at timestamptz;
