BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO tenants(id,slug,name,status) VALUES
 ('e7150000-0000-4000-8000-000000000001','installment-test','Cicilan Uji','active'),
 ('e7150000-0000-4000-8000-000000000002','installment-other','Tenant Lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e7150000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','installment-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('e7150000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','installment-other@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('e7150000-0000-4000-8000-000000000001','e7150000-0000-4000-8000-000000000011','installment-admin@test.invalid','Admin Uji','admin','active'),
 ('e7150000-0000-4000-8000-000000000002','e7150000-0000-4000-8000-000000000012','installment-other@test.invalid','Admin Lain','admin','active');
INSERT INTO tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id)
 VALUES ('e7150000-0000-4000-8000-000000000001','academic_grade_level','INST_VII','VII','Jenjang uji cicilan.','active','07',
 'e7150000-0000-4000-8000-000000000011','e7150000-0000-4000-8000-000000000011');
INSERT INTO tenant_reference_items(tenant_id,domain,code,name,description,status,created_by_user_id,updated_by_user_id)
 VALUES ('e7150000-0000-4000-8000-000000000001','finance_fee_type','INST_SPP','SPP','Jenis biaya uji cicilan.','active',
 'e7150000-0000-4000-8000-000000000011','e7150000-0000-4000-8000-000000000011');
INSERT INTO candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('e7150000-0000-4000-8000-000000000101','e7150000-0000-4000-8000-000000000001','INST-A','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('e7150000-0000-4000-8000-000000000201','e7150000-0000-4000-8000-000000000001','e7150000-0000-4000-8000-000000000101','9876500001','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
INSERT INTO finance_bills(id,tenant_id,student_id,student_name,fee_type,period,amount,created_by_user_id) VALUES
 ('e7150000-0000-4000-8000-000000000301','e7150000-0000-4000-8000-000000000001','e7150000-0000-4000-8000-000000000201','Santri Uji','SPP','A',1000,'e7150000-0000-4000-8000-000000000011'),
 ('e7150000-0000-4000-8000-000000000302','e7150000-0000-4000-8000-000000000001','e7150000-0000-4000-8000-000000000201','Santri Uji','SPP','B',1000,'e7150000-0000-4000-8000-000000000011'),
 ('e7150000-0000-4000-8000-000000000303','e7150000-0000-4000-8000-000000000001','e7150000-0000-4000-8000-000000000201','Santri Uji','SPP','C',1000,'e7150000-0000-4000-8000-000000000011');
CREATE FUNCTION pg_temp.installment_error(expected text, statement text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected %',expected;
END $$;
DO $$ DECLARE t uuid:='e7150000-0000-4000-8000-000000000001'; a uuid:='e7150000-0000-4000-8000-000000000011';
 b uuid:='e7150000-0000-4000-8000-000000000301'; req uuid:=gen_random_uuid(); x jsonb;
BEGIN
  PERFORM pg_temp.installment_error('42501',format('SELECT record_finance_bill_installment(%L,%L,%L,%L,300,gen_random_uuid())',t,'e7150000-0000-4000-8000-000000000012','admin',b));
  PERFORM pg_temp.installment_error('22023',format('SELECT record_finance_bill_installment(%L,%L,%L,%L,0,gen_random_uuid())',t,a,'admin',b));
  PERFORM pg_temp.installment_error('23514',format('SELECT record_finance_bill_installment(%L,%L,%L,%L,1001,gen_random_uuid())',t,a,'admin',b));
  x:=record_finance_bill_installment(t,a,'admin',b,300,req);
  IF x->>'status'<>'partial' OR (x->>'remaining')::numeric<>700 THEN RAISE EXCEPTION 'Saldo salah'; END IF;
  IF record_finance_bill_installment(t,a,'admin',b,300,req)<>x THEN RAISE EXCEPTION 'Retry berbeda'; END IF;
  PERFORM pg_temp.installment_error('23505',format('SELECT record_finance_bill_installment(%L,%L,%L,%L,301,%L)',t,a,'admin',b,req));
  x:=record_finance_bill_installment(t,a,'admin',b,700,gen_random_uuid());
  IF x->>'status'<>'paid' OR (x->>'remaining')::numeric<>0 THEN RAISE EXCEPTION 'Pelunasan salah'; END IF;
  IF (SELECT count(*) FROM finance_ledger WHERE tenant_id=t AND source_type='bill' AND source_id=b)<>2
    OR (SELECT sum(amount) FROM finance_ledger WHERE tenant_id=t AND source_type='bill' AND source_id=b)<>1000
    OR (SELECT count(*) FROM finance_bill_installments WHERE tenant_id=t AND bill_id=b)<>2
    OR (SELECT last_payment_amount FROM finance_bills WHERE tenant_id=t AND id=b)<>700 THEN
    RAISE EXCEPTION 'Ledger cicilan tidak cocok'; END IF;
  IF jsonb_array_length(finance_bill_payment_history(t,a,'admin',b)->'rows')<>2 THEN
    RAISE EXCEPTION 'Riwayat tidak lengkap'; END IF;
  PERFORM record_finance_bill_installment(t,a,'admin','e7150000-0000-4000-8000-000000000302',250,gen_random_uuid());
  PERFORM review_tenant_finance_bill(t,a,'admin','e7150000-0000-4000-8000-000000000302','settle','Tunai Kasir',gen_random_uuid());
  IF (SELECT sum(amount) FROM finance_ledger WHERE tenant_id=t AND source_type='bill'
    AND source_id='e7150000-0000-4000-8000-000000000302')<>1000 THEN RAISE EXCEPTION 'Pelunasan lama tidak cocok'; END IF;
  PERFORM reserve_finance_gateway_intent(t,a,'admin','e7150000-0000-4000-8000-000000000303','bca','sandbox');
  PERFORM pg_temp.installment_error('55000',format('SELECT record_finance_bill_installment(%L,%L,%L,%L,100,gen_random_uuid())',
    t,a,'admin','e7150000-0000-4000-8000-000000000303'));
  PERFORM pg_temp.installment_error('P0002',format('SELECT finance_bill_payment_history(%L,%L,%L,%L)',
    'e7150000-0000-4000-8000-000000000002','e7150000-0000-4000-8000-000000000012','admin',b));
  IF has_function_privilege('authenticated','public.record_finance_bill_installment(uuid,uuid,text,uuid,numeric,uuid)','EXECUTE')
    OR has_table_privilege('authenticated','public.finance_bill_installments','SELECT') THEN RAISE EXCEPTION 'Akses langsung terbuka'; END IF;
END $$;
SELECT ok(true,'Cicilan, pelunasan, idempotensi dan isolasi akses');
SELECT * FROM finish();
ROLLBACK;
