-- Synthetic, transactional coverage for planned and actual gate times.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO tenants(id,slug,name,status,time_zone) VALUES
 ('e8200000-0000-4000-8000-000000000001','boarding-time-test','Boarding Time Test','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('e8200000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','boarding-time@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e8200000-0000-4000-8000-000000000011','e8200000-0000-4000-8000-000000000001','boarding-time@test.invalid','Admin Uji','admin','active','{"boarding":true}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('e8200000-0000-4000-8000-000000000101','e8200000-0000-4000-8000-000000000001','TIME-A','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('e8200000-0000-4000-8000-000000000201','e8200000-0000-4000-8000-000000000001','e8200000-0000-4000-8000-000000000101','9820000001','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
SELECT ok(NOT has_function_privilege('authenticated','public.request_boarding_permit_with_return(uuid,uuid,text,text,date,date,uuid,text,uuid,timestamptz)','EXECUTE'), 'browser cannot call the RPC');
SET LOCAL ROLE service_role;
CREATE TEMP TABLE timing_request AS SELECT request_boarding_permit_with_return(
 'e8200000-0000-4000-8000-000000000001','e8200000-0000-4000-8000-000000000201','Pulang','Uji waktu',
 '2026-11-01','2026-11-02','e8200000-0000-4000-8000-000000000011','admin','e8200000-0000-4000-8000-000000000301','2026-11-02 10:00Z') AS result;
SELECT is((SELECT result->>'alreadyApplied' FROM timing_request),'false','new request');
SELECT is((SELECT expected_return_at FROM boarding_permits WHERE id=(SELECT (result->>'permitId')::uuid FROM timing_request)),
 '2026-11-02 10:00Z'::timestamptz,'planned time saved');
SELECT is(request_boarding_permit_with_return('e8200000-0000-4000-8000-000000000001','e8200000-0000-4000-8000-000000000201','Pulang','Uji waktu',
 '2026-11-01','2026-11-02','e8200000-0000-4000-8000-000000000011','admin','e8200000-0000-4000-8000-000000000301','2026-11-02 10:00Z')->>'alreadyApplied','true','exact retry');
SELECT throws_ok($$SELECT request_boarding_permit_with_return('e8200000-0000-4000-8000-000000000001','e8200000-0000-4000-8000-000000000201','Pulang','Uji waktu',
 '2026-11-01','2026-11-02','e8200000-0000-4000-8000-000000000011','admin','e8200000-0000-4000-8000-000000000301','2026-11-02 11:00Z')$$,
 '23505',NULL,'retry cannot change planned time');
SELECT throws_ok($$SELECT request_boarding_permit_with_return('e8200000-0000-4000-8000-000000000001','e8200000-0000-4000-8000-000000000201','Pulang','Uji waktu',
 '2026-11-01','2026-11-02','e8200000-0000-4000-8000-000000000011','admin','e8200000-0000-4000-8000-000000000302','2026-11-02 18:00Z')$$,
 '22023',NULL,'planned local date must match end date');
SELECT is(transition_boarding_permit('e8200000-0000-4000-8000-000000000001',(SELECT (result->>'permitId')::uuid FROM timing_request),
 'Pending Keamanan','e8200000-0000-4000-8000-000000000011','admin','e8200000-0000-4000-8000-000000000311')->>'status','Pending Keamanan','security review');
SELECT is(transition_boarding_permit('e8200000-0000-4000-8000-000000000001',(SELECT (result->>'permitId')::uuid FROM timing_request),
 'Approved','e8200000-0000-4000-8000-000000000011','admin','e8200000-0000-4000-8000-000000000312')->>'status','Approved','approval');
SELECT is(transition_boarding_permit('e8200000-0000-4000-8000-000000000001',(SELECT (result->>'permitId')::uuid FROM timing_request),
 'Active','e8200000-0000-4000-8000-000000000011','admin','e8200000-0000-4000-8000-000000000313')->>'status','Active','exit recorded');
SELECT is(transition_boarding_permit('e8200000-0000-4000-8000-000000000001',(SELECT (result->>'permitId')::uuid FROM timing_request),
 'Returned','e8200000-0000-4000-8000-000000000011','admin','e8200000-0000-4000-8000-000000000314')->>'status','Returned','return recorded');
SELECT ok((SELECT exited_at IS NOT NULL AND returned_at >= exited_at FROM boarding_permits WHERE id=(SELECT (result->>'permitId')::uuid FROM timing_request)), 'actual gate times recorded in order');
SELECT * FROM finish();
ROLLBACK;
