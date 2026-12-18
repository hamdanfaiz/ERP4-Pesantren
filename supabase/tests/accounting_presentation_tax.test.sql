BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('c1000000-0000-4000-8000-000000000001','accounting-tax-test','Uji pajak','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('c1000000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','tax-maker@test.invalid','',now(),'{}','{}',now(),now()),
 ('c1000000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','tax-checker@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000011','tax-maker@test.invalid','Maker','admin','active'),
 ('c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000012','tax-checker@test.invalid','Checker','admin','active');
DO $$
DECLARE t uuid:='c1000000-0000-4000-8000-000000000001'; a uuid:='c1000000-0000-4000-8000-000000000011';
  b uuid:='c1000000-0000-4000-8000-000000000012'; e uuid; cash uuid; income uuid; tax uuid; per uuid;
  j uuid; s uuid; rule uuid; entry_id uuid; pol uuid; outp jsonb; measure uuid; rev uuid; v uuid;
BEGIN
  e:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"T","name":"Uji"}')->>'id')::uuid;
  cash:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,
    'code','1','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  income:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,
    'code','4','name','Penghasilan','kind','income','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  tax:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,
    'code','2','name','Utang pajak','kind','liability','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  per:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,
    'name','2026','startsOn','2026-01-01','endsOn','2026-12-31'))->>'id')::uuid;
  j:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
    'date','2026-06-01','description','Pajak','lines',jsonb_build_array(
    jsonb_build_object('accountId',cash,'debit','25','credit','0'),
    jsonb_build_object('accountId',tax,'debit','0','credit','25'))))->>'id')::uuid;
  PERFORM public.accounting_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
  outp:=public.accounting_ledger_report(t,a,'admin',e,cash,per,0);
  IF outp->>'count'<>'1' OR outp->>'closing'<>'25' OR outp->'rows'->0->>'balance'<>'25' THEN
    RAISE EXCEPTION 'Ledger balance mismatch'; END IF;
  rule:=(public.accounting_tax_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_rule','entityId',e,
    'taxType','pph23','direction','payable','name','Uji pajak','legalBasis','Dasar uji','startsOn','2026-01-01'))->>'id')::uuid;
  PERFORM public.accounting_tax_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',e,'id',rule));
  entry_id:=(public.accounting_tax_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_entry','entityId',e,
    'ruleId',rule,'date','2026-06-01','journalId',j,'lineNo',2,'baseAmount','1000','taxAmount','25','evidence','Bukti uji'))->>'id')::uuid;
  PERFORM public.accounting_tax_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve_entry','entityId',e,'id',entry_id));
  s:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
    'date','2026-06-02','description','Pelunasan','lines',jsonb_build_array(
    jsonb_build_object('accountId',tax,'debit','25','credit','0'),
    jsonb_build_object('accountId',cash,'debit','0','credit','25'))))->>'id')::uuid;
  PERFORM public.accounting_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',s));
  PERFORM public.accounting_tax_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','settle','entityId',e,
    'id',entry_id,'journalId',s,'lineNo',1,'evidence','Setoran uji'));
  outp:=public.accounting_tax_report(t,a,'admin',e,'2026-01-01','2026-12-31',0);
  IF outp->'entries'->0->>'outstanding' <> '0' THEN RAISE EXCEPTION 'Tax settlement mismatch'; END IF;
  outp:=public.accounting_tax_reconciliation(t,a,'admin',e,'2026-06-01','2026-06-01');
  IF outp->'rows'->0->>'added' IS DISTINCT FROM '25' OR outp->'rows'->0->>'settled' IS DISTINCT FROM '0'
    OR outp->'rows'->0->>'closing' IS DISTINCT FROM '25' THEN RAISE EXCEPTION 'Tax cutoff mismatch'; END IF;
  outp:=public.accounting_tax_reconciliation(t,a,'admin',e,'2026-06-02','2026-06-30');
  IF outp->'rows'->0->>'opening' IS DISTINCT FROM '25' OR outp->'rows'->0->>'settled' IS DISTINCT FROM '25'
    OR outp->'rows'->0->>'closing' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'Tax roll-forward mismatch'; END IF;
  j:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
    'date','2026-07-01','description','Pajak koreksi','lines',jsonb_build_array(
    jsonb_build_object('accountId',cash,'debit','30','credit','0'),
    jsonb_build_object('accountId',tax,'debit','0','credit','30'))))->>'id')::uuid;
  PERFORM public.accounting_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
  entry_id:=(public.accounting_tax_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_entry','entityId',e,
    'ruleId',rule,'date','2026-07-01','journalId',j,'lineNo',2,'baseAmount','1200','taxAmount','30','evidence','Bukti koreksi'))->>'id')::uuid;
  PERFORM public.accounting_tax_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve_entry','entityId',e,'id',entry_id));
  rev:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','reverse_journal',
    'entityId',e,'id',j,'date','2026-07-05','description','Pembalik pajak'))->>'id')::uuid;
  PERFORM public.accounting_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',rev));
  v:=(public.accounting_tax_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','request_void','entityId',e,
    'id',entry_id,'journalId',rev,'lineNo',2,'reason','Koreksi uji'))->>'id')::uuid;
  PERFORM public.accounting_tax_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve_void','entityId',e,'id',v));
  outp:=public.accounting_tax_reconciliation(t,a,'admin',e,'2026-07-01','2026-07-04');
  IF outp->'rows'->0->>'closing' IS DISTINCT FROM '30' THEN RAISE EXCEPTION 'Tax correction cutoff mismatch'; END IF;
  outp:=public.accounting_tax_reconciliation(t,a,'admin',e,'2026-07-05','2026-07-31');
  IF outp->'rows'->0->>'opening' IS DISTINCT FROM '30' OR outp->'rows'->0->>'corrected' IS DISTINCT FROM '30'
    OR outp->'rows'->0->>'closing' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'Tax correction roll-forward mismatch'; END IF;
  BEGIN
    PERFORM public.accounting_tax_reconciliation(t,a,'admin',e,'2025-01-01','2027-01-01');
    RAISE EXCEPTION 'Tax period limit missing';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  IF has_function_privilege('authenticated','public.accounting_tax_reconciliation(uuid,uuid,text,uuid,date,date)','EXECUTE') THEN
    RAISE EXCEPTION 'Tax reconciliation exposed'; END IF;
  pol:=(public.accounting_presentation_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create',
    'entityId',e,'name','Uji penyajian','rationale','Dasar uji','mappings',jsonb_build_array(
    jsonb_build_object('accountId',income,'category','operating'))))->>'id')::uuid;
  PERFORM public.accounting_presentation_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',pol));
  PERFORM public.accounting_presentation_report(t,a,'admin',e,pol,per,NULL);
  PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','close_period','entityId',e,'id',per,'reason','Tutup uji'));
  measure:=(public.accounting_management_measure_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create',
    'entityId',e,'periodId',per,'policyId',pol,'base','operating','name','Ukuran uji','explanation','Manfaat dan perhitungan uji',
    'items',jsonb_build_array(jsonb_build_object('label','Penyesuaian','line','Penghasilan','reason','Alasan uji','amount','5','tax','1','nci','0'))))->>'id')::uuid;
  PERFORM public.accounting_management_measure_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',measure));
  outp:=public.accounting_management_measures(t,a,'admin',e);
  IF outp->'measures'->0->'snapshot'->>'measureAmount'<>'5' THEN RAISE EXCEPTION 'Management measure mismatch'; END IF;
  IF has_function_privilege('authenticated','public.accounting_tax_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE')
    OR has_table_privilege('anon','public.accounting_tax_entries','SELECT') THEN RAISE EXCEPTION 'Tax access exposed'; END IF;
END $$;
SELECT pass('Tax register, posting reconciliation, presentation and access controls');
SELECT * FROM finish();
ROLLBACK;
