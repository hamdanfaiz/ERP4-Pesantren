-- Synthetic fixtures only. All changes are rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO tenants(id,slug,name,status,time_zone) VALUES
 ('e8300000-0000-4000-8000-000000000001','discount-test','Discount Test','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('e8300000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','discount-test@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e8300000-0000-4000-8000-000000000011','e8300000-0000-4000-8000-000000000001','discount-test@example.invalid','Admin Uji','admin','active','{"finance":true}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('e8300000-0000-4000-8000-000000000101','e8300000-0000-4000-8000-000000000001','DISC-A','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('e8300000-0000-4000-8000-000000000201','e8300000-0000-4000-8000-000000000001','e8300000-0000-4000-8000-000000000101','9830000001','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
SELECT ok(NOT has_function_privilege('authenticated','public.create_tenant_discounted_bills(uuid,uuid,text,jsonb,uuid)','EXECUTE'),'browser cannot call write RPC');
SET LOCAL ROLE service_role;
CREATE TEMP TABLE discount_result AS SELECT create_tenant_discounted_bills(
 'e8300000-0000-4000-8000-000000000001','e8300000-0000-4000-8000-000000000011','admin',
 '[{"studentId":"e8300000-0000-4000-8000-000000000201","feeType":"SPP","period":"Uji","grossAmount":100000,"discountAmount":25000,"discountReason":"scholarship"}]',
 'e8300000-0000-4000-8000-000000000301') AS result;
SELECT is((SELECT result->>'created' FROM discount_result),'1','one bill created');
SELECT is((SELECT amount::text FROM finance_bills WHERE tenant_id='e8300000-0000-4000-8000-000000000001'),'75000.00','net amount saved');
SELECT ok((SELECT gross_amount=100000 AND discount_amount=25000 AND reason='scholarship' FROM finance_bill_discounts WHERE tenant_id='e8300000-0000-4000-8000-000000000001'),'gross and reason retained');
SELECT is(create_tenant_discounted_bills(
 'e8300000-0000-4000-8000-000000000001','e8300000-0000-4000-8000-000000000011','admin',
 '[{"studentId":"e8300000-0000-4000-8000-000000000201","feeType":"SPP","period":"Uji","grossAmount":100000,"discountAmount":25000,"discountReason":"scholarship"}]',
 'e8300000-0000-4000-8000-000000000301')->>'created','1','exact retry returns original result');
SELECT throws_ok($$SELECT create_tenant_discounted_bills(
 'e8300000-0000-4000-8000-000000000001','e8300000-0000-4000-8000-000000000011','admin',
 '[{"studentId":"e8300000-0000-4000-8000-000000000201","feeType":"SPP","period":"Uji","grossAmount":100000,"discountAmount":20000,"discountReason":"scholarship"}]',
 'e8300000-0000-4000-8000-000000000301')$$,'23505',NULL,'changed retry rejected');
SELECT throws_ok($$SELECT create_tenant_discounted_bills(
 'e8300000-0000-4000-8000-000000000001','e8300000-0000-4000-8000-000000000011','admin',
 '[{"studentId":"e8300000-0000-4000-8000-000000000201","feeType":"SPP","period":"Uji 2","grossAmount":100000,"discountAmount":100000,"discountReason":"discount"}]',
 'e8300000-0000-4000-8000-000000000302')$$,'22023',NULL,'invalid discount rejected');
SELECT throws_ok($$SELECT create_tenant_discounted_bills(
 'e8300000-0000-4000-8000-000000000001','e8300000-0000-4000-8000-000000000011','ustadz',
 '[]','e8300000-0000-4000-8000-000000000303')$$,'22023',NULL,'invalid role rejected');
SELECT is(create_tenant_discounted_bills(
 'e8300000-0000-4000-8000-000000000001','e8300000-0000-4000-8000-000000000011','admin',
 '[{"studentId":"e8300000-0000-4000-8000-000000000201","feeType":"SPP","period":"Uji","grossAmount":100000,"discountAmount":10000,"discountReason":"discount"}]',
 'e8300000-0000-4000-8000-000000000304')->>'skipped','1','existing bill skipped');
SELECT is((SELECT discount_amount::text FROM finance_bill_discounts WHERE tenant_id='e8300000-0000-4000-8000-000000000001'),'25000','existing discount unchanged');
SELECT * FROM finish();
ROLLBACK;
