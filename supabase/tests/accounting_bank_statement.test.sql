-- Synthetic reconciliation diagnostics. All writes roll back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO tenants(id,slug,name,status) VALUES
 ('c8430000-0000-4000-8000-000000000001','bank-statement-test','Bank Statement Test','active'),
 ('c8430000-0000-4000-8000-000000000002','bank-statement-other','Other Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('c8430000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'bank-statement-'||n||'@example.invalid','',now(),'{}','{}',now(),now()
 FROM unnest(ARRAY['000000000011','000000000012','000000000021']) n;
INSERT INTO profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('c8430000-0000-4000-8000-000000000001','c8430000-0000-4000-8000-000000000011','bank-statement-000000000011@example.invalid','Maker','admin','active'),
 ('c8430000-0000-4000-8000-000000000001','c8430000-0000-4000-8000-000000000012','bank-statement-000000000012@example.invalid','Checker','admin','active'),
 ('c8430000-0000-4000-8000-000000000002','c8430000-0000-4000-8000-000000000021','bank-statement-000000000021@example.invalid','Other','admin','active');
CREATE FUNCTION pg_temp.expect_state(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE=expected THEN RETURN; END IF;
    RAISE;
  END;
  RAISE EXCEPTION 'Expected %',expected;
END $$;
DO $$
DECLARE t uuid:='c8430000-0000-4000-8000-000000000001'; a uuid:='c8430000-0000-4000-8000-000000000011';
  c uuid:='c8430000-0000-4000-8000-000000000012'; other_actor uuid:='c8430000-0000-4000-8000-000000000021';
  e uuid; cash uuid; income uuid; j uuid; rec uuid; d jsonb; p jsonb; item jsonb; n integer:=0;
BEGIN
  IF has_function_privilege('authenticated','public.accounting_bank_statement(uuid,uuid,text,uuid,uuid)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.accounting_bank_statement(uuid,uuid,text,uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected function privileges'; END IF;
  e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"TEST","name":"Uji"}')->>'id')::uuid;
  cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','110','name','Bank','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  income:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','410','name','Pendapatan','kind','income','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','2026','startsOn','2026-01-01','endsOn','2026-12-31'));
  FOR item IN SELECT value FROM jsonb_array_elements('[{"date":"2026-01-01","amount":"100"},{"date":"2026-02-02","amount":"50"},{"date":"2026-02-03","amount":"20"}]'::jsonb) LOOP
    n:=n+1;
    p:=jsonb_build_object('action','create_journal','entityId',e,'date',item->>'date','description','Uji',
      'lines',jsonb_build_array(jsonb_build_object('accountId',cash,'debit',item->>'amount','credit','0'),
        jsonb_build_object('accountId',income,'debit','0','credit',item->>'amount')));
    j:=(accounting_mutate(t,a,'admin',gen_random_uuid(),p)->>'id')::uuid;
    PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
    IF n=2 THEN
      rec:=(accounting_bank_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create','entityId',e,
        'accountId',cash,'reference','Februari','startsOn','2026-02-01','endsOn','2026-02-28','opening','105','closing','165',
        'lines',jsonb_build_array(jsonb_build_object('date','2026-02-02','description','Cocok','amount','50'),
          jsonb_build_object('date','2026-02-04','description','Belum cocok','amount','10'))))->>'id')::uuid;
      PERFORM accounting_bank_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','match','entityId',e,'id',rec,'lineNo',1,'journalId',j,'journalLine',1));
    END IF;
  END LOOP;
  d:=accounting_bank_statement(t,a,'admin',e,rec);
  IF d->>'bookOpening'<>'100' OR d->>'bookClosing'<>'170' OR d->>'bankUnmatched'<>'10'
    OR d->>'bookUnmatched'<>'20' OR d->>'adjustedBank'<>'185' OR d->>'adjustedBook'<>'180'
    OR d->>'difference'<>'5' OR d->>'bankUnmatchedCount'<>'1' OR d->>'bookUnmatchedCount'<>'1' THEN
    RAISE EXCEPTION 'Unexpected bank statement: %',d; END IF;
  PERFORM pg_temp.expect_state(format('SELECT accounting_bank_statement(%L,%L,%L,%L,%L)',t,other_actor,'admin',e,rec),'42501');
  PERFORM pg_temp.expect_state(format('SELECT accounting_bank_statement(%L,%L,%L,%L,%L)',
    'c8430000-0000-4000-8000-000000000002',other_actor,'admin',e,rec),'P0002');
END $$;
SELECT ok(true,'Bank statement balances, unmatched lines and tenant isolation verified');
SELECT * FROM finish();
ROLLBACK;
