-- Synthetic, transactional accounting lifecycle and isolation checks.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(1);

INSERT INTO public.tenants (id,slug,name,status) VALUES
 ('a1000000-0000-4000-8000-000000000001','accounting-test-a','Accounting A','active'),
 ('b1000000-0000-4000-8000-000000000001','accounting-test-b','Accounting B','active');
INSERT INTO auth.users (id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('a1000000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','accounting-a@test.invalid','',now(),'{}','{}',now(),now()),
 ('a1000000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','accounting-checker@test.invalid','',now(),'{}','{}',now(),now()),
 ('b1000000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','accounting-b@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles (tenant_id,user_id,email,display_name,role,status) VALUES
 ('a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000011','accounting-a@test.invalid','Maker','admin','active'),
 ('a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000012','accounting-checker@test.invalid','Checker','admin','active'),
 ('b1000000-0000-4000-8000-000000000001','b1000000-0000-4000-8000-000000000011','accounting-b@test.invalid','Other','admin','active');

CREATE FUNCTION pg_temp.expect_error(expected text, statement text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE = expected THEN RETURN; END IF;
    RAISE EXCEPTION 'Expected SQLSTATE %, got %: %', expected, SQLSTATE, SQLERRM;
  END;
  RAISE EXCEPTION 'Expected SQLSTATE %, statement succeeded', expected;
END $$;

DO $$
DECLARE
  t uuid := 'a1000000-0000-4000-8000-000000000001';
  other_t uuid := 'b1000000-0000-4000-8000-000000000001';
  maker uuid := 'a1000000-0000-4000-8000-000000000011';
  checker uuid := 'a1000000-0000-4000-8000-000000000012';
  other_actor uuid := 'b1000000-0000-4000-8000-000000000011';
  ent uuid; cash uuid; revenue uuid; period uuid; journal uuid; reverse_id uuid; rule_id uuid; template_id uuid; emkm_template uuid; report_id uuid; bank_id uuid;
  dim_j uuid; dim_rev uuid;
  fund_id uuid; campaign_id uuid := gen_random_uuid(); donation_id uuid := gen_random_uuid(); donation_rule uuid; donation_journal uuid; req uuid := gen_random_uuid();
  payload jsonb; result jsonb; snapshot jsonb;
  supplier_id uuid; other_supplier_id uuid; purchase_request_id uuid := gen_random_uuid(); purchase_order_id uuid := gen_random_uuid();
  payable_id uuid; invoice_journal uuid; payment_journal uuid; reversal_journal uuid;
  liability uuid; expense uuid; extra_journal uuid;
  facility uuid := gen_random_uuid(); asset_account uuid; accumulated uuid; asset_id uuid; basis uuid; depreciation uuid; disposal uuid;
  unit_id_test uuid := gen_random_uuid(); plan_id_test uuid := gen_random_uuid(); line_id_test uuid := gen_random_uuid(); mapping_id uuid;
  fund_rule uuid; fund_journal uuid;
  category_id uuid := gen_random_uuid(); expense_id uuid := gen_random_uuid(); ledger_id uuid := gen_random_uuid(); expense_rule uuid;
  inventory_account uuid; inventory_item uuid := gen_random_uuid(); movement uuid := gen_random_uuid(); issue uuid := gen_random_uuid();
  kitchen_category_id uuid;
BEGIN
  IF has_table_privilege('authenticated','public.accounting_journals','SELECT')
    OR has_table_privilege('anon','public.accounting_journal_lines','SELECT')
    OR has_function_privilege('authenticated','public.accounting_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','public.accounting_payable_procurement_orders(uuid,uuid,text,uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.accounting_payable_create_from_purchase(uuid,uuid,text,uuid,jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','public.accounting_lock_period_scope()','EXECUTE')
    OR has_function_privilege('anon','public.accounting_guard_period_change()','EXECUTE') THEN
    RAISE EXCEPTION 'Direct client access must be denied'; END IF;
  payload := '{"action":"create_entity","code":"YAY","name":"Yayasan Uji"}';
  result := public.accounting_mutate(t,maker,'admin',req,payload);
  ent := (result->>'id')::uuid;
  IF NOT (public.accounting_mutate(t,maker,'admin',req,payload)->>'alreadyApplied')::boolean THEN
    RAISE EXCEPTION 'Retry must be idempotent'; END IF;
  PERFORM pg_temp.expect_error('23505',format('SELECT public.accounting_mutate(%L,%L,%L,%L,%L::jsonb)',t,maker,'admin',req,'{"action":"create_entity","code":"OTHER","name":"Other"}'));
  PERFORM pg_temp.expect_error('42501',format('SELECT public.accounting_snapshot(%L,%L,%L,NULL,NULL)',t,other_actor,'admin'));
  PERFORM pg_temp.expect_error('P0002',format('SELECT public.accounting_snapshot(%L,%L,%L,%L,NULL)',other_t,other_actor,'admin',ent));
  result := public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',ent,'code','1101','name','Kas','kind','asset','normalSide','debit','postingAllowed',true));
  cash := (result->>'id')::uuid;
  result := public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',ent,'code','4101','name','Pendapatan','kind','income','normalSide','credit','postingAllowed',true));
  revenue := (result->>'id')::uuid;
  result := public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',ent,'name','2026','startsOn','2026-01-01','endsOn','2026-12-31'));
  period := (result->>'id')::uuid;
  PERFORM pg_temp.expect_error('55000',format('UPDATE public.accounting_periods SET ends_on = %L WHERE id = %L','2027-01-01',period));
  PERFORM pg_temp.expect_error('23514',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_build_object('action','create_period','entityId',ent,'name','Overlap','startsOn','2026-12-01','endsOn','2027-01-31')));
  payload := jsonb_build_object('action','create_journal','entityId',ent,'date','2026-11-01','description','SPP uji',
    'lines',jsonb_build_array(jsonb_build_object('accountId',cash,'debit','1500000','credit','0'),
                              jsonb_build_object('accountId',revenue,'debit','0','credit','1500000')));
  result := public.accounting_mutate(t,maker,'admin',gen_random_uuid(),payload);
  journal := (result->>'id')::uuid;
  PERFORM pg_temp.expect_error('55000',format('UPDATE public.accounting_periods SET status = %L WHERE id = %L','closed',period));
  PERFORM pg_temp.expect_error('23514',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_set(payload,'{lines,1,credit}','"1400000"')));
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_build_object('action','post_journal','entityId',ent,'id',journal)));
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_build_object('action','close_period','entityId',ent,'id',period,'reason','Tutup uji')));
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',journal));
  PERFORM pg_temp.expect_error('55000',format('UPDATE public.accounting_journals SET description=%L WHERE id=%L','Diubah',journal));
  PERFORM pg_temp.expect_error('55000',format('DELETE FROM public.accounting_journal_lines WHERE journal_id=%L',journal));
  snapshot := public.accounting_snapshot(t,maker,'admin',ent,period);
  IF jsonb_array_length(snapshot->'trialBalance') <> 2 THEN RAISE EXCEPTION 'Trial balance must contain two accounts'; END IF;
  result := public.accounting_account_ledger(t,maker,'admin',ent,cash,period,0);
  IF jsonb_array_length(result->'rows') <> 1 THEN RAISE EXCEPTION 'Ledger must contain posted line'; END IF;
  result := public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','reverse_journal','entityId',ent,'id',journal,'date','2026-11-02','description','Koreksi uji'));
  reverse_id := (result->>'id')::uuid;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',reverse_id));
  -- Analytical dimensions survive posting and reversal and cannot cross entities.
  DECLARE cc uuid; pr uuid; foreign_ent uuid;
  BEGIN
    cc := (public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
      'action','create_dimension','entityId',ent,'dimensionKind','cost_center','code','CC','name','Pusat biaya'))->>'id')::uuid;
    pr := (public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
      'action','create_dimension','entityId',ent,'dimensionKind','project','code','PR','name','Proyek'))->>'id')::uuid;
    payload := jsonb_build_object('action','create_journal','entityId',ent,'date','2026-11-03','description','Dimensi uji',
      'lines',jsonb_build_array(jsonb_build_object('accountId',cash,'debit','100','credit','0','costCenterId',cc,'projectId',pr),
        jsonb_build_object('accountId',revenue,'debit','0','credit','100','costCenterId',cc,'projectId',pr)));
    dim_j := (public.accounting_mutate(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
    PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',dim_j));
    result := public.accounting_dimension_report(t,maker,'admin',ent,period,cc,pr,0);
    IF (result->>'count')::integer <> 2 OR result->>'revision' IS NULL THEN RAISE EXCEPTION 'Dimension report incomplete'; END IF;
    dim_rev := (public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
      'action','reverse_journal','entityId',ent,'id',dim_j,'date','2026-11-04','description','Pembalik dimensi'))->>'id')::uuid;
    IF EXISTS (SELECT 1 FROM public.accounting_journal_lines WHERE journal_id=dim_rev AND
      (cost_center_id IS DISTINCT FROM cc OR project_id IS DISTINCT FROM pr)) THEN RAISE EXCEPTION 'Reversal lost dimensions'; END IF;
    PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',dim_rev));
    foreign_ent := (public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
      'action','create_entity','code','DIM-OTHER','name','Entitas lain'))->>'id')::uuid;
    PERFORM pg_temp.expect_error('22023',format('SELECT public.accounting_dimension_report(%L,%L,%L,%L,NULL,%L,NULL,0)',t,maker,'admin',foreign_ent,cc));
    PERFORM pg_temp.expect_error('23503',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
      jsonb_set(payload,'{lines,0,projectId}',to_jsonb(gen_random_uuid()::text),true)));
    IF has_table_privilege('authenticated','public.accounting_cost_centers','SELECT')
      OR has_function_privilege('authenticated','public.accounting_dimension_report(uuid,uuid,text,uuid,uuid,uuid,uuid,integer)','EXECUTE') THEN
      RAISE EXCEPTION 'Direct dimension access must be denied'; END IF;
  END;
  fund_id := (public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',ent,
    'code','D','name','Dana uji','restriction','external','terms','Tujuan uji'))->>'id')::uuid;
  INSERT INTO public.donation_campaigns(id,tenant_id,title,fund_type,target_amount,client_request_id,created_by,updated_by)
    VALUES(campaign_id,t,'Kampanye uji','education',100,gen_random_uuid(),maker,maker);
  INSERT INTO public.donations(id,tenant_id,campaign_id,donor_name_snapshot,amount,fund_type,payment_method,received_at,
    receipt_number,client_request_id,created_by) VALUES(donation_id,t,campaign_id,'Donatur uji',100,'education','cash',
    '2026-11-03 08:00:00+07','UJI-001',gen_random_uuid(),maker);
  donation_rule := (public.accounting_donation_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
    'action','create_rule','entityId',ent,'campaignId',campaign_id,'paymentMethod','cash','effectiveOn','2026-01-01',
    'debitAccountId',cash,'creditAccountId',revenue,'fundId',fund_id,'rationale','Kebijakan uji')))->>'id';
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_donation_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_build_object('action','approve_rule','entityId',ent,'id',donation_rule)));
  PERFORM public.accounting_donation_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',ent,'id',donation_rule));
  payload := jsonb_build_object('action','create_journal','entityId',ent,'ruleId',donation_rule,'sourceId',donation_id);
  donation_journal := (public.accounting_donation_mutate(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
  PERFORM pg_temp.expect_error('23505',format('SELECT public.accounting_donation_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',payload));
  UPDATE public.donations SET amount=101 WHERE tenant_id=t AND id=donation_id;
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,checker,'admin',
    jsonb_build_object('action','post_journal','entityId',ent,'id',donation_journal)));
  UPDATE public.donations SET amount=100 WHERE tenant_id=t AND id=donation_id;
  -- Exercise successful source validation without affecting later balances.
  BEGIN
    PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object(
      'action','post_journal','entityId',ent,'id',donation_journal));
    RAISE EXCEPTION USING ERRCODE='PZ001', MESSAGE='Rollback successful posting test';
  EXCEPTION WHEN SQLSTATE 'PZ001' THEN NULL;
  END;
  PERFORM public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','discard_journal','entityId',ent,'id',donation_journal));
  PERFORM public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','close_period','entityId',ent,'id',period,'reason','Tutup uji'));
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',payload));
  PERFORM public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','reopen_period','entityId',ent,'id',period,'reason','Koreksi uji'));
  result := public.accounting_spp_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
    'action','create_rule','entityId',ent,'event','accrual','effectiveOn','2026-01-01',
    'debitAccountId',cash,'creditAccountId',revenue,'rationale','Kebijakan uji'));
  rule_id := (result->>'id')::uuid;
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_spp_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_build_object('action','approve_rule','entityId',ent,'id',rule_id)));
  PERFORM public.accounting_spp_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',ent,'id',rule_id));
  PERFORM pg_temp.expect_error('55000',format('UPDATE public.accounting_spp_rules SET rationale=%L WHERE id=%L','Diubah',rule_id));
  result := public.accounting_report_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
    'action','create_template','entityId',ent,'name','Laporan uji','mappings',jsonb_build_array(
      jsonb_build_object('accountId',cash,'section','asset','label','Kas','isCash',true),
      jsonb_build_object('accountId',revenue,'section','income_without','label','Pendapatan'))));
  template_id := (result->>'id')::uuid;
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_report_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_build_object('action','approve_template','entityId',ent,'id',template_id)));
  PERFORM public.accounting_report_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','approve_template','entityId',ent,'id',template_id));
  PERFORM pg_temp.expect_error('55000',format('UPDATE public.accounting_report_mappings SET label=%L WHERE template_id=%L','Diubah',template_id));
  snapshot := public.accounting_report_preview(t,maker,'admin',ent,template_id,period,NULL,NULL);
  IF (snapshot->>'untaggedCash')::integer <> 4 THEN RAISE EXCEPTION 'Cash classification required'; END IF;
  PERFORM public.accounting_report_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','tag_cashflow','entityId',ent,
    'journalId',journal,'lineNo',1,'category','operating','reason','Penerimaan uji'));
  PERFORM public.accounting_report_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','tag_cashflow','entityId',ent,
    'journalId',reverse_id,'lineNo',1,'category','operating','reason','Koreksi uji'));
  PERFORM public.accounting_report_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','tag_cashflow','entityId',ent,
    'journalId',dim_j,'lineNo',1,'category','operating','reason','Dimensi uji'));
  PERFORM public.accounting_report_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','tag_cashflow','entityId',ent,
    'journalId',dim_rev,'lineNo',1,'category','operating','reason','Pembalik dimensi uji'));
  snapshot := public.accounting_report_preview(t,maker,'admin',ent,template_id,period,NULL,NULL);
  IF NOT (snapshot->>'balanced')::boolean OR NOT (snapshot->>'cashReconciled')::boolean OR (snapshot->>'untaggedCash')::integer<>0 THEN
    RAISE EXCEPTION 'Report reconciliation invalid: %',snapshot; END IF;
  IF jsonb_array_length(snapshot->'monthlyActivity')<>12 OR
    (SELECT sum((x->>'income')::numeric) FROM jsonb_array_elements(snapshot->'monthlyActivity') x) IS DISTINCT FROM (snapshot->>'periodIncome')::numeric OR
    (SELECT sum((x->>'expense')::numeric) FROM jsonb_array_elements(snapshot->'monthlyActivity') x) IS DISTINCT FROM (snapshot->>'periodExpense')::numeric THEN
    RAISE EXCEPTION 'Monthly activity must reconcile with the report'; END IF;
  -- Posting changes the matching month only. Drafts do not enter the report.
  DECLARE monthly_journal uuid; monthly_reversal uuid; before_report jsonb; after_report jsonb;
  BEGIN
    before_report:=snapshot;
    monthly_journal:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
      'action','create_journal','entityId',ent,'date','2026-12-15','description','Tren bulanan uji',
      'lines',jsonb_build_array(jsonb_build_object('accountId',cash,'debit','123','credit','0'),
        jsonb_build_object('accountId',revenue,'debit','0','credit','123'))))->>'id')::uuid;
    after_report:=public.accounting_report_preview(t,maker,'admin',ent,template_id,period,NULL,NULL);
    IF after_report->'monthlyActivity' IS DISTINCT FROM before_report->'monthlyActivity' THEN RAISE EXCEPTION 'Draft entered monthly report'; END IF;
    PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',monthly_journal));
    after_report:=public.accounting_report_preview(t,maker,'admin',ent,template_id,period,NULL,NULL);
    IF (after_report->>'periodIncome')::numeric <> (before_report->>'periodIncome')::numeric+123 OR
      (after_report->'monthlyActivity'->11->>'income')::numeric <> (before_report->'monthlyActivity'->11->>'income')::numeric+123 OR
      after_report->'monthlyActivity'->10 IS DISTINCT FROM before_report->'monthlyActivity'->10 THEN
      RAISE EXCEPTION 'Posted journal must update only its month'; END IF;
    monthly_reversal:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
      'action','reverse_journal','entityId',ent,'id',monthly_journal,'date','2026-12-16','description','Pembalik tren uji'))->>'id')::uuid;
    PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',monthly_reversal));
    after_report:=public.accounting_report_preview(t,maker,'admin',ent,template_id,period,NULL,NULL);
    IF after_report->'monthlyActivity'->11->>'income' IS DISTINCT FROM before_report->'monthlyActivity'->11->>'income' OR
      after_report->>'periodIncome' IS DISTINCT FROM before_report->>'periodIncome' THEN
      RAISE EXCEPTION 'Posted reversal must offset monthly income'; END IF;
    RAISE EXCEPTION USING ERRCODE='PZ001',MESSAGE='Rollback monthly activity fixture';
  EXCEPTION WHEN SQLSTATE 'PZ001' THEN NULL;
  END;
  payload:=jsonb_build_object('action','create_template','entityId',ent,'name','Templat EMKM uji','profile','sak_emkm',
    'mappings',jsonb_build_array(jsonb_build_object('accountId',cash,'section','asset','label','Kas','isCash',true),
      jsonb_build_object('accountId',revenue,'section','income_without','label','Pendapatan')));
  PERFORM pg_temp.expect_error('23514',format('SELECT public.accounting_report_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',payload));
  payload:=jsonb_set(payload,'{mappings,1,section}','"income"');
  result:=public.accounting_report_mutate(t,maker,'admin',gen_random_uuid(),payload);
  emkm_template:=(result->>'id')::uuid;
  PERFORM public.accounting_report_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','approve_template','entityId',ent,'id',emkm_template));
  snapshot:=public.accounting_report_preview(t,maker,'admin',ent,emkm_template,period,NULL,NULL);
  IF snapshot->>'profile'<>'sak_emkm' OR NOT (snapshot->>'balanced')::boolean OR (snapshot->>'periodIncome')::numeric<>0
    OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(snapshot->'rows') x WHERE x->>'section'='income') THEN
    RAISE EXCEPTION 'EMKM report reconciliation invalid: %',snapshot; END IF;
  -- Test a signed OCI movement in a subtransaction, leaving the existing report fixture unchanged.
  DECLARE ep_template uuid; oci_account uuid; oci_journal uuid;
  BEGIN
    oci_account:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_account',
      'entityId',ent,'code','4199','name','Penghasilan komprehensif lain','kind','income','normalSide','credit','postingAllowed',true))->>'id')::uuid;
    payload:=jsonb_build_object('action','create_template','entityId',ent,'name','Templat EP uji','profile','sak_ep',
      'mappings',jsonb_build_array(jsonb_build_object('accountId',cash,'section','asset','label','Kas','isCash',true),
        jsonb_build_object('accountId',revenue,'section','income','label','Pendapatan'),
        jsonb_build_object('accountId',oci_account,'section','oci','label','Penghasilan komprehensif lain')));
    ep_template:=(public.accounting_report_mutate(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
    PERFORM public.accounting_report_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object(
      'action','approve_template','entityId',ent,'id',ep_template));
    oci_journal:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal',
      'entityId',ent,'date','2026-11-05','description','OCI uji','lines',jsonb_build_array(
        jsonb_build_object('accountId',cash,'debit','250','credit','0'),
        jsonb_build_object('accountId',oci_account,'debit','0','credit','250'))))->>'id')::uuid;
    PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object(
      'action','post_journal','entityId',ent,'id',oci_journal));
    PERFORM public.accounting_report_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
      'action','tag_cashflow','entityId',ent,'journalId',oci_journal,'lineNo',1,'category','operating','reason','Uji OCI'));
    snapshot:=public.accounting_report_preview(t,maker,'admin',ent,ep_template,period,NULL,NULL);
    IF snapshot->>'profile'<>'sak_ep' OR NOT (snapshot->>'balanced')::boolean OR NOT (snapshot->>'cashReconciled')::boolean
      OR (SELECT (x->>'movement')::numeric FROM jsonb_array_elements(snapshot->'rows') x WHERE x->>'section'='oci') IS DISTINCT FROM 250 THEN
      RAISE EXCEPTION 'EP report reconciliation invalid: %',snapshot; END IF;
    RAISE EXCEPTION USING ERRCODE='PZ001', MESSAGE='Rollback EP fixture';
  EXCEPTION WHEN SQLSTATE 'PZ001' THEN NULL;
  END;
  result := public.accounting_bank_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create','entityId',ent,
    'accountId',cash,'reference','Rekening uji','startsOn','2026-11-01','endsOn','2026-11-30','opening','0','closing','0',
    'lines',jsonb_build_array(jsonb_build_object('date','2026-11-01','description','Masuk','amount','1500000'),
      jsonb_build_object('date','2026-11-02','description','Koreksi','amount','-1500000'),
      jsonb_build_object('date','2026-11-03','description','Dimensi','amount','100'),
      jsonb_build_object('date','2026-11-04','description','Pembalik dimensi','amount','-100'))));
  bank_id := (result->>'id')::uuid;
  PERFORM public.accounting_bank_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','match','entityId',ent,
    'id',bank_id,'lineNo',1,'journalId',journal,'journalLine',1));
  PERFORM public.accounting_bank_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','match','entityId',ent,
    'id',bank_id,'lineNo',2,'journalId',reverse_id,'journalLine',1));
  PERFORM public.accounting_bank_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','match','entityId',ent,
    'id',bank_id,'lineNo',3,'journalId',dim_j,'journalLine',1));
  PERFORM public.accounting_bank_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','match','entityId',ent,
    'id',bank_id,'lineNo',4,'journalId',dim_rev,'journalLine',1));
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_bank_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,checker,'admin',
    jsonb_build_object('action','approve','entityId',ent,'id',bank_id)));
  PERFORM public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','close_period','entityId',ent,'id',period,'reason','Tutup uji'));
  PERFORM public.accounting_bank_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',ent,'id',bank_id));
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_build_object('action','reopen_period','entityId',ent,'id',period,'reason','Buka uji')));
  result := public.accounting_report_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','save_report','entityId',ent,
    'templateId',template_id,'periodId',period,'notes','Catatan uji'));
  report_id := (result->>'id')::uuid;
  DECLARE legacy_id uuid; changed_id uuid;
  BEGIN
    INSERT INTO public.accounting_report_runs(tenant_id,entity_id,template_id,period_id,notes,snapshot,created_by)
      SELECT rr.tenant_id,rr.entity_id,rr.template_id,rr.period_id,rr.notes,rr.snapshot-'monthlyActivity',rr.created_by
      FROM public.accounting_report_runs rr WHERE rr.id=report_id RETURNING id INTO legacy_id;
    PERFORM public.accounting_report_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object(
      'action','approve_report','entityId',ent,'id',legacy_id));
    INSERT INTO public.accounting_report_runs(tenant_id,entity_id,template_id,period_id,notes,snapshot,created_by)
      SELECT rr.tenant_id,rr.entity_id,rr.template_id,rr.period_id,rr.notes,jsonb_set(rr.snapshot-'monthlyActivity','{periodIncome}','"999"'),rr.created_by
      FROM public.accounting_report_runs rr WHERE rr.id=report_id RETURNING id INTO changed_id;
    PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_report_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,checker,'admin',
      jsonb_build_object('action','approve_report','entityId',ent,'id',changed_id)));
  END;
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_report_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_build_object('action','approve_report','entityId',ent,'id',report_id)));
  PERFORM public.accounting_report_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','approve_report','entityId',ent,'id',report_id));
  PERFORM pg_temp.expect_error('55000',format('UPDATE public.accounting_report_runs SET notes=%L WHERE id=%L','Diubah',report_id));
  PERFORM public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',ent,
    'name','2027','startsOn','2027-01-01','endsOn','2027-12-31'));
  liability:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',ent,
    'code','2101','name','Utang','kind','liability','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  expense:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',ent,
    'code','5101','name','Beban','kind','expense','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  supplier_id:=(public.accounting_payable_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
    'action','create_supplier','entityId',ent,'code','SUP-1','name','Pemasok uji'))->>'id')::uuid;
  other_supplier_id:=(public.accounting_payable_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
    'action','create_supplier','entityId',ent,'code','SUP-2','name','Pemasok berbeda'))->>'id')::uuid;
  INSERT INTO public.ga_purchase_requests(tenant_id,id,entity_id,number,title,status,created_by)
    VALUES(t,purchase_request_id,ent,'PR-LINK-UJI','Barang uji','received',maker);
  INSERT INTO public.ga_purchase_lines(tenant_id,request_id,description,quantity,unit_price,received)
    VALUES(t,purchase_request_id,'Barang uji',2,100,2);
  INSERT INTO public.ga_purchase_orders(tenant_id,id,request_id,entity_id,supplier_id,number)
    VALUES(t,purchase_order_id,purchase_request_id,ent,supplier_id,'PO-LINK-UJI');
  snapshot:=public.accounting_payable_procurement_orders(t,maker,'admin',ent);
  IF snapshot->'orders'->0->>'id'<>purchase_order_id::text OR snapshot->'orders'->0->>'received_value'<>'200.00' THEN
    RAISE EXCEPTION 'Konteks pesanan penerimaan tidak tersedia: %',snapshot; END IF;
  payload:=jsonb_build_object('action','create_invoice','entityId',ent,'supplierId',supplier_id,'reference','INV-1',
    'date','2027-01-01','dueDate','2027-01-15','amount','100','debitAccountId',expense,'liabilityAccountId',liability,
    'purchaseOrderId',purchase_order_id);
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_payable_create_from_purchase(%L,%L,%L,gen_random_uuid(),%L::jsonb)',
    t,maker,'admin',jsonb_set(payload,'{supplierId}',to_jsonb(other_supplier_id::text))));
  payable_id:=(public.accounting_payable_create_from_purchase(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
  PERFORM pg_temp.expect_error('23505',format('SELECT public.accounting_payable_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',payload));
  snapshot:=public.accounting_payable_snapshot(t,maker,'admin',ent,'2027-02-01',0);
  IF snapshot->'payables'->0->>'purchase_order_id'<>purchase_order_id::text
    OR snapshot->'payables'->0->>'purchase_order_number'<>'PO-LINK-UJI' THEN
    RAISE EXCEPTION 'Tagihan tidak menyimpan tautan pesanan: %',snapshot; END IF;
  invoice_journal:=(snapshot->'payables'->0->>'journal_id')::uuid;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',invoice_journal));
  payload:=jsonb_build_object('action','create_payment','entityId',ent,'payableId',payable_id,'date','2027-01-10','amount','60','cashAccountId',cash);
  payment_journal:=(public.accounting_payable_mutate(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
  extra_journal:=(public.accounting_payable_mutate(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',payment_journal));
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,checker,'admin',
    jsonb_build_object('action','post_journal','entityId',ent,'id',extra_journal)));
  PERFORM public.accounting_payable_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','discard_draft','entityId',ent,'journalId',extra_journal));
  snapshot:=public.accounting_payable_snapshot(t,maker,'admin',ent,'2027-02-01',0);
  IF snapshot->'aging'->>'days1to30'<>'40' OR snapshot->'payables'->0->>'balance'<>'40' THEN
    RAISE EXCEPTION 'Saldo utang tidak sesuai: %',snapshot; END IF;
  PERFORM pg_temp.expect_error('42501',format('SELECT public.accounting_payable_snapshot(%L,%L,%L,%L,%L,0)',t,other_actor,'admin',ent,'2027-02-01'));
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_payable_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_build_object('action','reverse_event','entityId',ent,'journalId',invoice_journal,'date','2027-01-20','reason','Koreksi')));
  reversal_journal:=(public.accounting_payable_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
    'action','reverse_event','entityId',ent,'journalId',payment_journal,'date','2027-01-20','reason','Koreksi uji'))->>'id')::uuid;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',reversal_journal));
  reversal_journal:=(public.accounting_payable_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object(
    'action','reverse_event','entityId',ent,'journalId',invoice_journal,'date','2027-01-21','reason','Koreksi uji'))->>'id')::uuid;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',reversal_journal));
  IF public.accounting_payable_balance(t,ent,payable_id,NULL)<>0 THEN RAISE EXCEPTION 'Pembalikan utang tidak seimbang'; END IF;
  asset_account:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',ent,
    'code','1501','name','Aset tetap','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  accumulated:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',ent,
    'code','1590','name','Akumulasi penyusutan','kind','asset','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  basis:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',ent,
    'date','2027-01-01','description','Perolehan uji','kind','general','lines',jsonb_build_array(
      jsonb_build_object('accountId',asset_account,'debit','1200','credit','0'),
      jsonb_build_object('accountId',cash,'debit','0','credit','1200'))))->>'id')::uuid;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',basis));
  INSERT INTO public.tenant_reference_items(tenant_id,domain,name,code,status,description,created_by_user_id,updated_by_user_id)
    VALUES(t,'ga_asset_category','Kategori Aset Uji Akuntansi','ACC-ASSET-TEST','active','Kategori aset untuk pengujian akuntansi.',maker,maker);
  INSERT INTO public.ga_facilities(id,tenant_id,asset_code,name,category,acquisition_value,status,client_request_id,created_by,updated_by)
    VALUES(facility,t,'A-001','Aset uji','Kategori Aset Uji Akuntansi',1200,'active',gen_random_uuid(),maker,maker);
  payload:=jsonb_build_object('action','create_register','entityId',ent,'facilityId',facility,'basisJournalId',basis,'basisLine',1,
    'assetAccountId',asset_account,'accumulatedAccountId',accumulated,'expenseAccountId',expense,'residual','0',
    'openingAccumulated','0','startsOn','2027-02-01','remainingMonths',12,'evidence','Dasar uji');
  asset_id:=(public.accounting_fixed_asset_mutate(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_fixed_asset_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_build_object('action','approve_register','entityId',ent,'assetId',asset_id)));
  PERFORM public.accounting_fixed_asset_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','approve_register','entityId',ent,'assetId',asset_id));
  payload:=jsonb_build_object('action','depreciate','entityId',ent,'assetId',asset_id);
  depreciation:=(public.accounting_fixed_asset_mutate(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_fixed_asset_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',payload));
  PERFORM public.accounting_fixed_asset_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','discard_draft','entityId',ent,'assetId',asset_id,'journalId',depreciation));
  depreciation:=(public.accounting_fixed_asset_mutate(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',depreciation));
  IF public.accounting_fixed_asset_state(t,ent,asset_id)->>'depreciation'<>'100' THEN RAISE EXCEPTION 'Penyusutan salah'; END IF;
  snapshot:=public.accounting_fixed_asset_rollforward(t,maker,'admin',ent,'2027-02-01','2027-02-28');
  IF snapshot->'rows'->0->>'openingCost'<>'1200' OR snapshot->'rows'->0->>'depreciation'<>'100'
    OR snapshot->'rows'->0->>'bookValue'<>'1100' THEN RAISE EXCEPTION 'Mutasi aset salah: %',snapshot; END IF;
  IF public.accounting_fixed_asset_rollforward_page(t,maker,'admin',ent,'2027-02-01','2027-02-28',NULL,NULL)->'rows'
    IS DISTINCT FROM snapshot->'rows' THEN RAISE EXCEPTION 'Halaman mutasi berbeda setelah penyusutan'; END IF;
  PERFORM pg_temp.expect_error('22023',format('SELECT public.accounting_fixed_asset_rollforward(%L,%L,%L,%L,%L,%L)',
    t,maker,'admin',ent,'2027-03-01','2027-02-01'));
  PERFORM pg_temp.expect_error('P0002',format('SELECT public.accounting_fixed_asset_rollforward(%L,%L,%L,%L,%L,%L)',
    t,maker,'admin',gen_random_uuid(),'2027-02-01','2027-02-28'));
  snapshot:=public.accounting_fixed_asset_reconciliation(t,maker,'admin',ent,'2027-02-28');
  IF jsonb_array_length(snapshot->'rows')<>2 OR EXISTS (SELECT 1 FROM jsonb_array_elements(snapshot->'rows') x
    WHERE (x->>'difference')::numeric<>0) THEN RAISE EXCEPTION 'Rekonsiliasi aset salah: %',snapshot; END IF;
  PERFORM pg_temp.expect_error('22023',format('SELECT public.accounting_fixed_asset_reconciliation(%L,%L,%L,%L,%L)',
    t,maker,'admin',ent,'infinity'));
  PERFORM pg_temp.expect_error('P0002',format('SELECT public.accounting_fixed_asset_reconciliation(%L,%L,%L,%L,%L)',
    t,maker,'admin',gen_random_uuid(),'2027-02-28'));
  BEGIN
    journal:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal',
      'entityId',ent,'date','2027-02-28','description','Selisih uji','kind','general','lines',jsonb_build_array(
      jsonb_build_object('accountId',asset_account,'debit','7','credit','0'),
      jsonb_build_object('accountId',cash,'debit','0','credit','7'))))->>'id')::uuid;
    PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',journal));
    snapshot:=public.accounting_fixed_asset_reconciliation(t,maker,'admin',ent,'2027-02-28');
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(snapshot->'rows') x
      WHERE x->>'id'=asset_account::text AND (x->>'difference')::numeric=7) THEN
      RAISE EXCEPTION 'Selisih buku besar tidak terdeteksi: %',snapshot; END IF;
    RAISE EXCEPTION 'Rollback fixture selisih' USING ERRCODE='PZ001';
  EXCEPTION WHEN SQLSTATE 'PZ001' THEN NULL;
  END;
  UPDATE public.ga_facilities SET status='disposed' WHERE id=facility;
  disposal:=(public.accounting_fixed_asset_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','dispose','entityId',ent,
    'assetId',asset_id,'date','2027-03-10','proceeds','1000','cashAccountId',cash,'lossAccountId',expense))->>'id')::uuid;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',disposal));
  snapshot:=public.accounting_fixed_asset_rollforward(t,maker,'admin',ent,'2027-03-01','2027-03-31');
  IF snapshot->'rows'->0->>'disposals'<>'-1200' OR snapshot->'rows'->0->>'disposalAccum'<>'-100'
    OR snapshot->'rows'->0->>'bookValue'<>'0' THEN RAISE EXCEPTION 'Pelepasan aset salah: %',snapshot; END IF;
  reversal_journal:=(public.accounting_fixed_asset_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','reverse_event',
    'entityId',ent,'assetId',asset_id,'journalId',disposal,'reason','Koreksi uji'))->>'id')::uuid;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',reversal_journal));
  reversal_journal:=(public.accounting_fixed_asset_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','reverse_event',
    'entityId',ent,'assetId',asset_id,'journalId',depreciation,'reason','Koreksi uji'))->>'id')::uuid;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',reversal_journal));
  snapshot:=public.accounting_fixed_asset_snapshot(t,maker,'admin',ent);
  IF snapshot->'assets'->0->'state'->>'months'<>'0' OR (snapshot->'assets'->0->'state'->>'disposed')::boolean THEN
    RAISE EXCEPTION 'Pembalikan aset salah: %',snapshot; END IF;
  snapshot:=public.accounting_fixed_asset_rollforward(t,maker,'admin',ent,'2027-03-01','2027-03-31');
  IF snapshot->'rows'->0->>'disposals'<>'0' OR snapshot->'rows'->0->>'bookValue'<>'1200' THEN
    RAISE EXCEPTION 'Pembalikan mutasi aset salah: %',snapshot; END IF;
  INSERT INTO public.organization_units(tenant_id,id,code,name,unit_type,status,created_by_user_id,updated_by_user_id)
    VALUES(t,unit_id_test,'UNIT-ACC','Unit akuntansi','pesantren','active',maker,maker);
  PERFORM public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','link_unit','entityId',ent,'unitId',unit_id_test));
  INSERT INTO public.finance_budget_plans(id,tenant_id,unit_id,period_label,period_start,period_end,status,
    created_by_user_id,updated_by_user_id,approved_by_user_id,approved_at)
    VALUES(plan_id_test,t,unit_id_test,'RKAT uji','2027-01-01','2027-12-31','approved',maker,maker,checker,now());
  INSERT INTO public.tenant_reference_items(tenant_id,domain,name,code,status,description,organization_unit_id,created_by_user_id,updated_by_user_id)
    VALUES(t,'finance_expense_category','Kategori Anggaran Uji Akuntansi','ACC-BUDGET-TEST','active','Kategori anggaran untuk pengujian akuntansi.',unit_id_test,maker,maker);
  INSERT INTO public.finance_budget_lines(id,tenant_id,plan_id,category,department,allocated_amount)
    VALUES(line_id_test,t,plan_id_test,'Kategori Anggaran Uji Akuntansi','Unit akuntansi',1000);
  mapping_id:=(public.accounting_budget_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_mapping',
    'entityId',ent,'planId',plan_id_test,'lineId',line_id_test,'accountId',expense,'rationale','Pemetaan uji'))->>'id')::uuid;
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_budget_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_build_object('action','approve_mapping','entityId',ent,'id',mapping_id)));
  PERFORM public.accounting_budget_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','approve_mapping','entityId',ent,'id',mapping_id));
  journal:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',ent,
    'date','2027-05-01','description','Beban unit uji','lines',jsonb_build_array(
      jsonb_build_object('accountId',expense,'unitId',unit_id_test,'debit','200','credit','0'),
      jsonb_build_object('accountId',cash,'unitId',unit_id_test,'debit','0','credit','200'))))->>'id')::uuid;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',journal));
  snapshot:=public.accounting_budget_snapshot(t,maker,'admin',ent,plan_id_test);
  IF snapshot->'lines'->0->>'actual'<>'200' OR snapshot->'lines'->0->>'allocated'<>'1000' THEN
    RAISE EXCEPTION 'Perbandingan RKAT salah: %',snapshot; END IF;
  payload:=jsonb_build_object('action','create_journal','entityId',ent,'date','2027-06-01','description','Beban dana uji',
    'lines',jsonb_build_array(jsonb_build_object('accountId',expense,'fundId',fund_id,'debit','200','credit','0'),
      jsonb_build_object('accountId',cash,'debit','0','credit','200')));
  fund_journal:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,checker,'admin',
    jsonb_build_object('action','post_journal','entityId',ent,'id',fund_journal)));
  fund_rule:=(public.accounting_fund_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_rule','entityId',ent,
    'fundId',fund_id,'accountId',expense,'startsOn','2027-01-01','endsOn','2027-12-31','ceiling','300','evidence','Kontrak uji'))->>'id')::uuid;
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_fund_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_build_object('action','approve_rule','entityId',ent,'id',fund_rule)));
  PERFORM public.accounting_fund_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',ent,'id',fund_rule));
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',fund_journal));
  extra_journal:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,checker,'admin',
    jsonb_build_object('action','post_journal','entityId',ent,'id',extra_journal)));
  snapshot:=public.accounting_fund_snapshot(t,maker,'admin',ent);
  IF snapshot->'funds'->0->>'expense'<>'200' THEN RAISE EXCEPTION 'Penggunaan dana salah: %',snapshot; END IF;
  INSERT INTO public.tenant_reference_items(id,tenant_id,domain,name,code,status,description,organization_unit_id,created_by_user_id,updated_by_user_id)
    VALUES(category_id,t,'finance_expense_category','Kategori Uji Akuntansi','ACC-TEST','active','Kategori pengeluaran untuk pengujian akuntansi.',unit_id_test,maker,maker);
  INSERT INTO public.finance_expenses(id,tenant_id,unit_id,category_reference_id,amount,expense_date,status,category,description,department,
    requester_user_id,requester_name,reviewed_by_user_id,reviewed_at)
    VALUES(expense_id,t,unit_id_test,category_id,150,'2027-07-01','approved','Kategori Uji Akuntansi','Uji','Unit akuntansi',
      maker,'Maker',checker,now());
  INSERT INTO public.finance_ledger(id,tenant_id,source_id,source_type,entry_type,amount,posted_at,unit_id,description,actor_user_id)
    VALUES(ledger_id,t,expense_id,'expense','expense',150,now(),unit_id_test,'Uji',checker);
  expense_rule:=(public.accounting_expense_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_rule','entityId',ent,
    'unitId',unit_id_test,'categoryId',category_id,'debitAccountId',expense,'creditAccountId',cash,
    'startsOn','2027-01-01','rationale','Kebijakan uji'))->>'id')::uuid;
  PERFORM public.accounting_expense_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',ent,'id',expense_rule));
  payload:=jsonb_build_object('action','create_journal','entityId',ent,'ruleId',expense_rule,'ledgerId',ledger_id);
  journal:=(public.accounting_expense_mutate(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
  PERFORM pg_temp.expect_error('23505',format('SELECT public.accounting_expense_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',payload));
  UPDATE public.finance_expenses SET amount=151 WHERE id=expense_id;
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,checker,'admin',
    jsonb_build_object('action','post_journal','entityId',ent,'id',journal)));
  UPDATE public.finance_expenses SET amount=150 WHERE id=expense_id;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',journal));
  inventory_account:=(public.accounting_mutate(t,maker,'admin',gen_random_uuid(),jsonb_build_object('action','create_account',
    'entityId',ent,'code','1301','name','Persediaan','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  INSERT INTO public.ga_inventory_items(id,tenant_id,item_code,name,category,unit,quantity,client_request_id,created_by,updated_by)
    VALUES(inventory_item,t,'ACC-INV','Persediaan uji','Alat Tulis Kantor','Pcs',1,gen_random_uuid(),maker,maker);
  INSERT INTO public.ga_inventory_movements(id,tenant_id,item_id,quantity_delta,balance_after,reason,client_request_id,created_by)
    VALUES(movement,t,inventory_item,2,2,'Penerimaan uji',gen_random_uuid(),maker),
          (issue,t,inventory_item,-1,1,'Pemakaian uji',gen_random_uuid(),maker);
  payload:=jsonb_build_object('action','create_journal','entityId',ent,'movementId',movement,'unitId',unit_id_test,
    'inventoryAccountId',inventory_account,'counterpartAccountId',cash,'unitCost','1200.50','date','2027-07-02','evidence','Bukti biaya uji');
  PERFORM pg_temp.expect_error('23514',format('SELECT public.accounting_inventory_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',
    t,maker,'admin',jsonb_set(payload,'{unitCost}','"1200.51"')));
  journal:=(public.accounting_inventory_mutate(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
  IF (SELECT description FROM public.accounting_journals WHERE id=journal) IS DISTINCT FROM 'Persediaan '||movement::text THEN
    RAISE EXCEPTION 'Referensi jurnal memuat informasi penilaian terbatas'; END IF;
  PERFORM pg_temp.expect_error('23505',format('SELECT public.accounting_inventory_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',payload));
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,maker,'admin',
    jsonb_build_object('action','post_journal','entityId',ent,'id',journal)));
  UPDATE public.ga_inventory_movements SET quantity_delta=3 WHERE id=movement;
  PERFORM pg_temp.expect_error('55000',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,checker,'admin',
    jsonb_build_object('action','post_journal','entityId',ent,'id',journal)));
  UPDATE public.ga_inventory_movements SET quantity_delta=2 WHERE id=movement;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',journal));
  payload:=jsonb_set(jsonb_set(jsonb_set(payload,'{movementId}',to_jsonb(issue::text)),'{unitCost}','"1200"'),'{counterpartAccountId}',to_jsonb(expense::text));
  journal:=(public.accounting_inventory_mutate(t,maker,'admin',gen_random_uuid(),payload)->>'id')::uuid;
  PERFORM public.accounting_mutate(t,checker,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',ent,'id',journal));
  IF jsonb_array_length(public.accounting_inventory_snapshot(t,maker,'admin',ent)->'sources')<>2 THEN
    RAISE EXCEPTION 'Daftar mutasi persediaan tidak sesuai'; END IF;
  SELECT id INTO STRICT kitchen_category_id FROM public.tenant_reference_items
    WHERE tenant_id=t AND domain='kitchen_inventory_category' AND status='active' ORDER BY code LIMIT 1;
  PERFORM pg_temp.expect_error('23514',format('SELECT public.transfer_ga_inventory_to_kitchen(%L,%L,%L,gen_random_uuid(),%L) ',
    t,maker,inventory_item,kitchen_category_id));
END $$;
SELECT pass('Accounting lifecycle, balance, immutability, isolation and retry');
SELECT * FROM finish();
ROLLBACK;
