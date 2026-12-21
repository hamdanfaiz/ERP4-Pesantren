BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO tenants(id,slug,name,status,time_zone) VALUES
 ('e8440000-0000-4000-8000-000000000001','visit-capacity','Uji Kapasitas','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('e8440000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
  'capacity-'||n||'@example.invalid','',now(),'{}','{}',now(),now() FROM unnest(ARRAY['000000000011','000000000012']) n;
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e8440000-0000-4000-8000-000000000011','e8440000-0000-4000-8000-000000000001','capacity-admin@example.invalid','Admin','admin','active','{"boarding":true}'),
 ('e8440000-0000-4000-8000-000000000012','e8440000-0000-4000-8000-000000000001','capacity-wali@example.invalid','Wali','wali_santri','active','{"boarding":true}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade)
 SELECT ('e8440000-0000-4000-8000-'||lpad((100+n)::text,12,'0'))::uuid,'e8440000-0000-4000-8000-000000000001',
  'CAP-'||n,'Santri '||n,decode(lpad(to_hex(n),88,'0'),'hex'),decode(lpad(to_hex(n),64,'0'),'hex'),'VII'
 FROM generate_series(1,4) n;
INSERT INTO students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status)
 SELECT ('e8440000-0000-4000-8000-'||lpad((200+n)::text,12,'0'))::uuid,'e8440000-0000-4000-8000-000000000001',
  ('e8440000-0000-4000-8000-'||lpad((100+n)::text,12,'0'))::uuid,'984000000'||n,'Santri '||n,'L','VII',
  decode(lpad(to_hex(n),88,'0'),'hex'),decode(lpad(to_hex(n),64,'0'),'hex'),'Active' FROM generate_series(1,4) n;
INSERT INTO guardians(id,tenant_id,source_candidate_id,name,phone) VALUES
 ('e8440000-0000-4000-8000-000000000401','e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000101','Wali Uji','0800000000');
INSERT INTO guardian_students(tenant_id,guardian_id,student_id)
 SELECT 'e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000401',id FROM students
 WHERE tenant_id='e8440000-0000-4000-8000-000000000001';
INSERT INTO guardian_user_accounts(tenant_id,guardian_id,user_id) VALUES
 ('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000401','e8440000-0000-4000-8000-000000000012');
SELECT ok(NOT has_function_privilege('authenticated','public.save_boarding_visit_space(uuid,uuid,text,uuid,text,integer,boolean,uuid)','EXECUTE'),'space management is server-only');
SELECT ok((SELECT bool_and(relrowsecurity AND relforcerowsecurity) FROM pg_class WHERE oid IN
 ('public.boarding_visit_spaces'::regclass,'public.boarding_visit_space_events'::regclass)),'space tables force RLS');
CREATE TEMP TABLE capacity_results(key text PRIMARY KEY,id uuid);
GRANT ALL ON capacity_results TO service_role;
SET LOCAL ROLE service_role;
SELECT is((boarding_visit_snapshot_with_spaces('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000012','wali_santri')->>'capacityRequired')::boolean,false,'legacy mode preserved');
INSERT INTO capacity_results SELECT 'legacy',(request_boarding_guardian_visit('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000012','wali_santri','e8440000-0000-4000-8000-000000000201',ARRAY['Wali'],now()+interval '1 day',now()+interval '1 day 1 hour',gen_random_uuid())->>'id')::uuid;
SELECT throws_ok($q$SELECT save_boarding_visit_space('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000011','admin',NULL,'Ruang A',4,true,gen_random_uuid())$q$,'23514',NULL,'existing future visit blocks activation');
SELECT ok(transition_boarding_guardian_visit('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000012','wali_santri',(SELECT id FROM capacity_results WHERE key='legacy'),'cancelled',NULL,gen_random_uuid()) IS NOT NULL,'legacy cancellation');
SELECT throws_ok($q$SELECT save_boarding_visit_space('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000012','wali_santri',NULL,'Ruang A',4,true,gen_random_uuid())$q$,'42501',NULL,'guardian cannot configure spaces');
INSERT INTO capacity_results SELECT 'space',(save_boarding_visit_space('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000011','admin',NULL,'Ruang A',4,true,'e8440000-0000-4000-8000-000000000501')->>'id')::uuid;
SELECT is((save_boarding_visit_space('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000011','admin',NULL,'Ruang A',4,true,'e8440000-0000-4000-8000-000000000501')->>'alreadyApplied')::boolean,true,'space creation is idempotent');
SELECT is((boarding_visit_snapshot_with_spaces('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000012','wali_santri')->>'capacityRequired')::boolean,true,'space selection required');
SELECT throws_ok($q$SELECT request_boarding_guardian_visit('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000012','wali_santri','e8440000-0000-4000-8000-000000000201',ARRAY['Wali'],now()+interval '2 days',now()+interval '2 days 1 hour',gen_random_uuid())$q$,'23514',NULL,'legacy endpoint cannot bypass capacity');
INSERT INTO capacity_results SELECT 'a',(request_boarding_guardian_visit_in_space('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000012','wali_santri','e8440000-0000-4000-8000-000000000201',ARRAY['Wali'],now()+interval '2 days',now()+interval '2 days 1 hour',gen_random_uuid(),(SELECT id FROM capacity_results WHERE key='space'))->>'id')::uuid;
INSERT INTO capacity_results SELECT 'b',(request_boarding_guardian_visit_in_space('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000012','wali_santri','e8440000-0000-4000-8000-000000000202',ARRAY['Wali'],now()+interval '2 days 1 hour',now()+interval '2 days 2 hours',gen_random_uuid(),(SELECT id FROM capacity_results WHERE key='space'))->>'id')::uuid;
INSERT INTO capacity_results SELECT 'c',(request_boarding_guardian_visit_in_space('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000012','wali_santri','e8440000-0000-4000-8000-000000000203',ARRAY['Wali'],now()+interval '2 days',now()+interval '2 days 2 hours',gen_random_uuid(),(SELECT id FROM capacity_results WHERE key='space'))->>'id')::uuid;
SELECT ok((SELECT id IS NOT NULL FROM capacity_results WHERE key='c'),'disjoint intervals do not double count');
SELECT throws_ok($q$SELECT request_boarding_guardian_visit_in_space('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000012','wali_santri','e8440000-0000-4000-8000-000000000204',ARRAY['Wali'],now()+interval '2 days',now()+interval '2 days 1 hour',gen_random_uuid(),(SELECT id FROM capacity_results WHERE key='space'))$q$,'23P01',NULL,'over-capacity reservation rejected');
SELECT throws_ok($q$SELECT save_boarding_visit_space('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000011','admin',(SELECT id FROM capacity_results WHERE key='space'),'Ruang A',2,true,gen_random_uuid())$q$,'23514',NULL,'capacity cannot be lowered under future bookings');
SELECT ok(transition_boarding_guardian_visit('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000012','wali_santri',(SELECT id FROM capacity_results WHERE key='c'),'cancelled',NULL,gen_random_uuid()) IS NOT NULL,'cancellation releases capacity');
SELECT ok(request_boarding_guardian_visit_in_space('e8440000-0000-4000-8000-000000000001','e8440000-0000-4000-8000-000000000012','wali_santri','e8440000-0000-4000-8000-000000000204',ARRAY['Wali'],now()+interval '2 days',now()+interval '2 days 1 hour',gen_random_uuid(),(SELECT id FROM capacity_results WHERE key='space')) IS NOT NULL,'released capacity can be reserved');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
