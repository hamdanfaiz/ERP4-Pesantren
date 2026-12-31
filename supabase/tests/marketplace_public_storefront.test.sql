-- Public Marketplace requests are non-binding, tenant-scoped and do not reserve stock until staff acceptance.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();

INSERT INTO public.tenants (id, slug, name, status, time_zone)
VALUES ('d9300000-0000-4000-8000-000000000019', 'marketplace-public-test', 'Marketplace Public Test', 'active', 'Asia/Jakarta');
INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES (
  'd9300000-0000-4000-8000-000000000021', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'marketplace-public-admin@test.invalid', '', now(), '{}', '{}', now(), now()
);
INSERT INTO public.profiles (user_id, tenant_id, email, display_name, role, status, module_permissions)
VALUES ('d9300000-0000-4000-8000-000000000021', 'd9300000-0000-4000-8000-000000000019',
  'marketplace-public-admin@test.invalid', 'Marketplace Public Admin', 'admin', 'active', '{"marketplace":true}');
INSERT INTO public.tenant_reference_items (
  id, tenant_id, domain, code, name, description, status, created_by_user_id, updated_by_user_id
)
VALUES (
  'd9300000-0000-4000-8000-000000000022', 'd9300000-0000-4000-8000-000000000019',
  'marketplace_product_category', 'PGTAP_BOOKS', 'Buku', 'Kategori produk sintetis untuk pengujian Marketplace.',
  'active', 'd9300000-0000-4000-8000-000000000021', 'd9300000-0000-4000-8000-000000000021'
);

