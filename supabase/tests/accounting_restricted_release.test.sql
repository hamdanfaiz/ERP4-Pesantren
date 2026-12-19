BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('a7300000-0000-4000-8000-000000000001','release-test','Uji','active'),
 ('a7300000-0000-4000-8000-000000000002','release-other','Lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('a7300000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'release-'||n||'@example.invalid','',now(),'{}','{}',now(),now()
 FROM unnest(ARRAY['000000000011','000000000012','000000000021']) n;
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('a7300000-0000-4000-8000-000000000001','a7300000-0000-4000-8000-000000000011','release-000000000011@example.invalid','Pembuat','admin','active'),
 ('a7300000-0000-4000-8000-000000000001','a7300000-0000-4000-8000-000000000012','release-000000000012@example.invalid','Pemeriksa','admin','active'),
 ('a7300000-0000-4000-8000-000000000002','a7300000-0000-4000-8000-000000000021','release-000000000021@example.invalid','Lain','admin','active');
CREATE FUNCTION pg_temp.expect_state(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected %',expected;
END $$;
DO $$
DECLARE t uuid:='a7300000-0000-4000-8000-000000000001'; a uuid:='a7300000-0000-4000-8000-000000000011';
 c uuid:='a7300000-0000-4000-8000-000000000012'; other_a uuid:='a7300000-0000-4000-8000-000000000021';
 e uuid; ac uuid; f uuid; g uuid; j uuid; draft_j uuid; rid uuid; req uuid:=gen_random_uuid(); p jsonb; report jsonb; rev uuid;
BEGIN
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"REL","name":"Uji"}')->>'id')::uuid;
 ac:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,
   'code','310','name','Aset neto','kind','net_asset','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 f:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',e,
   'code','T','name','Terikat','restriction','external','terms','Uji'))->>'id')::uuid;
 g:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',e,
   'code','B','name','Bebas','restriction','unrestricted'))->>'id')::uuid;
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,
   'name','2027','startsOn','2027-01-01','endsOn','2027-12-31'));
 p:=jsonb_build_object('action','create_journal','entityId',e,'date','2027-02-01','kind','adjustment','description','Pelepasan uji',
   'lines',jsonb_build_array(jsonb_build_object('accountId',ac,'fundId',f,'debit','100','credit','0'),
     jsonb_build_object('accountId',ac,'fundId',g,'debit','0','credit','100')));
 draft_j:=(accounting_mutate(t,a,'admin',gen_random_uuid(),p)->>'id')::uuid;
 p:=jsonb_build_object('action','create','entityId',e,'journalId',draft_j,'evidence','Bukti uji');
 PERFORM pg_temp.expect_state(format('SELECT accounting_release_mutate(%L,%L,%L,%L,%L)',t,a,'admin',gen_random_uuid(),p),'55000');
 j:=draft_j;
 PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
 rid:=(accounting_release_mutate(t,a,'admin',req,p)->>'id')::uuid;
 IF (accounting_release_mutate(t,a,'admin',req,p)->>'id')::uuid<>rid THEN RAISE EXCEPTION 'Idempotency failed'; END IF;
 p:=jsonb_build_object('action','approve','entityId',e,'id',rid);
 PERFORM pg_temp.expect_state(format('SELECT accounting_release_mutate(%L,%L,%L,%L,%L)',t,a,'admin',gen_random_uuid(),p),'55000');
 PERFORM pg_temp.expect_state(format('SELECT accounting_release_report(%L,%L,%L,%L,%L,%L)',t,other_a,'admin',e,'2027-01-01','2027-12-31'),'42501');
 PERFORM accounting_release_mutate(t,c,'admin',gen_random_uuid(),p);
 report:=accounting_release_report(t,a,'admin',e,'2027-02-01','2027-02-28');
 IF jsonb_array_length(report->'entries')<>1 OR report->'entries'->0->>'amount'<>'100'
   OR report->'entries'->0->>'status'<>'approved' THEN RAISE EXCEPTION 'Approved report invalid'; END IF;
 rev:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','reverse_journal','entityId',e,
   'id',j,'date','2027-03-01','description','Koreksi uji'))->>'id')::uuid;
 PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',rev));
 report:=accounting_release_report(t,a,'admin',e,'2027-03-01','2027-03-31');
 IF jsonb_array_length(report->'entries')<>1 OR report->'entries'->0->>'reversal_date'<>'2027-03-01' THEN
   RAISE EXCEPTION 'Reversal date missing'; END IF;
END $$;
SELECT ok(true,'Approved disclosures preserve posted journals and track reversals by date');
SELECT ok(NOT has_function_privilege('authenticated','public.accounting_release_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE'),
 'Client cannot mutate disclosure directly');
SELECT * FROM finish();
ROLLBACK;
