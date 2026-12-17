-- Catalog statistics only. No application rows are selected.
-- Estimates depend on PostgreSQL statistics and may be stale.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';

WITH sizes AS MATERIALIZED (
  SELECT schemaname, relname, pg_total_relation_size(relid) AS total_bytes,
    pg_relation_size(relid) AS heap_bytes, n_live_tup AS estimated_rows
  FROM pg_stat_user_tables
  WHERE schemaname IN ('public', 'private')
), largest AS (
  SELECT * FROM sizes ORDER BY total_bytes DESC LIMIT 12
)
SELECT jsonb_build_object(
  'database_bytes', pg_database_size(current_database()),
  'application_table_count', (SELECT count(*) FROM sizes),
  'application_total_bytes', (SELECT coalesce(sum(total_bytes), 0) FROM sizes),
  'largest_tables', (SELECT jsonb_agg(jsonb_build_object(
    'schema', schemaname, 'table', relname, 'total_bytes', total_bytes,
    'heap_bytes', heap_bytes, 'estimated_rows', estimated_rows
  ) ORDER BY total_bytes DESC) FROM largest)
) AS capacity_metadata;
ROLLBACK;
