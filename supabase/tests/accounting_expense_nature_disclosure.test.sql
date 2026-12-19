BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('c1000000-0000-4000-8000-000000000001','accounting-nature-test','Uji pengungkapan','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('c1000000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','nature-maker@test.invalid','',now(),'{}','{}',now(),now()),
 ('c1000000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','nature-checker@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000011','nature-maker@test.invalid','Maker','admin','active'),
 ('c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000012','nature-checker@test.invalid','Checker','admin','active');
DO $$
DECLARE t uuid:='c1000000-0000-4000-8000-000000000001'; a uuid:='c1000000-0000-4000-8000-000000000011';
 b uuid:='c1000000-0000-4000-8000-000000000012'; e uuid; cash uuid; exp uuid; exp2 uuid; per uuid; prev uuid;
 pol uuid; j uuid; note uuid; stale uuid; cc uuid; req uuid:=gen_random_uuid(); cfg jsonb; p jsonb; snap jsonb; result jsonb;
BEGIN
 e:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"T","name":"Uji"}')->>'id')::uuid;
 cash:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,
   'code','1','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 exp:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,
   'code','5','name','Penyusutan','kind','expense','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 exp2:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,
   'code','6','name','Pegawai','kind','expense','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 cc:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_dimension','entityId',e,
   'dimensionKind','cost_center','code','CC','name','Administrasi'))->>'id')::uuid;
 prev:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,
   'name','2025','startsOn','2025-01-01','endsOn','2025-12-31'))->>'id')::uuid;
 per:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,
   'name','2026','startsOn','2026-01-01','endsOn','2026-12-31'))->>'id')::uuid;
 j:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
   'date','2026-06-01','description','Beban uji','lines',jsonb_build_array(
    jsonb_build_object('accountId',exp,'costCenterId',cc,'debit','100','credit','0'),
    jsonb_build_object('accountId',exp2,'debit','50','credit','0'),
    jsonb_build_object('accountId',cash,'debit','0','credit','150'))))->>'id')::uuid;
 PERFORM public.accounting_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
 j:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
   'date','2025-06-01','description','Beban pembanding','lines',jsonb_build_array(
    jsonb_build_object('accountId',exp,'debit','40','credit','0'),
    jsonb_build_object('accountId',cash,'debit','0','credit','40'))))->>'id')::uuid;
 PERFORM public.accounting_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
 pol:=(public.accounting_presentation_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create',
   'entityId',e,'name','Uji','rationale','Dasar uji','mappings',jsonb_build_array(
    jsonb_build_object('accountId',exp,'category','operating'),jsonb_build_object('accountId',exp2,'category','operating'))))->>'id')::uuid;
 PERFORM public.accounting_presentation_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',pol));
 PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','close_period','entityId',e,'id',prev,'reason','Uji'));
 PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','close_period','entityId',e,'id',per,'reason','Uji'));
 cfg:=jsonb_build_object('explanation','Beban menurut sifat dan fungsi','mappings',jsonb_build_array(
   jsonb_build_object('accountId',exp,'nature','depreciation','mode','function','line','Administrasi'),
   jsonb_build_object('accountId',exp2,'nature','employee_benefits','mode','nature','line','Pegawai'),
   jsonb_build_object('accountId',exp,'costCenterId',cc,'nature','amortisation','mode','function','line','Administrasi')),
   'supplements',jsonb_build_array(jsonb_build_object('nature','depreciation','period','current','amount','25','evidence','Register aset')));
 snap:=public.accounting_expense_nature_source(t,a,'admin',e,pol,per,prev,cfg);
 IF snap->'current'->>'unmapped' IS DISTINCT FROM '0' OR jsonb_array_length(snap->'current'->'rows')<>2
   OR snap->'previous'->>'unmapped' IS DISTINCT FROM '0' OR snap->'supplements'->0->>'amount'<>'25' THEN
   RAISE EXCEPTION 'Expense disclosure mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(snap->'current'->'rows') x WHERE x->>'nature'='amortisation' AND x->>'amount'='100')
   OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(snap->'previous'->'rows') x WHERE x->>'nature'='depreciation' AND x->>'amount'='40') THEN
   RAISE EXCEPTION 'Cost center override or comparison mismatch'; END IF;
 p:=jsonb_build_object('action','create','entityId',e,'policyId',pol,'periodId',per,'previousId',prev,'configuration',cfg);
 result:=public.accounting_expense_nature_mutate(t,a,'admin',req,p); note:=(result->>'id')::uuid;
 IF (public.accounting_expense_nature_mutate(t,a,'admin',req,p)->>'alreadyApplied')<>'true' THEN RAISE EXCEPTION 'Idempotency failed'; END IF;
 BEGIN
   PERFORM public.accounting_expense_nature_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',note));
   RAISE EXCEPTION 'Self approval allowed';
 EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
 BEGIN
   PERFORM public.accounting_expense_nature_mutate(t,a,'admin',gen_random_uuid(),p||jsonb_build_object('configuration',
     cfg||jsonb_build_object('mappings',jsonb_build_array(jsonb_build_object('accountId',exp,'nature','depreciation','mode','nature','line','Beban')))));
   RAISE EXCEPTION 'Incomplete mapping accepted';
 EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
 PERFORM public.accounting_expense_nature_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',note));
 IF (public.accounting_expense_nature_list(t,a,'admin',e)->'notes'->0->>'approved_by')::uuid IS DISTINCT FROM b THEN
   RAISE EXCEPTION 'Approval not saved'; END IF;
 stale:=(public.accounting_expense_nature_mutate(t,a,'admin',gen_random_uuid(),p)->>'id')::uuid;
 PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','reopen_period','entityId',e,'id',per,'reason','Koreksi uji'));
 j:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
   'date','2026-06-02','description','Koreksi uji','lines',jsonb_build_array(
    jsonb_build_object('accountId',exp2,'debit','10','credit','0'),
    jsonb_build_object('accountId',cash,'debit','0','credit','10'))))->>'id')::uuid;
 PERFORM public.accounting_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
 PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','close_period','entityId',e,'id',per,'reason','Tutup uji'));
 BEGIN
   PERFORM public.accounting_expense_nature_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',stale));
   RAISE EXCEPTION 'Stale disclosure approved';
 EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
 IF has_function_privilege('authenticated','public.accounting_expense_nature_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE')
   OR has_table_privilege('anon','public.accounting_expense_nature_notes','SELECT') THEN RAISE EXCEPTION 'Disclosure access exposed'; END IF;
END $$;
SELECT pass('Expense disclosure mapping, approval, idempotency and access');
SELECT * FROM finish();
ROLLBACK;
