-- All synthetic fixtures and visit transitions roll back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO tenants(id,slug,name,status,time_zone) VALUES
 ('e8430000-0000-4000-8000-000000000001','visit-test','Uji Kunjungan','active','Asia/Jakarta'),
 ('e8430000-0000-4000-8000-000000000002','visit-other','Uji Lain','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('e8430000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
   'visit-'||n||'@example.invalid','',now(),'{}','{}',now(),now() FROM unnest(ARRAY['000000000011','000000000012','000000000013']) n;
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e8430000-0000-4000-8000-000000000011','e8430000-0000-4000-8000-000000000001','visit-000000000011@example.invalid','Admin Uji','admin','active','{"boarding":true}'),
 ('e8430000-0000-4000-8000-000000000012','e8430000-0000-4000-8000-000000000001','visit-000000000012@example.invalid','Wali Uji','wali_santri','active','{"boarding":true}'),
 ('e8430000-0000-4000-8000-000000000013','e8430000-0000-4000-8000-000000000001','visit-000000000013@example.invalid','Ustadz Uji','ustadz','active','{"boarding":true}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('e8430000-0000-4000-8000-000000000101','e8430000-0000-4000-8000-000000000001','VISIT-A','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('e8430000-0000-4000-8000-000000000201','e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000101','9830000002','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
INSERT INTO guardians(id,tenant_id,source_candidate_id,name,phone) VALUES
 ('e8430000-0000-4000-8000-000000000401','e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000101','Wali Uji','0800000000');
INSERT INTO guardian_students(tenant_id,guardian_id,student_id) VALUES
 ('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000401','e8430000-0000-4000-8000-000000000201');
INSERT INTO guardian_user_accounts(tenant_id,guardian_id,user_id) VALUES
 ('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000401','e8430000-0000-4000-8000-000000000012');
SELECT ok(NOT has_function_privilege('authenticated','public.request_boarding_guardian_visit(uuid,uuid,text,uuid,text[],timestamptz,timestamptz,uuid)','EXECUTE'),'browser cannot request directly');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_guardian_visits'::regclass),'visit table forces RLS');
CREATE TEMP TABLE visit_test_result(payload jsonb);
GRANT ALL ON visit_test_result TO service_role;
SET LOCAL ROLE service_role;
SELECT is(jsonb_array_length(boarding_visit_snapshot('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000012','wali_santri')->'students'),1,'guardian sees linked student');
SELECT is(jsonb_array_length(boarding_visit_snapshot('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000013','ustadz')->'students'),0,'unassigned staff has no students');
SELECT throws_ok($q$SELECT boarding_visit_snapshot('e8430000-0000-4000-8000-000000000002','e8430000-0000-4000-8000-000000000012','wali_santri')$q$,'42501',NULL,'cross-tenant denied');
SELECT throws_ok($q$SELECT request_boarding_guardian_visit('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000012','wali_santri','e8430000-0000-4000-8000-000000000201',ARRAY['1','2','3','4','5'],now()+interval '1 hour',now()+interval '2 hours',gen_random_uuid())$q$,'22023',NULL,'maximum four visitors');
INSERT INTO visit_test_result SELECT request_boarding_guardian_visit('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000012','wali_santri','e8430000-0000-4000-8000-000000000201',ARRAY['Wali Satu','Wali Dua'],now()+interval '1 hour',now()+interval '2 hours','e8430000-0000-4000-8000-000000000501');
SELECT is((request_boarding_guardian_visit('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000012','wali_santri','e8430000-0000-4000-8000-000000000201',ARRAY['Wali Satu','Wali Dua'],now()+interval '1 hour',now()+interval '2 hours','e8430000-0000-4000-8000-000000000501')->>'alreadyApplied')::boolean,true,'repeat is idempotent');
SELECT throws_ok($q$SELECT request_boarding_guardian_visit('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000012','wali_santri','e8430000-0000-4000-8000-000000000201',ARRAY['Wali Lain'],now()+interval '1 hour',now()+interval '2 hours',gen_random_uuid())$q$,'23P01',NULL,'overlap denied');
SELECT throws_ok(format('SELECT transition_boarding_guardian_visit(%L,%L,%L,%L,%L,NULL,gen_random_uuid())',
 'e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000012','wali_santri',(SELECT payload->>'id' FROM visit_test_result),'approved'),'42501',NULL,'guardian cannot approve');
SELECT throws_ok(format('SELECT transition_boarding_guardian_visit(%L,%L,%L,%L,%L,NULL,gen_random_uuid())',
 'e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000013','ustadz',(SELECT payload->>'id' FROM visit_test_result),'approved'),'42501',NULL,'unassigned staff cannot approve');
SELECT ok((transition_boarding_guardian_visit('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000011','admin',(SELECT (payload->>'id')::uuid FROM visit_test_result),'approved',NULL,'e8430000-0000-4000-8000-000000000502')->>'alreadyApplied')::boolean=false,'admin approves');
SELECT ok((transition_boarding_guardian_visit('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000011','admin',(SELECT (payload->>'id')::uuid FROM visit_test_result),'approved',NULL,'e8430000-0000-4000-8000-000000000502')->>'alreadyApplied')::boolean=true,'transition retry idempotent');
SELECT throws_ok(format('SELECT transition_boarding_guardian_visit(%L,%L,%L,%L,%L,NULL,gen_random_uuid())',
 'e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000011','admin',(SELECT payload->>'id' FROM visit_test_result),'checked_in'),'23514',NULL,'early check-in denied');
RESET ROLE;
UPDATE boarding_guardian_visits SET starts_at=now()-interval '1 minute',ends_at=now()+interval '1 hour' WHERE tenant_id='e8430000-0000-4000-8000-000000000001';
SET LOCAL ROLE service_role;
SELECT ok(transition_boarding_guardian_visit('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000011','admin',(SELECT (payload->>'id')::uuid FROM visit_test_result),'checked_in',NULL,gen_random_uuid()) IS NOT NULL,'check-in recorded');
SELECT ok(transition_boarding_guardian_visit('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000011','admin',(SELECT (payload->>'id')::uuid FROM visit_test_result),'completed',NULL,gen_random_uuid()) IS NOT NULL,'completion recorded');
SELECT is((SELECT count(*)::int FROM boarding_guardian_visit_events WHERE tenant_id='e8430000-0000-4000-8000-000000000001'),4,'audit events retained');
RESET ROLE;
UPDATE profiles SET module_permissions='{"boarding":true,"boarding.field.visit-contacts":false}' WHERE user_id='e8430000-0000-4000-8000-000000000012';
SET LOCAL ROLE service_role;
SELECT is((boarding_visit_snapshot('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000012','wali_santri')->'visits'->0->>'visitors'),NULL::text,'visitor names redacted');
SELECT throws_ok($q$SELECT request_boarding_guardian_visit('e8430000-0000-4000-8000-000000000001','e8430000-0000-4000-8000-000000000012','wali_santri','e8430000-0000-4000-8000-000000000201',ARRAY['Wali'],now()+interval '1 day',now()+interval '1 day 1 hour',gen_random_uuid())$q$,'42501',NULL,'field denial blocks writes');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
