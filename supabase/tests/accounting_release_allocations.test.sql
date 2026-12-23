BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('a7400000-0000-4000-8000-000000000001','release-allocation-test','Uji','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('a7400000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'allocation-'||n||'@example.invalid','',now(),'{}','{}',now(),now() FROM unnest(ARRAY['000000000011','000000000012']) n;
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('a7400000-0000-4000-8000-000000000001','a7400000-0000-4000-8000-000000000011','allocation-000000000011@example.invalid','Pembuat','admin','active'),
 ('a7400000-0000-4000-8000-000000000001','a7400000-0000-4000-8000-000000000012','allocation-000000000012@example.invalid','Pemeriksa','admin','active');
CREATE FUNCTION pg_temp.expect_state(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected %',expected;
END $$;
DO $$
DECLARE t uuid:='a7400000-0000-4000-8000-000000000001'; a uuid:='a7400000-0000-4000-8000-000000000011';
 c uuid:='a7400000-0000-4000-8000-000000000012'; e uuid; ac uuid; f uuid; g uuid; j uuid; first_id uuid; second_id uuid; p jsonb; r jsonb;
 ids uuid[]:='{}'; i integer; page1 jsonb; page2 jsonb; changed jsonb;
BEGIN
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"ALL","name":"Uji"}')->>'id')::uuid;
 ac:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,
   'code','310','name','Aset neto','kind','net_asset','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 f:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',e,
   'code','T','name','Terikat','restriction','external','terms','Uji'))->>'id')::uuid;
 g:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',e,
   'code','B','name','Bebas','restriction','unrestricted'))->>'id')::uuid;
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,
   'name','2027','startsOn','2027-01-01','endsOn','2027-12-31'));
 j:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
   'date','2027-02-01','kind','adjustment','description','Jurnal majemuk','lines',jsonb_build_array(
   jsonb_build_object('accountId',ac,'fundId',f,'debit','100','credit','0'),
   jsonb_build_object('accountId',ac,'fundId',f,'debit','50','credit','0'),
   jsonb_build_object('accountId',ac,'fundId',g,'debit','0','credit','70'),
   jsonb_build_object('accountId',ac,'fundId',g,'debit','0','credit','80'))))->>'id')::uuid;
 PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
 p:=jsonb_build_object('action','create','entityId',e,'journalId',j,'debitLine',1,'creditLine',3,'amount','60','evidence','Bukti uji');
 first_id:=(accounting_release_mutate(t,a,'admin',gen_random_uuid(),p)->>'id')::uuid;
 PERFORM accounting_release_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',first_id));
 PERFORM pg_temp.expect_state(format('SELECT accounting_release_mutate(%L,%L,%L,%L,%L)',t,a,'admin',gen_random_uuid(),
   p||'{"creditLine":4,"amount":"41"}'::jsonb),'55000');
 PERFORM pg_temp.expect_state(format('SELECT accounting_release_mutate(%L,%L,%L,%L,%L)',t,a,'admin',gen_random_uuid(),
   p||'{"debitLine":2,"amount":"11"}'::jsonb),'55000');
 second_id:=(accounting_release_mutate(t,a,'admin',gen_random_uuid(),p||'{"creditLine":4,"amount":"40"}'::jsonb)->>'id')::uuid;
 r:=accounting_release_report(t,a,'admin',e,'2027-01-01','2027-12-31');
 IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r->'allocation_candidates') x
   WHERE x->>'debit_line_no'='2' AND x->>'credit_line_no'='4' AND x->>'amount'='40') THEN
   RAISE EXCEPTION 'Remaining capacity incorrect: %',r; END IF;
 PERFORM accounting_release_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','discard','entityId',e,'id',second_id));
 r:=accounting_release_report(t,a,'admin',e,'2027-01-01','2027-12-31');
 IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r->'allocation_candidates') x
   WHERE x->>'debit_line_no'='2' AND x->>'credit_line_no'='4' AND x->>'amount'='50') THEN
   RAISE EXCEPTION 'Discard did not release capacity'; END IF;
 -- Exercise both independent collections across a page boundary.
 FOR i IN 1..201 LOOP
   j:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
     'date','2027-02-02','kind','adjustment','description','Jurnal uji halaman','lines',jsonb_build_array(
       jsonb_build_object('accountId',ac,'fundId',f,'debit','10','credit','0'),
       jsonb_build_object('accountId',ac,'fundId',g,'debit','0','credit','10'))))->>'id')::uuid;
   PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
   ids:=array_append(ids,j);
 END LOOP;
 page1:=accounting_release_report_page(t,a,'admin',e,'2027-01-01','2027-12-31',0);
 page2:=accounting_release_report_page(t,a,'admin',e,'2027-01-01','2027-12-31',200);
 IF jsonb_array_length(page1->'allocation_candidates')<>200 OR page2->>'nextOffset' IS NOT NULL
   OR page1->>'revision'<>page2->>'revision'
   OR (SELECT count(DISTINCT (x->>'journal_id',x->>'debit_line_no',x->>'credit_line_no')) FROM jsonb_array_elements(
     (page1->'allocation_candidates')||(page2->'allocation_candidates')) x)<>(page1->>'allocationsCount')::integer THEN
   RAISE EXCEPTION 'Allocation pages incomplete or duplicated'; END IF;
 FOREACH j IN ARRAY ids LOOP
   PERFORM accounting_release_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create','entityId',e,
     'journalId',j,'debitLine',1,'creditLine',2,'amount','1','evidence','Bukti uji'));
 END LOOP;
 changed:=accounting_release_report_page(t,a,'admin',e,'2027-01-01','2027-12-31',0);
 page2:=accounting_release_report_page(t,a,'admin',e,'2027-01-01','2027-12-31',200);
 IF changed->>'revision'=page1->>'revision' OR changed->>'revision'<>page2->>'revision'
   OR jsonb_array_length(changed->'entries')<>200
   OR (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements((changed->'entries')||(page2->'entries')) x)
      <>(changed->>'entriesCount')::integer THEN RAISE EXCEPTION 'Disclosure pages or revision incorrect'; END IF;
 PERFORM pg_temp.expect_state(format('SELECT accounting_release_report_page(%L,%L,%L,%L,%L,%L,1)',
   t,a,'admin',e,'2027-01-01','2027-12-31'),'22023');
 PERFORM pg_temp.expect_state(format('SELECT accounting_release_report_page(%L,%L,%L,%L,%L,%L,0)',
   t,'a7400000-0000-4000-8000-000000000099','admin',e,'2027-01-01','2027-12-31'),'42501');
END $$;
SELECT ok(true,'Partial allocations respect both line capacities and discard releases capacity');
SELECT ok(NOT has_function_privilege('authenticated','public.accounting_release_line_source(uuid,uuid,uuid,integer,integer,numeric)','EXECUTE'),
 'Client cannot call source directly');
SELECT * FROM finish();
ROLLBACK;
