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

SELECT ok(NOT has_function_privilege('authenticated','public.schedule_finance_bill_email_series(uuid,uuid,text,uuid[],timestamptz,integer,integer)','EXECUTE'),'browser cannot schedule series directly');
SET LOCAL ROLE service_role;
SELECT throws_ok($q$SELECT schedule_finance_bill_email_series('e8420000-0000-4000-8000-000000000002','e8420000-0000-4000-8000-000000000011','admin',ARRAY['e8420000-0000-4000-8000-000000000301'::uuid],now(),7,3)$q$,'42501',NULL,'cross tenant rejected');
SELECT throws_ok($q$SELECT schedule_finance_bill_email_series('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000012','wali_santri',ARRAY['e8420000-0000-4000-8000-000000000301'::uuid],now(),7,3)$q$,'42501',NULL,'guardian rejected');
SELECT throws_ok($q$SELECT schedule_finance_bill_email_series('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin',ARRAY['e8420000-0000-4000-8000-000000000301'::uuid],now(),7,5)$q$,'22023',NULL,'repeat limit enforced');
SELECT throws_ok($q$SELECT schedule_finance_bill_email_series('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin',ARRAY['e8420000-0000-4000-8000-000000000301'::uuid],now(),30,3)$q$,'22023',NULL,'horizon enforced');
SELECT throws_ok($q$SELECT schedule_finance_bill_email_series('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin',ARRAY['e8420000-0000-4000-8000-000000000301'::uuid,'e8420000-0000-4000-8000-000000000301'::uuid],now(),7,3)$q$,'22023',NULL,'duplicate bills rejected');
SELECT is((schedule_finance_bill_email_series('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin',ARRAY['e8420000-0000-4000-8000-000000000301'::uuid],now(),7,3)->>'queued')::int,3,'three reminders queued');
SELECT is((schedule_finance_bill_email_series('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin',ARRAY['e8420000-0000-4000-8000-000000000301'::uuid],now(),7,3)->>'skippedBills')::int,1,'duplicate series skipped');
SELECT is((SELECT count(DISTINCT series_id)::int FROM finance_bill_email_jobs WHERE bill_id='e8420000-0000-4000-8000-000000000301'),1,'one series');
SELECT is((SELECT count(DISTINCT occurrence)::int FROM finance_bill_email_jobs WHERE bill_id='e8420000-0000-4000-8000-000000000301'),3,'distinct occurrences');
SELECT is(cancel_finance_bill_email_series('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin',(SELECT series_id FROM finance_bill_email_jobs WHERE bill_id='e8420000-0000-4000-8000-000000000301' LIMIT 1)),3,'pending series cancelled');
SELECT is((SELECT count(*)::int FROM finance_bill_email_jobs WHERE status='cancelled' AND bill_id='e8420000-0000-4000-8000-000000000301'),3,'cancellation persisted');
-- Equal timestamps exercise the UUID tie-breaker across pages.
INSERT INTO finance_bill_email_jobs(tenant_id,bill_id,recipient_user_id,requested_by,due_date,scheduled_at,created_at,status)
SELECT 'e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000301',
 'e8420000-0000-4000-8000-000000000012','e8420000-0000-4000-8000-000000000011',
 current_date+1000+i,now(),'2099-01-01T00:00:00.123456Z'::timestamptz,CASE WHEN i%2=1 THEN 'failed' ELSE 'review' END
FROM generate_series(1,105) i;
SELECT ok(NOT has_function_privilege('authenticated','public.finance_bill_email_history(uuid,uuid,text,timestamptz,uuid,text)','EXECUTE'),'browser cannot read history directly');
SELECT throws_ok($q$SELECT finance_bill_email_history('e8420000-0000-4000-8000-000000000002','e8420000-0000-4000-8000-000000000011','admin',null,null,null)$q$,'42501',NULL,'history cross tenant rejected');
SELECT throws_ok($q$SELECT finance_bill_email_history('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin',now(),null,null)$q$,'22023',NULL,'incomplete cursor rejected');
SELECT throws_ok($q$SELECT finance_bill_email_history('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin',null,null,'invalid')$q$,'22023',NULL,'unknown status rejected');
WITH first AS MATERIALIZED (
 SELECT finance_bill_email_history('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin',null,null,null) AS page
), second AS MATERIALIZED (
 SELECT finance_bill_email_history('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin',
   (page->'next'->>'at')::timestamptz,(page->'next'->>'id')::uuid,null) AS page FROM first
), ids AS (
 SELECT j->>'id' AS id FROM first,jsonb_array_elements(page->'jobs') j
 UNION ALL SELECT j->>'id' FROM second,jsonb_array_elements(page->'jobs') j
)
SELECT is(count(DISTINCT id)::int,108,'all history records appear once across pages') FROM ids;
SELECT is((finance_bill_email_history('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin',null,null,'failed')->'counts'->>'failed')::int,53,'counts cover all records');
SELECT is(jsonb_array_length(finance_bill_email_history('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin',null,null,'failed')->'jobs'),53,'status filter applies before pagination');
RESET ROLE;
SELECT ok(NOT has_function_privilege('authenticated','public.record_finance_bill_delivery_event(uuid[],text,text,text,timestamptz)','EXECUTE'),'browser cannot record delivery receipts');
UPDATE public.finance_bill_email_jobs SET status='sent',provider_id='provider-test'
WHERE id=(SELECT id FROM public.finance_bill_email_jobs WHERE bill_id='e8420000-0000-4000-8000-000000000301' LIMIT 1);
SET LOCAL ROLE service_role;
SELECT is(record_finance_bill_delivery_event(ARRAY['e8420000-0000-4000-8000-000000000002'::uuid],'provider-test','msg_1','delivered',now()),false,'other tenant cannot update receipt');
SELECT is(record_finance_bill_delivery_event(ARRAY['e8420000-0000-4000-8000-000000000001'::uuid],'missing','msg_1','delivered',now()),false,'unknown provider is not recorded');
SELECT throws_ok($q$SELECT record_finance_bill_delivery_event(ARRAY['e8420000-0000-4000-8000-000000000001'::uuid],'provider-test','msg_1','invalid',now())$q$,'22023',NULL,'invalid state is rejected');
SELECT is(record_finance_bill_delivery_event(ARRAY['e8420000-0000-4000-8000-000000000001'::uuid],'provider-test','msg_1','delivered',now()),true,'delivery recorded');
SELECT is(record_finance_bill_delivery_event(ARRAY['e8420000-0000-4000-8000-000000000001'::uuid],'provider-test','msg_1','delivered',now()),true,'duplicate receipt accepted');
SELECT is(record_finance_bill_delivery_event(ARRAY['e8420000-0000-4000-8000-000000000001'::uuid],'provider-test','msg_2','delayed',now()),true,'late delayed receipt accepted');
SELECT is((SELECT delivery_state FROM finance_bill_email_jobs WHERE provider_id='provider-test'),'delivered','delayed receipt does not regress delivered state');
SELECT is(record_finance_bill_delivery_event(ARRAY['e8420000-0000-4000-8000-000000000001'::uuid],'provider-test','msg_3','complained',now()),true,'complaint recorded');
SELECT is((SELECT delivery_state FROM finance_bill_email_jobs WHERE provider_id='provider-test'),'complained','complaint supersedes delivered state');
SELECT is((SELECT j->>'delivery_state' FROM jsonb_array_elements(finance_bill_email_history('e8420000-0000-4000-8000-000000000001','e8420000-0000-4000-8000-000000000011','admin',null,null,'sent')->'jobs') j LIMIT 1),'complained','authorized history includes receipt state');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
