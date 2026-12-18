-- Synthetic fixtures only. All changes roll back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO tenants(id,slug,name,status,time_zone) VALUES
 ('e8420000-0000-4000-8000-000000000001','bill-email-test','Uji Email','active','Asia/Jakarta'),
 ('e8420000-0000-4000-8000-000000000002','bill-email-other','Uji Lain','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e8420000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bill-admin@example.invalid','',now(),'{}','{}',now(),now()),
 ('e8420000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bill-wali@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e8420000-0000-4000-8000-000000000011','e8420000-0000-4000-8000-000000000001','bill-admin@example.invalid','Admin Uji','admin','active','{"finance":true}'),
 ('e8420000-0000-4000-8000-000000000012','e8420000-0000-4000-8000-000000000001','bill-wali@example.invalid','Wali Uji','wali_santri','active','{}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('e8420000-0000-4000-8000-000000000101','e8420000-0000-4000-8000-000000000001','EMAIL-A','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('e8420000-0000-4000-8000-000000000201','e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000101','9830000002','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
INSERT INTO guardians(id,tenant_id,source_candidate_id,name,phone) VALUES
 ('e8420000-0000-4000-8000-000000000401','e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000101','Wali Uji','0800000000');
INSERT INTO guardian_students(tenant_id,guardian_id,student_id) VALUES
 ('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000401','e8420000-0000-4000-8000-000000000201');
INSERT INTO guardian_user_accounts(tenant_id,guardian_id,user_id) VALUES
 ('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000401','e8420000-0000-4000-8000-000000000012');
INSERT INTO finance_bills(id,tenant_id,student_id,student_name,fee_type,period,amount,due_date,created_by_user_id) VALUES
 ('e8420000-0000-4000-8000-000000000301','e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000201','Santri Uji','SPP','Uji',100000,current_date+7,'e8420000-0000-4000-8000-000000000011');
SELECT ok(NOT has_function_privilege('authenticated','public.claim_finance_bill_email(uuid[])','EXECUTE')
 AND NOT has_function_privilege('anon','public.schedule_finance_bill_email(uuid,uuid,text,uuid,timestamptz)','EXECUTE'),'browser cannot dispatch or schedule directly');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.finance_bill_email_jobs'::regclass),'queue forces RLS');
CREATE TEMP TABLE email_test_result(payload jsonb);
GRANT ALL ON email_test_result TO service_role;
SET LOCAL ROLE service_role;
SELECT throws_ok($q$SELECT schedule_finance_bill_email('e8420000-0000-4000-8000-000000000002','e8420000-0000-4000-8000-000000000011','admin','e8420000-0000-4000-8000-000000000301',now())$q$,'42501',NULL,'cross-tenant actor rejected');
SELECT throws_ok($q$SELECT schedule_finance_bill_email('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000012','wali_santri','e8420000-0000-4000-8000-000000000301',now())$q$,'42501',NULL,'guardian cannot schedule');
SELECT is((schedule_finance_bill_email('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin','e8420000-0000-4000-8000-000000000301',now())->>'queued')::int,1,'verified guardian queued');
SELECT is((schedule_finance_bill_email('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin','e8420000-0000-4000-8000-000000000301',now())->>'queued')::int,0,'duplicate schedule suppressed');
SELECT is(claim_finance_bill_email(ARRAY['e8420000-0000-4000-8000-000000000002'::uuid]),NULL::jsonb,'worker limited to allowed tenants');
INSERT INTO email_test_result SELECT claim_finance_bill_email(ARRAY['e8420000-0000-4000-8000-000000000001'::uuid]);
SELECT is((SELECT payload->>'email' FROM email_test_result),'bill-wali@example.invalid','verified address resolved at claim');
SELECT is(claim_finance_bill_email(ARRAY['e8420000-0000-4000-8000-000000000001'::uuid]),NULL::jsonb,'lease excludes other workers');
SELECT ok(NOT finish_finance_bill_email((SELECT (payload->>'id')::uuid FROM email_test_result),gen_random_uuid(),'sent','test'),'stale lease rejected');
SELECT ok(finish_finance_bill_email((SELECT (payload->>'id')::uuid FROM email_test_result),(SELECT (payload->>'lease')::uuid FROM email_test_result),'sent','test'),'provider acceptance recorded');
SELECT is((SELECT status FROM finance_bill_email_jobs WHERE id=(SELECT (payload->>'id')::uuid FROM email_test_result)),'sent','status persisted');
RESET ROLE;
UPDATE profiles SET module_permissions='{"finance":true,"finance.action.schedule-bill-email":false}' WHERE user_id='e8420000-0000-4000-8000-000000000011';
SET LOCAL ROLE service_role;
SELECT throws_ok($q$SELECT schedule_finance_bill_email('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin','e8420000-0000-4000-8000-000000000301',now())$q$,'42501',NULL,'explicit permission denial enforced');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
