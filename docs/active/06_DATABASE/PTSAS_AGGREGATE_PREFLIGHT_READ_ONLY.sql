-- PTSAS aggregate-only preflight. SELECT returns counts only.
-- Confirm project identity before running. Use a read-only transaction and a
-- short statement timeout in the SQL client. This is not a restore proof.
WITH marketplace_keys AS (
  SELECT tenant_id, client_request_id, created_by actor_id FROM public.marketplace_products WHERE source_system = 'supabase_runtime'
  UNION ALL SELECT tenant_id, client_request_id, created_by FROM public.marketplace_stock_movements
    WHERE order_id IS NULL AND reason <> 'Stok awal produk'
  UNION ALL SELECT tenant_id, client_request_id, created_by FROM public.marketplace_orders WHERE source_system = 'supabase_runtime'
  UNION ALL SELECT tenant_id, client_request_id, created_by FROM public.marketplace_order_events WHERE event_type = 'status_changed'
), donation_keys AS (
  SELECT tenant_id, client_request_id, actor_user_id actor_id FROM public.donation_audit_events
  WHERE (entity_type IN ('campaign', 'donor', 'waqf_asset') AND action IN ('created', 'updated'))
     OR (entity_type = 'donation' AND action IN ('created', 'voided'))
), all_keys AS (
  SELECT 'marketplace' area, * FROM marketplace_keys UNION ALL SELECT 'donation', * FROM donation_keys
), duplicates AS (
  SELECT area, tenant_id, client_request_id FROM all_keys WHERE client_request_id IS NOT NULL
  GROUP BY area, tenant_id, client_request_id HAVING count(*) > 1
), missing_actors AS (
  SELECT k.area FROM all_keys k LEFT JOIN public.profiles p ON p.tenant_id = k.tenant_id AND p.user_id = k.actor_id
  WHERE p.user_id IS NULL
), guardian_candidates AS (
  SELECT 1 FROM public.guardians g JOIN public.candidates c ON c.tenant_id = g.tenant_id AND c.id = g.source_candidate_id
  WHERE NULLIF(btrim(COALESCE(g.details ->> 'email', '')), '') IS NULL AND c.email IS NOT NULL
    AND length(btrim(c.email)) <= 254 AND lower(btrim(c.email)) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
), isbn_duplicates AS (
  SELECT tenant_id, regexp_replace(upper(btrim(isbn)), '[[:space:]-]+', '', 'g') canonical_isbn
  FROM public.library_books WHERE isbn IS NOT NULL AND btrim(isbn) <> '' AND status = 'active'
  GROUP BY tenant_id, regexp_replace(upper(btrim(isbn)), '[[:space:]-]+', '', 'g') HAVING count(*) > 1
)
SELECT jsonb_build_object(
  'marketplace_duplicate_keys', (SELECT count(*) FROM duplicates WHERE area = 'marketplace'),
  'donation_duplicate_keys', (SELECT count(*) FROM duplicates WHERE area = 'donation'),
  'marketplace_null_keys', (SELECT count(*) FROM marketplace_keys WHERE client_request_id IS NULL),
  'donation_null_keys', (SELECT count(*) FROM donation_keys WHERE client_request_id IS NULL),
  'marketplace_missing_actors', (SELECT count(*) FROM missing_actors WHERE area = 'marketplace'),
  'donation_missing_actors', (SELECT count(*) FROM missing_actors WHERE area = 'donation'),
  'guardian_email_backfill_candidates', (SELECT count(*) FROM guardian_candidates),
  'room_baseline_candidates', (SELECT count(*) FROM public.students WHERE room_id IS NOT NULL OR building_id IS NOT NULL),
  'duplicate_room_baselines', (SELECT count(*) FROM (
    SELECT tenant_id, student_id FROM public.student_room_assignment_history
    WHERE event_type = 'baseline_snapshot' GROUP BY tenant_id, student_id HAVING count(*) > 1
  ) d),
  'canonical_isbn_duplicate_groups', (SELECT count(*) FROM isbn_duplicates),
  'legacy_books_requiring_fingerprint', (SELECT count(*) FROM public.library_books WHERE source_system = 'legacy_import'),
  'unexpected_book_source', (SELECT count(*) FROM public.library_books WHERE source_system IS NULL OR source_system NOT IN ('manual', 'legacy_import'))
) AS aggregate_preflight;
