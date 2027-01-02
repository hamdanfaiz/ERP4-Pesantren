-- Synthetic only; all fixtures and postings are rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO tenants(id,slug,name,status,time_zone) VALUES
 ('e8400000-0000-4000-8000-000000000001','gateway-test','Gateway Test','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('e8400000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gateway-test@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e8400000-0000-4000-8000-000000000011','e8400000-0000-4000-8000-000000000001','gateway-test@example.invalid','Admin Uji','admin','active','{"finance":true}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('e8400000-0000-4000-8000-000000000101','e8400000-0000-4000-8000-000000000001','GATE-A','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('e8400000-0000-4000-8000-000000000201','e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000101','9830000002','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
SELECT ok(NOT has_function_privilege('authenticated','public.reserve_finance_gateway_intent(uuid,uuid,text,uuid,text,text)','EXECUTE'),'browser cannot reserve');
SELECT ok(NOT has_function_privilege('anon','public.apply_finance_gateway_status(text,numeric,text,text,text,text,text)','EXECUTE'),'anonymous cannot settle');
SELECT ok(NOT has_function_privilege('authenticated','public.claim_finance_gateway_checks(uuid,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.finish_finance_gateway_check(text,uuid,text,numeric,text,text,text,text)','EXECUTE'),'browser cannot run reconciliation');
SELECT ok(EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.finance_gateway_intents'::regclass
  AND confrelid='public.finance_bills'::regclass AND conname='finance_gateway_intents_tenant_bill_fkey'
  AND cardinality(conkey)=2),'bill relation includes tenant');
SELECT ok(EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.finance_gateway_intents'::regclass
  AND confrelid='public.profiles'::regclass AND conname='finance_gateway_intents_tenant_actor_fkey'
  AND cardinality(conkey)=2),'actor relation includes tenant');
DO $$ BEGIN
  PERFORM create_tenant_discounted_bills('e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000011','admin',
    '[{"studentId":"e8400000-0000-4000-8000-000000000201","feeType":"SPP","period":"Gateway","grossAmount":100000,"discountAmount":10000,"discountReason":"discount"}]',
    'e8400000-0000-4000-8000-000000000301');
END $$;
CREATE TEMP TABLE gateway_test_ids AS SELECT id AS bill FROM finance_bills WHERE tenant_id='e8400000-0000-4000-8000-000000000001';
CREATE TEMP TABLE gateway_test_intents(env text, payload jsonb);
GRANT ALL ON gateway_test_ids, gateway_test_intents TO service_role;
SET LOCAL ROLE service_role;
INSERT INTO gateway_test_intents SELECT 'sandbox',reserve_finance_gateway_intent(
 'e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000011','admin',bill,'bca','sandbox') FROM gateway_test_ids;
SELECT is((SELECT reserve_finance_gateway_intent(
 'e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000011','admin',bill,'bca','sandbox')->>'order_id' FROM gateway_test_ids),
 (SELECT payload->>'order_id' FROM gateway_test_intents WHERE env='sandbox'),'reservation is idempotent');
SELECT throws_ok(format('SELECT reserve_finance_gateway_intent(%L,%L,%L,%L,%L,%L)',
 'e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000011','ustadz',(SELECT bill FROM gateway_test_ids),'bca','sandbox'),
 '22023',NULL,'invalid role rejected');
SELECT throws_ok(format('SELECT apply_finance_gateway_status(%L,1,%L,%L,%L,NULL,NULL)',
 (SELECT payload->>'order_id' FROM gateway_test_intents WHERE env='sandbox'),'bca','sandbox','settled'),
 '23514',NULL,'amount mismatch rejected');
DO $$ BEGIN
  PERFORM apply_finance_gateway_status((SELECT payload->>'order_id' FROM gateway_test_intents WHERE env='sandbox'),90000,'bca','sandbox','settled','12345678','test');
