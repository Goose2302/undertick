-- Applicata solo se l'estensione timescaledb è disponibile sul server.
-- Stesse tabelle, stesse query: cambia solo lo storage fisico.
CREATE EXTENSION IF NOT EXISTS timescaledb;

DROP INDEX IF EXISTS samples_ts;
DROP INDEX IF EXISTS ccu_1h_bucket;
DROP INDEX IF EXISTS ccu_1d_bucket_idx;

SELECT create_hypertable('samples', 'ts', chunk_time_interval => interval '1 day', migrate_data => true);
SELECT create_hypertable('ccu_1h', 'bucket', chunk_time_interval => interval '7 days', migrate_data => true);
SELECT create_hypertable('ccu_1d', 'bucket', chunk_time_interval => interval '90 days', migrate_data => true);

ALTER TABLE samples SET (timescaledb.compress, timescaledb.compress_segmentby = 'universe_id', timescaledb.compress_orderby = 'ts DESC');
ALTER TABLE ccu_1h  SET (timescaledb.compress, timescaledb.compress_segmentby = 'universe_id', timescaledb.compress_orderby = 'bucket DESC');
ALTER TABLE ccu_1d  SET (timescaledb.compress, timescaledb.compress_segmentby = 'universe_id', timescaledb.compress_orderby = 'bucket DESC');

SELECT add_compression_policy('samples', interval '2 days');
SELECT add_compression_policy('ccu_1h', interval '14 days');
SELECT add_compression_policy('ccu_1d', interval '180 days');

-- Grezzi 14 giorni, orari 120 giorni, giornalieri per sempre (servono a 6m, 12m e ALL).
SELECT add_retention_policy('samples', interval '14 days');
SELECT add_retention_policy('ccu_1h', interval '120 days');
