-- Metadata dan statistik agregat saja. Tidak membaca baris data aplikasi.
-- Jalankan pada target terkonfirmasi dengan transaksi baca-saja dan batas waktu.
WITH sizes AS (
  SELECT n.nspname AS schema_name, sum(pg_total_relation_size(c.oid))::bigint AS bytes
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('public', 'private', 'auth', 'storage') AND c.relkind IN ('r', 'm')
  GROUP BY n.nspname
), connections AS (
  SELECT backend_type, state, count(*) AS connections
  FROM pg_catalog.pg_stat_activity WHERE datname = current_database()
  GROUP BY backend_type, state
), settings AS (
  SELECT name, setting, unit FROM pg_catalog.pg_settings
  WHERE name IN ('max_connections', 'shared_buffers', 'work_mem', 'maintenance_work_mem', 'effective_cache_size')
)
SELECT jsonb_build_object(
  'database_bytes', pg_database_size(current_database()),
  'schema_relation_bytes', (SELECT jsonb_object_agg(schema_name, bytes) FROM sizes),
  'connections', (SELECT jsonb_agg(to_jsonb(c) ORDER BY backend_type, state) FROM connections c),
  'settings', (SELECT jsonb_agg(to_jsonb(s) ORDER BY name) FROM settings s)
) AS capacity_snapshot;