END $$;
SELECT is((SELECT status FROM finance_bills WHERE id=(SELECT bill FROM gateway_test_ids))::text,'unpaid','sandbox does not settle bill');
INSERT INTO gateway_test_intents SELECT 'retry',reserve_finance_gateway_intent(
 'e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000011','admin',bill,'bca','sandbox') FROM gateway_test_ids;
CREATE TEMP TABLE gateway_test_checks AS SELECT * FROM claim_finance_gateway_checks('e8400000-0000-4000-8000-000000000001','sandbox');
SELECT is((SELECT count(*)::int FROM gateway_test_checks),1,'one due order claimed');
SELECT is((SELECT count(*)::int FROM claim_finance_gateway_checks('e8400000-0000-4000-8000-000000000001','sandbox')),0,'active lease excludes other workers');
SELECT ok(NOT finish_finance_gateway_check((SELECT order_id FROM gateway_test_checks),gen_random_uuid(),NULL,90000,'bca','sandbox',NULL,NULL),'stale lease rejected');
SELECT ok(finish_finance_gateway_check((SELECT order_id FROM gateway_test_checks),(SELECT lease FROM gateway_test_checks),NULL,90000,'bca','sandbox',NULL,NULL),'failed provider check released');
SELECT is((SELECT check_failures FROM finance_gateway_intents WHERE order_id=(SELECT order_id FROM gateway_test_checks)),1,'failure persisted');
SELECT is((SELECT count(*)::int FROM claim_finance_gateway_checks('e8400000-0000-4000-8000-000000000001','sandbox')),0,'backoff prevents immediate retry');
RESET ROLE;
UPDATE finance_gateway_intents SET next_check_at=now()-interval '1 minute' WHERE order_id=(SELECT order_id FROM gateway_test_checks);
SET LOCAL ROLE service_role;
TRUNCATE gateway_test_checks;
INSERT INTO gateway_test_checks SELECT * FROM claim_finance_gateway_checks('e8400000-0000-4000-8000-000000000001','sandbox');
SELECT throws_ok(format('SELECT finish_finance_gateway_check(%L,%L,%L,1,%L,%L,NULL,NULL)',
  (SELECT order_id FROM gateway_test_checks),(SELECT lease FROM gateway_test_checks),'settled','bca','sandbox'),
  '23514',NULL,'mismatched amount rejected');
SELECT ok(finish_finance_gateway_check((SELECT order_id FROM gateway_test_checks),(SELECT lease FROM gateway_test_checks),'settled',90000,'bca','sandbox','12345678','test'),'verified sandbox status applied');
SELECT ok(NOT finish_finance_gateway_check((SELECT order_id FROM gateway_test_checks),(SELECT lease FROM gateway_test_checks),'settled',90000,'bca','sandbox',NULL,NULL),'lease cannot be reused');
SELECT is((SELECT status FROM finance_bills WHERE id=(SELECT bill FROM gateway_test_ids))::text,'unpaid','reconciliation sandbox does not post');
INSERT INTO gateway_test_intents SELECT 'production',reserve_finance_gateway_intent(
 'e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000011','admin',bill,'bca','production') FROM gateway_test_ids;
TRUNCATE gateway_test_checks;
INSERT INTO gateway_test_checks SELECT * FROM claim_finance_gateway_checks('e8400000-0000-4000-8000-000000000001','production');
SELECT ok(finish_finance_gateway_check((SELECT order_id FROM gateway_test_checks),(SELECT lease FROM gateway_test_checks),'settled',90000,'bca','production','12345678','test'),'reconciliation posts verified production settlement');
DO $$ BEGIN
  PERFORM apply_finance_gateway_status((SELECT payload->>'order_id' FROM gateway_test_intents WHERE env='production'),90000,'bca','production','settled','12345678','test');
  PERFORM apply_finance_gateway_status((SELECT payload->>'order_id' FROM gateway_test_intents WHERE env='production'),90000,'bca','production','settled','12345678','test');
