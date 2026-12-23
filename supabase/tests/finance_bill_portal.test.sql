-- Synthetic fixtures only. All changes roll back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO tenants(id,slug,name,status,time_zone) VALUES
 ('e9430000-0000-4000-8000-000000000001','bill-portal-test','Uji Email','active','Asia/Jakarta'),
 ('e9430000-0000-4000-8000-000000000002','bill-portal-other','Uji Lain','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e9430000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','portal-admin@example.invalid','',now(),'{}','{}',now(),now()),
 ('e9430000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','portal-wali@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e9430000-0000-4000-8000-000000000011','e9430000-0000-4000-8000-000000000001','portal-admin@example.invalid','Admin Uji','admin','active','{"finance":true}'),
 ('e9430000-0000-4000-8000-000000000012','e9430000-0000-4000-8000-000000000001','portal-wali@example.invalid','Wali Uji','wali_santri','active','{}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('e9430000-0000-4000-8000-000000000101','e9430000-0000-4000-8000-000000000001','EMAIL-A','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('e9430000-0000-4000-8000-000000000201','e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000101','9830000002','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
INSERT INTO guardians(id,tenant_id,source_candidate_id,name,phone) VALUES
 ('e9430000-0000-4000-8000-000000000401','e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000101','Wali Uji','0800000000');
INSERT INTO guardian_students(tenant_id,guardian_id,student_id) VALUES
 ('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000401','e9430000-0000-4000-8000-000000000201');
INSERT INTO guardian_user_accounts(tenant_id,guardian_id,user_id) VALUES
 ('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000401','e9430000-0000-4000-8000-000000000012');
INSERT INTO finance_bills(id,tenant_id,student_id,student_name,fee_type,period,amount,due_date,created_by_user_id) VALUES
 ('e9430000-0000-4000-8000-000000000301','e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000201','Santri Uji','SPP','Uji',100000,current_date+7,'e9430000-0000-4000-8000-000000000011');
SELECT ok(NOT has_function_privilege('authenticated','public.my_finance_bill_portal(uuid,uuid)','EXECUTE')
 AND NOT has_function_privilege('anon','public.schedule_finance_bill_portal(uuid,uuid,text,uuid,timestamptz,integer,integer)','EXECUTE'),'browser cannot access RPCs');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.finance_bill_portal_reminders'::regclass),'RLS forced');
CREATE TEMP TABLE portal_test_ids(id uuid,series_id uuid);
GRANT ALL ON portal_test_ids TO service_role;
SET LOCAL ROLE service_role;
SELECT throws_ok($q$SELECT schedule_finance_bill_portal('e9430000-0000-4000-8000-000000000002','e9430000-0000-4000-8000-000000000011','admin','e9430000-0000-4000-8000-000000000301',now(),7,1)$q$,'42501',NULL,'cross tenant denied');
SELECT throws_ok($q$SELECT schedule_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000012','wali_santri','e9430000-0000-4000-8000-000000000301',now(),7,1)$q$,'42501',NULL,'guardian cannot schedule');
SELECT throws_ok($q$SELECT schedule_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000011','admin','e9430000-0000-4000-8000-000000000301',now(),7,5)$q$,'22023',NULL,'unbounded schedule denied');
SELECT is((schedule_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000011','admin','e9430000-0000-4000-8000-000000000301',now()+interval '1 hour',7,2)->>'scheduled')::int,2,'linked guardian scheduled twice');
SELECT is((schedule_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000011','admin','e9430000-0000-4000-8000-000000000301',now()+interval '1 hour',7,2)->>'scheduled')::int,0,'duplicate suppressed');
SELECT is(my_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000012'),'[]'::jsonb,'future notices hidden');
INSERT INTO portal_test_ids SELECT id,series_id FROM finance_bill_portal_reminders WHERE tenant_id='e9430000-0000-4000-8000-000000000001' ORDER BY occurrence LIMIT 1;
SELECT ok(NOT read_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000012',(SELECT id FROM portal_test_ids)),'future notice cannot be read');
SELECT is(cancel_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000011','admin',(SELECT series_id FROM portal_test_ids)),2,'future series cancelled');
SELECT is((schedule_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000011','admin','e9430000-0000-4000-8000-000000000301',now()-interval '1 second',7,1)->>'scheduled')::int,1,'cancelled schedule can be replaced');
TRUNCATE portal_test_ids;
INSERT INTO portal_test_ids SELECT id,series_id FROM finance_bill_portal_reminders WHERE cancelled_at IS NULL;
SELECT is(jsonb_array_length(my_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000012')),1,'linked guardian sees due notice');
SELECT is(my_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000011'),'[]'::jsonb,'other user cannot see notice');
SELECT ok(NOT read_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000011',(SELECT id FROM portal_test_ids)),'other user cannot acknowledge');
SELECT ok(read_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000012',(SELECT id FROM portal_test_ids)),'guardian acknowledges');
SELECT ok(read_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000012',(SELECT id FROM portal_test_ids)),'acknowledgement is idempotent');
RESET ROLE;
UPDATE profiles SET module_permissions='{"finance":true,"finance.action.schedule-bill-portal":false}' WHERE user_id='e9430000-0000-4000-8000-000000000011';
SET LOCAL ROLE service_role;
SELECT throws_ok($q$SELECT finance_bill_portal_list('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000011','admin')$q$,'42501',NULL,'explicit permission denied');
RESET ROLE;
UPDATE profiles SET module_permissions='{"finance":false}' WHERE user_id='e9430000-0000-4000-8000-000000000012';
SET LOCAL ROLE service_role;
SELECT is(my_finance_bill_portal('e9430000-0000-4000-8000-000000000001','e9430000-0000-4000-8000-000000000012'),'[]'::jsonb,'revoked guardian access hides notice');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
