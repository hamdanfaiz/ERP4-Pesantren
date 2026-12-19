BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO tenants(id,slug,name,status) VALUES
 ('a7600000-0000-4000-8000-000000000001','cashier-test','Loket Uji','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('a7600000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','cashier@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('a7600000-0000-4000-8000-000000000001','a7600000-0000-4000-8000-000000000011','cashier@example.invalid','Admin','admin','active');
INSERT INTO tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id) VALUES
 ('a7600000-0000-4000-8000-000000000001','academic_grade_level','TEST_VII','VII','Jenjang kelas tujuh untuk skenario pengujian.','active','07',
  'a7600000-0000-4000-8000-000000000011','a7600000-0000-4000-8000-000000000011');
INSERT INTO tenant_reference_items(tenant_id,domain,code,name,description,status,created_by_user_id,updated_by_user_id) VALUES
 ('a7600000-0000-4000-8000-000000000001','finance_fee_type','TEST_SPP','SPP','Jenis biaya pendidikan bulanan untuk skenario pengujian.',
  'active','a7600000-0000-4000-8000-000000000011','a7600000-0000-4000-8000-000000000011');
INSERT INTO candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('a7600000-0000-4000-8000-000000000101','a7600000-0000-4000-8000-000000000001','CASH-A','Uji A',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII'),
 ('a7600000-0000-4000-8000-000000000102','a7600000-0000-4000-8000-000000000001','CASH-B','Uji B',decode(repeat('ac',44),'hex'),decode(repeat('ce',32),'hex'),'VII');
INSERT INTO students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('a7600000-0000-4000-8000-000000000201','a7600000-0000-4000-8000-000000000001','a7600000-0000-4000-8000-000000000101','9876000001','Uji A','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active'),
 ('a7600000-0000-4000-8000-000000000202','a7600000-0000-4000-8000-000000000001','a7600000-0000-4000-8000-000000000102','9876000002','Uji B','L','VII',decode(repeat('35',44),'hex'),decode(repeat('57',32),'hex'),'Active');
INSERT INTO finance_bills(id,tenant_id,student_id,student_name,fee_type,period,amount,created_by_user_id) VALUES
 ('a7600000-0000-4000-8000-000000000301','a7600000-0000-4000-8000-000000000001','a7600000-0000-4000-8000-000000000201','Uji A','SPP','A',100,'a7600000-0000-4000-8000-000000000011'),
 ('a7600000-0000-4000-8000-000000000302','a7600000-0000-4000-8000-000000000001','a7600000-0000-4000-8000-000000000201','Uji A','SPP','B',150,'a7600000-0000-4000-8000-000000000011'),
 ('a7600000-0000-4000-8000-000000000303','a7600000-0000-4000-8000-000000000001','a7600000-0000-4000-8000-000000000202','Uji B','SPP','A',200,'a7600000-0000-4000-8000-000000000011');
CREATE FUNCTION pg_temp.cashier_error(expected text, statement text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected %',expected;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.cashier_error(text,text) TO service_role;
SET LOCAL ROLE service_role;
DO $$ DECLARE t uuid:='a7600000-0000-4000-8000-000000000001'; a uuid:='a7600000-0000-4000-8000-000000000011';
 b uuid:='a7600000-0000-4000-8000-000000000301'; c uuid:='a7600000-0000-4000-8000-000000000302';
 d uuid:='a7600000-0000-4000-8000-000000000303'; req uuid:=gen_random_uuid(); result jsonb;
BEGIN
  PERFORM pg_temp.cashier_error('23514',format('SELECT settle_tenant_finance_cashier(%L,%L,%L,ARRAY[%L,%L]::uuid[],400,300,gen_random_uuid())',t,a,'admin',b,d));
  PERFORM pg_temp.cashier_error('22023',format('SELECT settle_tenant_finance_cashier(%L,%L,%L,ARRAY[%L,%L]::uuid[],400,200,gen_random_uuid())',t,a,'admin',b,b));
  PERFORM pg_temp.cashier_error('23514',format('SELECT settle_tenant_finance_cashier(%L,%L,%L,ARRAY[%L,%L]::uuid[],400,249,gen_random_uuid())',t,a,'admin',b,c));
  PERFORM pg_temp.cashier_error('42501',format('SELECT settle_tenant_finance_cashier(%L,%L,%L,ARRAY[%L]::uuid[],100,100,gen_random_uuid())',t,a,'teacher',b));
  result:=settle_tenant_finance_cashier(t,a,'admin',ARRAY[b,c],300,250,req);
  IF (result->>'change')::numeric<>50 OR jsonb_array_length(result->'receipts')<>2 THEN RAISE EXCEPTION 'Result %',result; END IF;
  IF settle_tenant_finance_cashier(t,a,'admin',ARRAY[c,b],300,250,req)<>result THEN RAISE EXCEPTION 'Retry berbeda'; END IF;
  PERFORM pg_temp.cashier_error('23505',format('SELECT settle_tenant_finance_cashier(%L,%L,%L,ARRAY[%L,%L]::uuid[],301,250,%L)',t,a,'admin',b,c,req));
  PERFORM pg_temp.cashier_error('23514',format('SELECT settle_tenant_finance_cashier(%L,%L,%L,ARRAY[%L]::uuid[],100,100,gen_random_uuid())',t,a,'admin',b));
  IF (SELECT count(*) FROM finance_ledger WHERE tenant_id=t AND source_id IN (b,c))<>2 THEN RAISE EXCEPTION 'Ledger ganda'; END IF;
END $$;
RESET ROLE;
SELECT pass('Loket atomik, pembatasan peserta dan idempotensi');
SELECT * FROM finish();
ROLLBACK;