END $$;
SELECT is((SELECT status FROM finance_bills WHERE id=(SELECT bill FROM gateway_test_ids))::text,'paid','production settlement posts bill');
SELECT is((SELECT count(*)::int FROM finance_ledger WHERE source_type='bill' AND source_id=(SELECT bill FROM gateway_test_ids)),1,'duplicate notification posts once');
RESET ROLE;
DO $$ BEGIN
  PERFORM create_tenant_discounted_bills('e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000011','admin',
    '[{"studentId":"e8400000-0000-4000-8000-000000000201","feeType":"SPP","period":"Gateway Permata","grossAmount":100000,"discountAmount":10000,"discountReason":"discount"}]',
    'e8400000-0000-4000-8000-000000000302');
END $$;
CREATE TEMP TABLE permata_bill AS SELECT id AS bill FROM finance_bills WHERE tenant_id='e8400000-0000-4000-8000-000000000001'
  AND id NOT IN (SELECT bill FROM gateway_test_ids);
GRANT ALL ON permata_bill TO service_role;
SET LOCAL ROLE service_role;
INSERT INTO gateway_test_intents SELECT 'permata',reserve_finance_gateway_intent(
 'e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000011','admin',bill,'permata','sandbox') FROM permata_bill;
SELECT is((SELECT payload->>'bank' FROM gateway_test_intents WHERE env='permata'),'permata','Permata reservation accepted');
SELECT is((SELECT reserve_finance_gateway_intent('e8400000-0000-4000-8000-000000000001',
 'e8400000-0000-4000-8000-000000000011','admin',bill,'permata','sandbox')->>'order_id' FROM permata_bill),
 (SELECT payload->>'order_id' FROM gateway_test_intents WHERE env='permata'),'Permata reservation is idempotent');
SELECT is((SELECT apply_finance_gateway_status(payload->>'order_id',90000,'permata','sandbox','pending','850003072869607','permata-test')->>'virtual_account'
 FROM gateway_test_intents WHERE env='permata'),'850003072869607','Permata VA stored');
SELECT ok(NOT has_function_privilege('authenticated','public.reserve_finance_xendit_bsi_intent(uuid,uuid,text,uuid,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.claim_finance_xendit_creation(text)','EXECUTE'),
  'browser roles cannot create or claim Xendit payments');
DO $$ BEGIN
  PERFORM create_tenant_discounted_bills('e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000011','admin',
    '[{"studentId":"e8400000-0000-4000-8000-000000000201","feeType":"SPP","period":"Gateway Xendit","grossAmount":100000,"discountAmount":10000,"discountReason":"discount"}]',
    'e8400000-0000-4000-8000-000000000303');
END $$;
CREATE TEMP TABLE xendit_bill AS SELECT id AS bill FROM finance_bills WHERE tenant_id='e8400000-0000-4000-8000-000000000001'
  AND id NOT IN (SELECT bill FROM gateway_test_ids UNION SELECT bill FROM permata_bill);
GRANT ALL ON xendit_bill TO service_role;
INSERT INTO gateway_test_intents SELECT 'xendit-sandbox',reserve_finance_xendit_bsi_intent(
 'e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000011','admin',bill,'sandbox') FROM xendit_bill;
SELECT is((SELECT payload->>'provider' FROM gateway_test_intents WHERE env='xendit-sandbox'),'xendit','Xendit provider reserved');
SELECT is((SELECT payload->>'bank' FROM gateway_test_intents WHERE env='xendit-sandbox'),'bsi','BSI Virtual Account reserved');
SELECT is((SELECT reserve_finance_xendit_bsi_intent('e8400000-0000-4000-8000-000000000001',
 'e8400000-0000-4000-8000-000000000011','admin',bill,'sandbox')->>'order_id' FROM xendit_bill),
 (SELECT payload->>'order_id' FROM gateway_test_intents WHERE env='xendit-sandbox'),'Xendit reservation is idempotent');
CREATE TEMP TABLE xendit_lease AS SELECT claim_finance_xendit_creation(payload->>'order_id') AS lease
  FROM gateway_test_intents WHERE env='xendit-sandbox';
