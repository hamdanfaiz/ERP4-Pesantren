-- Contract for delayed circulation replay against current stock and tenant scope.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(8);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('e4000000-0000-4000-8000-000000000001','library-replay-test','Uji sirkulasi','active'),
 ('e4000000-0000-4000-8000-000000000002','library-replay-other','Pesantren lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('e4000000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000',
 'authenticated','authenticated','library-replay@test.invalid','',now(),'{}','{}',now(),now()),
 ('e4000000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000',
 'authenticated','authenticated','library-replay-other@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status,module_permissions)
 VALUES ('e4000000-0000-4000-8000-000000000001','e4000000-0000-4000-8000-000000000011',
 'library-replay@test.invalid','Admin uji','admin','active','{"library":true}'),
 ('e4000000-0000-4000-8000-000000000002','e4000000-0000-4000-8000-000000000012',
 'library-replay-other@test.invalid','Admin lain','admin','active','{"library":true}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('e4000000-0000-4000-8000-000000000101','e4000000-0000-4000-8000-000000000001','LRE001','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII'),
 ('e4000000-0000-4000-8000-000000000102','e4000000-0000-4000-8000-000000000002','LRE002','Santri Lain',decode(repeat('ef',44),'hex'),decode(repeat('12',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('e4000000-0000-4000-8000-000000000201','e4000000-0000-4000-8000-000000000001','e4000000-0000-4000-8000-000000000101','9400000001','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'active'),
 ('e4000000-0000-4000-8000-000000000202','e4000000-0000-4000-8000-000000000002','e4000000-0000-4000-8000-000000000102','9400000002','Santri Lain','L','VII',decode(repeat('78',44),'hex'),decode(repeat('9a',32),'hex'),'active');
INSERT INTO public.library_books(id,tenant_id,title,author,category,total_copies,status,source_system,source_record_id,source_fingerprint,created_by_user_id)
 VALUES ('e4000000-0000-4000-8000-000000000301','e4000000-0000-4000-8000-000000000001',
 'Buku Uji','Penulis','Fikih',1,'active','legacy_import',repeat('a',64),repeat('b',64),'e4000000-0000-4000-8000-000000000011');
SET LOCAL ROLE service_role;
CREATE TEMP TABLE replay_result AS SELECT public.checkout_tenant_library_book(
 'e4000000-0000-4000-8000-000000000001','e4000000-0000-4000-8000-000000000301',
 'e4000000-0000-4000-8000-000000000201','2026-11-01','2026-11-15',
 'e4000000-0000-4000-8000-000000000011','admin','e4000000-0000-4000-8000-000000000401') AS result;
SELECT is((SELECT result->>'success' FROM replay_result),'true','first checkout succeeds');
SELECT is(public.checkout_tenant_library_book(
 'e4000000-0000-4000-8000-000000000001','e4000000-0000-4000-8000-000000000301',
 'e4000000-0000-4000-8000-000000000201','2026-11-01','2026-11-15',
 'e4000000-0000-4000-8000-000000000011','admin','e4000000-0000-4000-8000-000000000401')->>'circulationId',
 (SELECT result->>'circulationId' FROM replay_result),'retry retains circulation ID');
SELECT throws_ok($$SELECT public.checkout_tenant_library_book(
 'e4000000-0000-4000-8000-000000000001','e4000000-0000-4000-8000-000000000301',
 'e4000000-0000-4000-8000-000000000201','2026-11-01','2026-11-16',
 'e4000000-0000-4000-8000-000000000011','admin','e4000000-0000-4000-8000-000000000401')$$,
 '23505',NULL,'changed payload cannot reuse request key');
SELECT throws_ok($$SELECT public.checkout_tenant_library_book(
 'e4000000-0000-4000-8000-000000000001','e4000000-0000-4000-8000-000000000301',
 'e4000000-0000-4000-8000-000000000201','2026-11-02','2026-11-16',
 'e4000000-0000-4000-8000-000000000011','admin','e4000000-0000-4000-8000-000000000402')$$,
 '23514',NULL,'stale stock cannot be overbooked');
SELECT throws_ok($$SELECT public.checkout_tenant_library_book(
 'e4000000-0000-4000-8000-000000000001','e4000000-0000-4000-8000-000000000301',
 'e4000000-0000-4000-8000-000000000202','2026-11-02','2026-11-16',
 'e4000000-0000-4000-8000-000000000011','admin','e4000000-0000-4000-8000-000000000403')$$,
 'P0002',NULL,'other tenant student rejected');
SELECT is(public.return_tenant_library_book('e4000000-0000-4000-8000-000000000001',
 ((SELECT result->>'circulationId' FROM replay_result))::uuid,'2026-11-03',
 'e4000000-0000-4000-8000-000000000011','admin','e4000000-0000-4000-8000-000000000404')->>'success',
 'true','return succeeds');
SELECT is(public.return_tenant_library_book('e4000000-0000-4000-8000-000000000001',
 ((SELECT result->>'circulationId' FROM replay_result))::uuid,'2026-11-03',
 'e4000000-0000-4000-8000-000000000011','admin','e4000000-0000-4000-8000-000000000404')->>'alreadyApplied',
 'true','return retry is idempotent');
SELECT is(public.checkout_tenant_library_book(
 'e4000000-0000-4000-8000-000000000001','e4000000-0000-4000-8000-000000000301',
 'e4000000-0000-4000-8000-000000000201','2026-11-04','2026-11-18',
 'e4000000-0000-4000-8000-000000000011','admin','e4000000-0000-4000-8000-000000000405')->>'success',
 'true','returned copy becomes available');
SELECT * FROM finish();
ROLLBACK;
