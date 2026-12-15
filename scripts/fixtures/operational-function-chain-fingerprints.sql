-- Catalog metadata only. No application rows or function bodies are returned.
WITH targets(signature) AS (VALUES
  ('public.manage_ga_inventory_item(uuid,uuid,jsonb)'),
  ('public.manage_ga_inventory_item_with_legacy_code(uuid,uuid,jsonb)'),
  ('public.manage_marketplace_product(uuid,uuid,jsonb)'),
  ('public.manage_marketplace_product_pre_payload_guard(uuid,uuid,jsonb)'),
  ('public.manage_marketplace_product_with_legacy_sku(uuid,uuid,jsonb)'),
  ('public.manage_cooperative_supplier(uuid,uuid,jsonb)'),
  ('public.manage_cooperative_supplier_pre_payload_guard(uuid,uuid,jsonb)'),
  ('public.manage_waqf_asset(uuid,uuid,jsonb)'),
  ('public.manage_waqf_asset_pre_payload_guard(uuid,uuid,jsonb)'),
  ('public.manage_waqf_asset_with_legacy_code(uuid,uuid,jsonb)'),
  ('public.record_donation(uuid,uuid,jsonb)'),
  ('public.record_donation_pre_payload_guard(uuid,uuid,jsonb)'),
  ('public.record_donation_with_naming_series(uuid,uuid,jsonb)')
), resolved AS (
  SELECT signature, to_regprocedure(signature) AS function_id FROM targets
)
SELECT jsonb_agg(jsonb_build_object(
  'signature', signature,
  'present', function_id IS NOT NULL,
  'definition_hash', CASE WHEN function_id IS NOT NULL THEN md5(pg_get_functiondef(function_id)) END,
  'service_execute', CASE WHEN function_id IS NOT NULL THEN has_function_privilege('service_role', function_id, 'EXECUTE') END,
  'anon_execute', CASE WHEN function_id IS NOT NULL THEN has_function_privilege('anon', function_id, 'EXECUTE') END,
  'authenticated_execute', CASE WHEN function_id IS NOT NULL THEN has_function_privilege('authenticated', function_id, 'EXECUTE') END
) ORDER BY signature)::text FROM resolved;