SELECT ok((SELECT lease IS NOT NULL FROM xendit_lease),'only one Xendit creator gets a lease');
SELECT is(claim_finance_xendit_creation((SELECT payload->>'order_id' FROM gateway_test_intents WHERE env='xendit-sandbox'))::text,
  NULL::text,'concurrent Xendit creation is blocked');
SELECT ok(release_finance_xendit_creation((SELECT payload->>'order_id' FROM gateway_test_intents WHERE env='xendit-sandbox'),
  (SELECT lease FROM xendit_lease)),'failed Xendit create releases its lease');
TRUNCATE xendit_lease;
INSERT INTO xendit_lease SELECT claim_finance_xendit_creation(payload->>'order_id') FROM gateway_test_intents WHERE env='xendit-sandbox';
SELECT ok((SELECT lease IS NOT NULL FROM xendit_lease),'released Xendit creation can be retried');
SELECT is((SELECT apply_finance_gateway_status(payload->>'order_id',90000,'bsi','sandbox','pending','934712345678','pr-test-12345678')->>'state'
  FROM gateway_test_intents WHERE env='xendit-sandbox'),'pending','verified sandbox Xendit status is saved');
SELECT is((SELECT status FROM finance_bills WHERE id=(SELECT bill FROM xendit_bill))::text,'unpaid','sandbox Xendit does not settle bill');
-- The earlier failed creation attempt put this intent on backoff. Make the
-- reconciliation fixture due explicitly so these assertions test claiming,
-- lease exclusivity, and successful reconciliation rather than the backoff.
UPDATE finance_gateway_intents SET next_check_at=clock_timestamp()-interval '1 minute'
  WHERE order_id=(SELECT payload->>'order_id' FROM gateway_test_intents WHERE env='xendit-sandbox');
CREATE TEMP TABLE xendit_checks AS SELECT * FROM claim_finance_xendit_checks('e8400000-0000-4000-8000-000000000001','sandbox');
SELECT is((SELECT count(*)::int FROM xendit_checks),1,'a pending Xendit payment gets a reconciliation lease');
SELECT is((SELECT count(*)::int FROM claim_finance_xendit_checks('e8400000-0000-4000-8000-000000000001','sandbox')),0,
  'an active Xendit lease excludes other workers');
SELECT ok(NOT finish_finance_xendit_check((SELECT order_id FROM xendit_checks),gen_random_uuid(),'pending',90000,'sandbox',
  '934712345678','pr-test-12345678'),'stale Xendit reconciliation lease is rejected');
SELECT ok(finish_finance_xendit_check((SELECT order_id FROM xendit_checks),(SELECT lease FROM xendit_checks),'pending',90000,
  'sandbox','934712345678','pr-test-12345678'),'verified Xendit status is applied');
SELECT is((SELECT check_failures FROM finance_gateway_intents WHERE order_id=(SELECT order_id FROM xendit_checks)),0,
  'successful Xendit reconciliation clears retry failures');
INSERT INTO gateway_test_intents SELECT 'xendit-production',reserve_finance_xendit_bsi_intent(
 'e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000011','admin',bill,'production') FROM xendit_bill;
SELECT is((SELECT apply_finance_gateway_status(payload->>'order_id',90000,'bsi','production','settled','934712345679','pr-test-abcdefgh')->>'state'
  FROM gateway_test_intents WHERE env='xendit-production'),'settled','verified production Xendit settlement uses finance posting');
SELECT is((SELECT status FROM finance_bills WHERE id=(SELECT bill FROM xendit_bill))::text,'paid','production Xendit settlement posts bill');
SELECT is((SELECT count(*)::int FROM finance_ledger WHERE source_type='bill' AND source_id=(SELECT bill FROM xendit_bill)),1,
  'production Xendit settlement posts once to the existing ledger');
SELECT is((SELECT count(*)::int FROM claim_finance_gateway_checks('e8400000-0000-4000-8000-000000000001','sandbox') c
  JOIN finance_gateway_intents i ON i.order_id=c.order_id WHERE i.provider='xendit'),0,'Midtrans reconciliation never claims Xendit intents');
SELECT * FROM finish();
ROLLBACK;