SELECT ok(
  has_function_privilege('service_role', 'public.record_marketplace_public_store_visit(uuid,uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.create_marketplace_public_order_request(uuid,uuid,jsonb)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.accept_marketplace_public_order_request(uuid,uuid,uuid,uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.decline_marketplace_public_order_request(uuid,uuid,uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.marketplace_public_store_metrics(uuid)', 'EXECUTE'),
  'only the trusted server role is granted the public Marketplace RPCs'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.record_marketplace_public_store_visit(uuid,uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.create_marketplace_public_order_request(uuid,uuid,jsonb)', 'EXECUTE')
  AND NOT has_table_privilege('anon', 'public.marketplace_public_order_requests', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.marketplace_public_order_requests', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.marketplace_public_order_request_items', 'SELECT'),
  'public and authenticated clients cannot directly read private request contact data or call server RPCs'
);

SET LOCAL ROLE service_role;
SELECT set_config('erp4.public_marketplace_product', public.manage_marketplace_product(
  'd9300000-0000-4000-8000-000000000019', 'd9300000-0000-4000-8000-000000000021',
  '{"action":"create","sku":"PUB-001","name":"Buku Panduan","category":"Buku","unitPrice":25000,"initialStock":5,"seller":"Koperasi","imageLabel":"📘","clientRequestId":"d9300000-0000-4000-8000-000000000301"}'::jsonb
)::text, true);

SELECT is(public.record_marketplace_public_store_visit(
  'd9300000-0000-4000-8000-000000000019', 'd9300000-0000-4000-8000-000000000401'
)->>'counted', 'true', 'the first random session key increments an aggregate visit');
SELECT is(public.record_marketplace_public_store_visit(
  'd9300000-0000-4000-8000-000000000019', 'd9300000-0000-4000-8000-000000000401'
)->>'counted', 'false', 'repeat page loads from the same session are deduplicated');

SELECT throws_ok(
  $$SELECT public.create_marketplace_public_order_request(
    'd9300000-0000-4000-8000-000000000019', 'd9300000-0000-4000-8000-000000000401',
    jsonb_build_object('customerName','Wali Sintetis','customerPhone','081234567890',
      'clientRequestId','d9300000-0000-4000-8000-000000000500',
      'items',jsonb_build_array(jsonb_build_object('product_id',current_setting('erp4.public_marketplace_product')::jsonb->>'id','quantity',1)))
  )$$,
  '22023', 'Invalid public Marketplace order request or missing contact consent',
  'the database rejects public order requests without contact consent'
);

SELECT set_config('erp4.public_marketplace_request', public.create_marketplace_public_order_request(
  'd9300000-0000-4000-8000-000000000019', 'd9300000-0000-4000-8000-000000000401',
  jsonb_build_object(
    'customerName', 'Wali Sintetis', 'customerPhone', '+62 812-3456-7890', 'privacyConsent', true,
    'clientRequestId', 'd9300000-0000-4000-8000-000000000501',
    'items', jsonb_build_array(jsonb_build_object('product_id', current_setting('erp4.public_marketplace_product')::jsonb->>'id', 'quantity', 2))
  )
)::text, true);
SELECT is(current_setting('erp4.public_marketplace_request')::jsonb->>'replayed', 'false', 'a valid public request is recorded once');
SELECT is((SELECT count(*)::int FROM public.marketplace_public_order_requests
  WHERE tenant_id = 'd9300000-0000-4000-8000-000000000019'), 1, 'one public request row stores the minimal contact fields');
SELECT is((SELECT visits::int FROM public.marketplace_public_store_daily_metrics
  WHERE tenant_id = 'd9300000-0000-4000-8000-000000000019'
    AND business_date = (now() AT TIME ZONE 'Asia/Jakarta')::date), 1,
  'a converted request keeps the daily visit total at least one');
SELECT is((SELECT converted_sessions::int FROM public.marketplace_public_store_daily_metrics
  WHERE tenant_id = 'd9300000-0000-4000-8000-000000000019'
    AND business_date = (now() AT TIME ZONE 'Asia/Jakarta')::date), 1,
  'a first public request converts one daily session');
SELECT is((SELECT customer_phone FROM public.marketplace_public_order_requests
  WHERE id = (current_setting('erp4.public_marketplace_request')::jsonb->>'requestId')::uuid), '+6281234567890', 'phone formatting is normalized before storage');
SELECT ok((SELECT consent_at IS NOT NULL AND consent_version = 'marketplace-public-v1' FROM public.marketplace_public_order_requests
  WHERE id = (current_setting('erp4.public_marketplace_request')::jsonb->>'requestId')::uuid), 'the timestamp and version of contact consent are stored with the request');
SELECT is((SELECT stock_quantity FROM public.marketplace_products
  WHERE id = (current_setting('erp4.public_marketplace_product')::jsonb->>'id')::uuid), 5, 'a public request does not reserve stock');

SELECT is((public.create_marketplace_public_order_request(
  'd9300000-0000-4000-8000-000000000019', 'd9300000-0000-4000-8000-000000000401',
  jsonb_build_object(
    'customerName', 'Wali Sintetis', 'customerPhone', '+62 812-3456-7890', 'privacyConsent', true,
    'clientRequestId', 'd9300000-0000-4000-8000-000000000501',
    'items', jsonb_build_array(jsonb_build_object('product_id', current_setting('erp4.public_marketplace_product')::jsonb->>'id', 'quantity', 2))
  )
)->>'replayed'), 'true', 'an identical public submit retry reuses the existing request');
SELECT throws_ok(
  $$SELECT public.create_marketplace_public_order_request(
    'd9300000-0000-4000-8000-000000000019', 'd9300000-0000-4000-8000-000000000401',
    jsonb_build_object('customerName','Different Retry','customerPhone','081234567890','privacyConsent',true,
      'clientRequestId','d9300000-0000-4000-8000-000000000501',
      'items',jsonb_build_array(jsonb_build_object('product_id',current_setting('erp4.public_marketplace_product')::jsonb->>'id','quantity',2)))
  )$$,
  '23505', 'Marketplace public request ID was reused with different data',
  'a public request key cannot be reused for changed customer/order data'
);

SELECT set_config('erp4.public_marketplace_accept', public.accept_marketplace_public_order_request(
  'd9300000-0000-4000-8000-000000000019', 'd9300000-0000-4000-8000-000000000021',
  (current_setting('erp4.public_marketplace_request')::jsonb->>'requestId')::uuid,
  'd9300000-0000-4000-8000-000000000601'
)::text, true);
SELECT is(current_setting('erp4.public_marketplace_accept')::jsonb->>'replayed', 'false', 'staff acceptance creates a Marketplace order through the existing RPC');
SELECT is((SELECT status FROM public.marketplace_public_order_requests
  WHERE id = (current_setting('erp4.public_marketplace_request')::jsonb->>'requestId')::uuid), 'accepted', 'the accepted request links to its official order');
SELECT is((SELECT count(*)::int FROM public.marketplace_orders
  WHERE tenant_id = 'd9300000-0000-4000-8000-000000000019'), 1, 'staff acceptance creates a single ledger order');
SELECT is((SELECT stock_quantity FROM public.marketplace_products
  WHERE id = (current_setting('erp4.public_marketplace_product')::jsonb->>'id')::uuid), 3, 'stock is reserved only when staff accepts the request');
SELECT is((public.accept_marketplace_public_order_request(
  'd9300000-0000-4000-8000-000000000019', 'd9300000-0000-4000-8000-000000000021',
  (current_setting('erp4.public_marketplace_request')::jsonb->>'requestId')::uuid,
  'd9300000-0000-4000-8000-000000000602'
)->>'replayed'), 'true', 'accept retries return the existing linked order without reserving stock again');
SELECT is((public.marketplace_public_store_metrics('d9300000-0000-4000-8000-000000000019')->>'convertedSessions')::int, 1, 'conversion analytics count a session once after its first submitted request');

SELECT set_config('erp4.public_marketplace_second_request', public.create_marketplace_public_order_request(
  'd9300000-0000-4000-8000-000000000019', 'd9300000-0000-4000-8000-000000000402',
  jsonb_build_object('customerName','Wali Kedua','customerPhone','081234567890','privacyConsent',true,
    'clientRequestId','d9300000-0000-4000-8000-000000000502',
    'items',jsonb_build_array(jsonb_build_object('product_id',current_setting('erp4.public_marketplace_product')::jsonb->>'id','quantity',1)))
)::text, true);
SELECT is((public.marketplace_public_store_metrics('d9300000-0000-4000-8000-000000000019')->>'sessions')::int, 2, 'daily metrics count distinct anonymous session IDs, not page reloads');
SELECT set_config('erp4.public_marketplace_decline', public.decline_marketplace_public_order_request(
  'd9300000-0000-4000-8000-000000000019', 'd9300000-0000-4000-8000-000000000021',
  (current_setting('erp4.public_marketplace_second_request')::jsonb->>'requestId')::uuid
 )::text, true);
SELECT is(current_setting('erp4.public_marketplace_decline')::jsonb->>'replayed', 'false', 'first decline applies once');
SELECT is((public.decline_marketplace_public_order_request(
  'd9300000-0000-4000-8000-000000000019', 'd9300000-0000-4000-8000-000000000021',
  (current_setting('erp4.public_marketplace_second_request')::jsonb->>'requestId')::uuid
)->>'replayed'), 'true', 'a repeated decline is idempotent');
SELECT is((SELECT status FROM public.marketplace_public_order_requests
  WHERE id = (current_setting('erp4.public_marketplace_second_request')::jsonb->>'requestId')::uuid), 'declined', 'staff can close a request without creating an order');
SELECT is((SELECT count(*)::int FROM public.marketplace_orders
  WHERE tenant_id = 'd9300000-0000-4000-8000-000000000019'), 1, 'closing a public request does not create a ledger order');
SELECT is((SELECT stock_quantity FROM public.marketplace_products
  WHERE id = (current_setting('erp4.public_marketplace_product')::jsonb->>'id')::uuid), 3, 'closing a public request does not change stock');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;

