-- VQE staging migration preflight. Read-only aggregate results only.
-- Run in a READ ONLY transaction. Missing prerequisites must be investigated.
-- This does not simulate the pending migrations or prove a restore.
WITH objects AS (
  SELECT name, to_regclass(name) IS NOT NULL AS present
  FROM unnest(ARRAY[
    'supabase_migrations.schema_migrations', 'public.ga_inventory_items',
    'public.tenant_reference_items', 'public.profiles', 'storage.buckets',
    'public.boarding_visit_spaces', 'public.ga_kitchen_ingredients',
    'public.ga_purchase_lines', 'public.ga_purchase_requests',
    'public.ga_fleet_trips', 'public.printable_card_designs'
  ]) AS name
), checks AS (
  SELECT
    (SELECT count(*) FROM supabase_migrations.schema_migrations) AS ledger_versions,
    (SELECT count(*) FROM public.ga_inventory_items i
      LEFT JOIN public.tenant_reference_items r
        ON r.tenant_id=i.tenant_id AND r.id=i.category_reference_id
      WHERE i.category_reference_id IS NOT NULL AND r.id IS NULL) AS orphan_inventory_category_refs,
    (SELECT count(*) FROM public.ga_inventory_items i
      JOIN public.tenant_reference_items r
        ON r.tenant_id=i.tenant_id AND r.id=i.category_reference_id
      WHERE r.domain <> 'ga_inventory_category') AS unexpected_inventory_category_domains,
    (SELECT count(DISTINCT tenant_id) FROM public.profiles
      WHERE status='active' AND lower(role::text) IN ('admin','super_admin')) AS tenants_with_active_admin,
    EXISTS(SELECT 1 FROM storage.buckets
      WHERE id='erp4-private-card-designs' AND public) AS card_bucket_public
)
SELECT jsonb_build_object(
  'objects', (SELECT jsonb_object_agg(name, present) FROM objects),
  'checks', (SELECT to_jsonb(checks) FROM checks)
) AS preflight;
