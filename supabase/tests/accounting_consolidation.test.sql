-- All consolidation snapshots and source journals are synthetic and rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO tenants(id,slug,name,status) VALUES
 ('f8430000-0000-4000-8000-000000000001','consolidation-test','Konsolidasi Uji','active'),
 ('f8430000-0000-4000-8000-000000000002','consolidation-other','Lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('f8430000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'consolidation-'||n||'@example.invalid','',now(),'{}','{}',now(),now()
 FROM unnest(ARRAY['000000000011','000000000012','000000000021']) n;
INSERT INTO profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('f8430000-0000-4000-8000-000000000001','f8430000-0000-4000-8000-000000000011','consolidation-000000000011@example.invalid','Maker','admin','active'),
 ('f8430000-0000-4000-8000-000000000001','f8430000-0000-4000-8000-000000000012','consolidation-000000000012@example.invalid','Checker','admin','active'),
 ('f8430000-0000-4000-8000-000000000002','f8430000-0000-4000-8000-000000000021','consolidation-000000000021@example.invalid','Other','admin','active');
CREATE FUNCTION pg_temp.expect_state(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected %',expected;
END $$;
DO $$
DECLARE t uuid:='f8430000-0000-4000-8000-000000000001'; a uuid:='f8430000-0000-4000-8000-000000000011';
  c uuid:='f8430000-0000-4000-8000-000000000012'; other_a uuid:='f8430000-0000-4000-8000-000000000021';
  parent uuid; child uuid; pc uuid; pi uuid; cc uuid; ci uuid; j uuid; run uuid; draft uuid; cfg jsonb; p jsonb; d jsonb; x jsonb; item jsonb;
BEGIN
  IF has_function_privilege('authenticated','public.accounting_consolidation_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE')
    OR has_function_privilege('service_role','public.accounting_consolidation_calculate(uuid,uuid,jsonb)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.accounting_consolidation_read(uuid,uuid,text,uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected privileges'; END IF;
  parent:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"P","name":"Induk"}')->>'id')::uuid;
  child:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"C","name":"Anggota"}')->>'id')::uuid;
  FOR item IN SELECT value FROM jsonb_array_elements(jsonb_build_array(parent,child)) LOOP
    PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',item#>>'{}',
      'name','2026','startsOn','2026-01-01','endsOn','2026-12-31'));
  END LOOP;
  pc:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',parent,'code','110','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  pi:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',parent,'code','410','name','Pendapatan','kind','income','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  cc:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',child,'code','111','name','Kas anggota','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  ci:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',child,'code','411','name','Pendapatan anggota','kind','income','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  FOR item IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
    jsonb_build_object('entity',parent,'cash',pc,'income',pi,'date','2026-01-01','amount','100'),
    jsonb_build_object('entity',child,'cash',cc,'income',ci,'date','2026-01-02','amount','50'),
    jsonb_build_object('entity',child,'cash',cc,'income',ci,'date','2026-02-02','amount','20'))) LOOP
    j:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',item->>'entity',
      'date',item->>'date','description','Uji','lines',jsonb_build_array(
        jsonb_build_object('accountId',item->>'cash','debit',item->>'amount','credit','0'),
        jsonb_build_object('accountId',item->>'income','debit','0','credit',item->>'amount'))))->>'id')::uuid;
    PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',item->>'entity','id',j));
  END LOOP;
  cfg:=jsonb_build_object('members',jsonb_build_array(parent,child),'starts_on','2026-02-01','ends_on','2026-02-28',
    'mappings',jsonb_build_array(jsonb_build_object('entity_id',child,'account_id',cc,'target_id',pc),
      jsonb_build_object('entity_id',child,'account_id',ci,'target_id',pi)),
    'adjustments',jsonb_build_array(
      jsonb_build_object('account_id',pc,'phase','opening','debit','0','credit','10','evidence','Eliminasi awal'),
      jsonb_build_object('account_id',pi,'phase','opening','debit','10','credit','0','evidence','Eliminasi awal'),
      jsonb_build_object('account_id',pc,'phase','movement','debit','0','credit','5','evidence','Eliminasi mutasi'),
      jsonb_build_object('account_id',pi,'phase','movement','debit','5','credit','0','evidence','Eliminasi mutasi')));
  PERFORM pg_temp.expect_state(format('SELECT accounting_consolidation_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',
    jsonb_build_object('action','create','entity_id',parent,'title','Uji','config',jsonb_set(cfg,'{mappings}','[]'))),'55000');
  PERFORM pg_temp.expect_state(format('SELECT accounting_consolidation_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',
    jsonb_build_object('action','create','entity_id',parent,'title','Uji','config',jsonb_set(cfg,'{adjustments,0,credit}','"9"'))),'23514');
  PERFORM pg_temp.expect_state(format('SELECT accounting_consolidation_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',
    jsonb_build_object('action','create','entity_id',parent,'title','Uji','config',jsonb_set(cfg,'{adjustments}','[]'))),'22023');
  draft:=(accounting_consolidation_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create','entity_id',parent,
    'title','Tanpa eliminasi','config',jsonb_set(jsonb_set(cfg,'{adjustments}','[]'),'{no_adjustments_confirmed}','true')))->>'id')::uuid;
  p:=jsonb_build_object('action','create','entity_id',parent,'title','Gabungan Uji','config',cfg);
  run:=(accounting_consolidation_mutate(t,a,'admin',gen_random_uuid(),p)->>'id')::uuid;
  d:=accounting_consolidation_read(t,a,'admin',parent,run);
  SELECT value INTO x FROM jsonb_array_elements(d->'snapshot'->'rows') WHERE value->>'account_id'=pc::text;
  IF x->>'opening'<>'140' OR x->>'debit'<>'20' OR x->>'credit'<>'5' OR x->>'closing'<>'155'
    OR NOT (d->>'current_source')::boolean THEN RAISE EXCEPTION 'Incorrect consolidated balance: %',d; END IF;
  PERFORM pg_temp.expect_state(format('SELECT accounting_consolidation_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',
    jsonb_build_object('action','approve','entity_id',parent,'id',run)),'55000');
  PERFORM accounting_consolidation_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entity_id',parent,'id',run));
  d:=accounting_consolidation_read(t,a,'admin',parent,run);
  IF d->>'status'<>'approved' THEN RAISE EXCEPTION 'Approval failed'; END IF;
  PERFORM pg_temp.expect_state(format('SELECT accounting_consolidation_read(%L,%L,%L,%L,%L)',t,other_a,'admin',parent,run),'42501');
  PERFORM pg_temp.expect_state(format('SELECT accounting_consolidation_read(%L,%L,%L,%L,%L)',
    'f8430000-0000-4000-8000-000000000002',other_a,'admin',parent,run),'P0002');
  j:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',child,'date','2026-02-03','description','Perubahan',
    'lines',jsonb_build_array(jsonb_build_object('accountId',cc,'debit','1','credit','0'),jsonb_build_object('accountId',ci,'debit','0','credit','1'))))->>'id')::uuid;
  PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',child,'id',j));
  d:=accounting_consolidation_read(t,a,'admin',parent,run);
  IF (d->>'current_source')::boolean OR d->>'status'<>'approved' THEN RAISE EXCEPTION 'Changed source must be flagged'; END IF;
  PERFORM pg_temp.expect_state(format('SELECT accounting_consolidation_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,c,'admin',
    jsonb_build_object('action','approve','entity_id',parent,'id',draft)),'55000');
  PERFORM accounting_consolidation_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','discard','entity_id',parent,'id',draft));
END $$;
SELECT ok(true,'Consolidation mapping, balanced eliminations, approval, stale source and isolation verified');
SELECT * FROM finish();
ROLLBACK;
