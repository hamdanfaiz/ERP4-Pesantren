-- Run only on an isolated, restored PTSAS copy after the prerequisites are
-- rehearsed. The Tahfidz checks require 20270320's catalog and column, before
-- 20270403's projection. This is a read-only aggregate query and can scan
-- large tables. It returns counts only. It does not prove a restore succeeded.
WITH marketplace_keys AS (
  SELECT tenant_id, client_request_id, created_by AS actor_id
  FROM public.marketplace_products WHERE source_system = 'supabase_runtime'
  UNION ALL
  SELECT tenant_id, client_request_id, created_by
  FROM public.marketplace_stock_movements
  WHERE order_id IS NULL AND reason <> 'Stok awal produk'
  UNION ALL
  SELECT tenant_id, client_request_id, created_by
  FROM public.marketplace_orders WHERE source_system = 'supabase_runtime'
  UNION ALL
  SELECT tenant_id, client_request_id, created_by
  FROM public.marketplace_order_events WHERE event_type = 'status_changed'
),
donation_keys AS (
  SELECT tenant_id, client_request_id, actor_user_id AS actor_id
  FROM public.donation_audit_events
  WHERE (entity_type IN ('campaign', 'donor', 'waqf_asset') AND action IN ('created', 'updated'))
     OR (entity_type = 'donation' AND action IN ('created', 'voided'))
),
all_keys AS (
  SELECT 'marketplace'::text AS area, * FROM marketplace_keys
  UNION ALL
  SELECT 'donation'::text AS area, * FROM donation_keys
),
duplicate_keys AS (
  SELECT area, tenant_id, client_request_id FROM all_keys
  WHERE client_request_id IS NOT NULL
  GROUP BY area, tenant_id, client_request_id HAVING count(*) > 1
),
missing_actors AS (
  SELECT k.area FROM all_keys k
  LEFT JOIN public.profiles p ON p.tenant_id = k.tenant_id AND p.user_id = k.actor_id
  WHERE p.user_id IS NULL
),
ziyadah AS (
  SELECT r.ayah_start, r.ayah_end, q.ayah_count,
    s.id IS NOT NULL AS student_exists, h.id IS NOT NULL AS halaqah_exists
  FROM public.tahfidz_records r
  LEFT JOIN public.quran_surahs q ON q.surah_number = r.surah_number
  LEFT JOIN public.students s ON s.tenant_id = r.tenant_id AND s.id = r.student_id
  LEFT JOIN public.tahfidz_halaqahs h ON h.tenant_id = r.tenant_id AND h.id = r.halaqah_id
  WHERE r.activity_type = 'Ziyadah'
),
guardian_backfill AS (
  SELECT 1 FROM public.guardians g
  JOIN public.candidates c ON c.tenant_id = g.tenant_id AND c.id = g.source_candidate_id
  WHERE NULLIF(btrim(COALESCE(g.details ->> 'email', '')), '') IS NULL
    AND c.email IS NOT NULL AND length(btrim(c.email)) <= 254
    AND lower(btrim(c.email)) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
)
SELECT 'marketplace_duplicate_request_keys' AS check_name, count(*)::numeric AS affected
FROM duplicate_keys WHERE area = 'marketplace'
UNION ALL
SELECT 'donation_duplicate_request_keys', count(*)::numeric FROM duplicate_keys WHERE area = 'donation'
UNION ALL
SELECT 'marketplace_null_request_ids', count(*)::numeric FROM marketplace_keys WHERE client_request_id IS NULL
UNION ALL
SELECT 'donation_null_request_ids', count(*)::numeric FROM donation_keys WHERE client_request_id IS NULL
UNION ALL
SELECT 'marketplace_missing_actor_profiles', count(*)::numeric FROM missing_actors WHERE area = 'marketplace'
UNION ALL
SELECT 'donation_missing_actor_profiles', count(*)::numeric FROM missing_actors WHERE area = 'donation'
UNION ALL
SELECT 'tahfidz_invalid_ziyadah_ranges', count(*)::numeric FROM ziyadah
WHERE ayah_count IS NULL OR ayah_start IS NULL OR ayah_end IS NULL
   OR ayah_start < 1 OR ayah_end < ayah_start OR ayah_end > ayah_count
UNION ALL
SELECT 'tahfidz_missing_tenant_references', count(*)::numeric FROM ziyadah
WHERE NOT student_exists OR NOT halaqah_exists
UNION ALL
SELECT 'tahfidz_projection_rows_upper_bound', COALESCE(sum(ayah_end - ayah_start + 1), 0)::numeric
FROM ziyadah WHERE ayah_count IS NOT NULL AND ayah_start >= 1
  AND ayah_end >= ayah_start AND ayah_end <= ayah_count
UNION ALL
SELECT 'guardian_email_backfill_candidates', count(*)::numeric FROM guardian_backfill
ORDER BY check_name;
