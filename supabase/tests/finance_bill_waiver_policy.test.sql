-- Synthetic fixtures only, rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO tenants(id,slug,name,status,time_zone) VALUES
 ('e8400000-0000-4000-8000-000000000001','waiver-test','Waiver Test','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e8400000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','waiver-a@test.invalid','',now(),'{}','{}',now(),now()),
 ('e8400000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','waiver-b@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('e8400000-0000-4000-8000-000000000011','e8400000-0000-4000-8000-000000000001','waiver-a@test.invalid','Admin A','admin','active'),
 ('e8400000-0000-4000-8000-000000000012','e8400000-0000-4000-8000-000000000001','waiver-b@test.invalid','Admin B','admin','active');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('e8400000-0000-4000-8000-000000000101','e8400000-0000-4000-8000-000000000001','WAIVER-A','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('e8400000-0000-4000-8000-000000000201','e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000101','9840000001','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
INSERT INTO organization_units(id,tenant_id,code,name,unit_type,status,created_by_user_id,updated_by_user_id) VALUES
 ('e8400000-0000-4000-8000-000000000021','e8400000-0000-4000-8000-000000000001','WVR','Unit Uji','pesantren','active','e8400000-0000-4000-8000-000000000011','e8400000-0000-4000-8000-000000000011');
INSERT INTO finance_bills(id,tenant_id,student_id,student_name,fee_type,period,amount,created_by_user_id,organization_unit_id,payment_type) VALUES
 ('e8400000-0000-4000-8000-000000000301','e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000201','Santri Uji','SPP','A',100,'e8400000-0000-4000-8000-000000000011','e8400000-0000-4000-8000-000000000021','tuition'),
 ('e8400000-0000-4000-8000-000000000302','e8400000-0000-4000-8000-000000000001','e8400000-0000-4000-8000-000000000201','Santri Uji','SPP','B',100,'e8400000-0000-4000-8000-000000000011','e8400000-0000-4000-8000-000000000021','tuition');
CREATE FUNCTION pg_temp.expect_error(expected text, statement text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected error %',expected;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.expect_error(text,text) TO service_role;
SET LOCAL ROLE service_role;
DO $$ DECLARE t uuid:='e8400000-0000-4000-8000-000000000001'; a uuid:='e8400000-0000-4000-8000-000000000011';
  c uuid:='e8400000-0000-4000-8000-000000000012'; bill uuid:='e8400000-0000-4000-8000-000000000301';
  other uuid:='e8400000-0000-4000-8000-000000000302'; u uuid:='e8400000-0000-4000-8000-000000000021';
  linked uuid:='e8400000-0000-4000-8000-000000000303'; fee uuid; pol uuid; w uuid; ent uuid; asset uuid; income uuid;
  rule_id uuid; req uuid:=gen_random_uuid(); p jsonb; outp jsonb;
  v_business_date date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
  SELECT id INTO fee FROM public.tenant_reference_items WHERE tenant_id=t AND domain='finance_fee_type' AND name='SPP';
  p:=jsonb_build_object('action','create_policy','code','UJI','name','Beasiswa Uji','feeTypeId',fee,
    'startsOn',v_business_date-1,'endsOn',v_business_date+1);
  pol:=(public.finance_waiver_mutate(t,a,'admin',req,p)->>'id')::uuid;
  IF (public.finance_waiver_mutate(t,a,'admin',req,p)->>'id')::uuid<>pol THEN RAISE EXCEPTION 'Retry'; END IF;
  PERFORM pg_temp.expect_error('23505',format('SELECT public.finance_waiver_mutate(%L,%L,%L,%L,%L::jsonb)',t,a,'admin',req,p||'{"name":"Berbeda"}'));
  p:=jsonb_build_object('action','request','billId',bill,'policyId',pol,'reason','Beasiswa disetujui');
  w:=(public.finance_waiver_mutate(t,a,'admin',gen_random_uuid(),p)->>'id')::uuid;
  p:=jsonb_build_object('action','approve','id',w,'reason','Dokumen diperiksa');
  PERFORM pg_temp.expect_error('55000',format('SELECT public.finance_waiver_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',p));
  PERFORM public.finance_waiver_mutate(t,c,'admin',gen_random_uuid(),p);
  IF NOT EXISTS(SELECT 1 FROM public.finance_bills WHERE tenant_id=t AND id=bill AND status='waived' AND paid_amount=0 AND waived_at IS NOT NULL)
    OR EXISTS(SELECT 1 FROM public.finance_ledger WHERE tenant_id=t AND source_id=bill) THEN RAISE EXCEPTION 'Waiver posted cash'; END IF;
  PERFORM pg_temp.expect_error('23514',format('SELECT public.review_tenant_finance_bill(%L,%L,%L,%L,%L,%L,gen_random_uuid())',t,a,'admin',bill,'settle','Tunai'));
  PERFORM public.reserve_finance_gateway_intent(t,a,'admin',other,'bca','sandbox');
  p:=jsonb_build_object('action','request','billId',other,'policyId',pol,'reason','Uji gateway');
  PERFORM pg_temp.expect_error('23514',format('SELECT public.finance_waiver_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',p));
  PERFORM pg_temp.expect_error('42501',format('SELECT public.finance_waiver_snapshot(%L,%L,%L)',t,gen_random_uuid(),'admin'));
  outp:=public.get_tenant_dashboard_snapshot(t,a,false,false,true,now()-interval '1 day',now());
  IF outp->'finance'->>'openBillCount'<>'1' OR outp->'finance'->>'outstandingAmount'<>'100.00' THEN
    RAISE EXCEPTION 'Dashboard waiver totals: %',outp->'finance'; END IF;
  ent:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"WVR","name":"Uji"}')->>'id')::uuid;
  PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','link_unit','entityId',ent,'unitId',u));
  outp:=public.accounting_spp_reconciliation(t,a,'admin',ent,(now() AT TIME ZONE 'Asia/Jakarta')::date,0);
  IF (outp->>'operational')::numeric<>100 THEN RAISE EXCEPTION 'Reconciliation waiver balance: %',outp; END IF;
  PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',ent,
    'name','Uji','startsOn',make_date(extract(year FROM v_business_date)::int,1,1),'endsOn',make_date(extract(year FROM v_business_date)::int,12,31)));
  asset:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',ent,
    'code','101','name','Piutang','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  income:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',ent,
    'code','401','name','Pendapatan','kind','income','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  rule_id:=(public.accounting_spp_mutate_guarded(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_rule',
    'entityId',ent,'event','accrual','effectiveOn',v_business_date,'debitAccountId',asset,'creditAccountId',income,'rationale','Uji kebijakan'))->>'id')::uuid;
  PERFORM public.accounting_spp_mutate_guarded(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',ent,'id',rule_id));
  p:=jsonb_build_object('action','recognize_accrual','entityId',ent,'ruleId',rule_id,'sourceId',bill,
    'date',(now() AT TIME ZONE 'Asia/Jakarta')::date,'evidence','Uji sumber');
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_spp_recognize_accrual(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',p));
  INSERT INTO public.finance_bills(id,tenant_id,student_id,student_name,fee_type,period,amount,created_by_user_id,organization_unit_id,payment_type)
    VALUES(linked,t,'e8400000-0000-4000-8000-000000000201','Santri Uji','SPP','C',100,a,u,'tuition');
  PERFORM public.accounting_spp_recognize_accrual(t,a,'admin',gen_random_uuid(),p||jsonb_build_object('sourceId',linked));
  w:=(public.finance_waiver_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','request',
    'billId',linked,'policyId',pol,'reason','Uji hubungan')) ->>'id')::uuid;
  p:=jsonb_build_object('action','approve','id',w,'reason','Uji persetujuan');
  PERFORM pg_temp.expect_error('55000',format('SELECT public.finance_waiver_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,c,'admin',p));
END $$;
RESET ROLE;
SELECT ok(NOT has_function_privilege('authenticated','public.finance_waiver_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE')
  AND NOT has_table_privilege('authenticated','public.finance_bill_waivers','SELECT'),'Waiver access and transaction checks');
SELECT * FROM finish(true);
ROLLBACK;
