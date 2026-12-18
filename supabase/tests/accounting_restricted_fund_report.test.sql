-- Synthetic fund accountability and isolation checks, rolled back in full.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO tenants(id,slug,name,status) VALUES
 ('d8430000-0000-4000-8000-000000000001','fund-report-test','Dana Uji','active'),
 ('d8430000-0000-4000-8000-000000000002','fund-report-other','Dana Lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('d8430000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'fund-report-'||n||'@example.invalid','',now(),'{}','{}',now(),now()
 FROM unnest(ARRAY['000000000011','000000000012','000000000021']) n;
INSERT INTO profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('d8430000-0000-4000-8000-000000000001','d8430000-0000-4000-8000-000000000011','fund-report-000000000011@example.invalid','Maker','admin','active'),
 ('d8430000-0000-4000-8000-000000000001','d8430000-0000-4000-8000-000000000012','fund-report-000000000012@example.invalid','Checker','admin','active'),
 ('d8430000-0000-4000-8000-000000000002','d8430000-0000-4000-8000-000000000021','fund-report-000000000021@example.invalid','Other','admin','active');
CREATE FUNCTION pg_temp.expect_state(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected %',expected;
END $$;
DO $$
DECLARE t uuid:='d8430000-0000-4000-8000-000000000001'; a uuid:='d8430000-0000-4000-8000-000000000011';
  c uuid:='d8430000-0000-4000-8000-000000000012'; other_a uuid:='d8430000-0000-4000-8000-000000000021';
  e uuid; cash uuid; expense uuid; fund uuid; legacy uuid; rule uuid; journal uuid; d jsonb; x jsonb; item jsonb;
BEGIN
  IF has_function_privilege('authenticated','public.accounting_restricted_fund_report(uuid,uuid,text,uuid,date)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.accounting_restricted_fund_report(uuid,uuid,text,uuid,date)','EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected report privileges'; END IF;
  e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"TEST","name":"Uji"}')->>'id')::uuid;
  cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','110','name','Bank','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  expense:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','510','name','Beban','kind','expense','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  fund:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',e,'code','BOS','name','Bantuan uji','restriction','external','terms','Bukti uji'))->>'id')::uuid;
  legacy:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',e,'code','OLD','name','Riwayat','restriction','unrestricted'))->>'id')::uuid;
  PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','2026','startsOn','2026-01-01','endsOn','2026-12-31'));
  rule:=(accounting_fund_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_rule','entityId',e,'fundId',fund,
    'accountId',expense,'startsOn','2026-01-01','endsOn','2026-12-31','ceiling','300','evidence','Dokumen uji'))->>'id')::uuid;
  PERFORM accounting_fund_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',e,'id',rule));
  FOR item IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
    jsonb_build_object('date','2026-01-05','amount','100','fund',fund),
    jsonb_build_object('date','2026-02-05','amount','50','fund',fund),
    jsonb_build_object('date','2026-01-06','amount','25','fund',legacy))) LOOP
    journal:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
      'date',item->>'date','description','Uji','lines',jsonb_build_array(
        jsonb_build_object('accountId',expense,'fundId',item->>'fund','debit',item->>'amount','credit','0'),
        jsonb_build_object('accountId',cash,'debit','0','credit',item->>'amount'))))->>'id')::uuid;
    PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',journal));
  END LOOP;
  -- A historical unrestricted fund later classified as restricted has no approved rule.
  UPDATE accounting_funds SET restriction='external',terms='Klasifikasi uji' WHERE id=legacy;
  d:=accounting_restricted_fund_report(t,a,'admin',e,'2026-01-31');
  SELECT value INTO x FROM jsonb_array_elements(d->'rows') WHERE value->>'rule_id'=rule::text;
  IF jsonb_array_length(d->'rows')<>2 OR x->>'spent'<>'100' OR x->>'remaining'<>'200' THEN
    RAISE EXCEPTION 'Incorrect cutoff or remaining: %',d; END IF;
  SELECT value INTO x FROM jsonb_array_elements(d->'rows') WHERE value->>'fund_code'='OLD';
  IF x->>'rule_id' IS NOT NULL OR x->>'spent'<>'25' OR x->>'remaining' IS NOT NULL THEN
    RAISE EXCEPTION 'Unmapped historical expense must remain visible: %',d; END IF;
  d:=accounting_restricted_fund_report(t,a,'admin',e,'2026-02-28');
  SELECT value INTO x FROM jsonb_array_elements(d->'rows') WHERE value->>'rule_id'=rule::text;
  IF x->>'spent'<>'150' OR x->>'remaining'<>'150' THEN RAISE EXCEPTION 'Incorrect cumulative amount'; END IF;
  PERFORM pg_temp.expect_state(format('SELECT accounting_restricted_fund_report(%L,%L,%L,%L,%L)',t,other_a,'admin',e,'2026-01-31'),'42501');
  PERFORM pg_temp.expect_state(format('SELECT accounting_restricted_fund_report(%L,%L,%L,%L,%L)',
    'd8430000-0000-4000-8000-000000000002',other_a,'admin',e,'2026-01-31'),'P0002');
END $$;
SELECT ok(true,'Restricted fund cutoff, unmapped history and isolation verified');
SELECT * FROM finish();
ROLLBACK;
