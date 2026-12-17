-- Preserve approved reporting evidence and reconcile tuition against linked journals.
BEGIN;
CREATE FUNCTION public.accounting_guard_report_evidence() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_TABLE_NAME='accounting_report_templates' THEN
    IF OLD.status='approved' THEN RAISE EXCEPTION 'Templat disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
  ELSIF TG_TABLE_NAME='accounting_report_mappings' THEN
    IF TG_OP<>'INSERT' AND EXISTS (SELECT 1 FROM public.accounting_report_templates
      WHERE (tenant_id,entity_id,id)=(OLD.tenant_id,OLD.entity_id,OLD.template_id) AND status='approved') THEN
      RAISE EXCEPTION 'Pemetaan templat disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
    IF TG_OP<>'DELETE' AND EXISTS (SELECT 1 FROM public.accounting_report_templates
      WHERE (tenant_id,entity_id,id)=(NEW.tenant_id,NEW.entity_id,NEW.template_id) AND status='approved') THEN
      RAISE EXCEPTION 'Pemetaan templat disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
  ELSIF TG_TABLE_NAME='accounting_cashflow_tags' THEN
    RAISE EXCEPTION 'Klasifikasi arus kas bersifat riwayat tambahan' USING ERRCODE='55000';
  ELSIF TG_TABLE_NAME='accounting_report_runs' THEN
    IF TG_OP='DELETE' OR OLD.approved_by IS NOT NULL OR
      (to_jsonb(NEW)-'approved_by'-'approved_at') IS DISTINCT FROM (to_jsonb(OLD)-'approved_by'-'approved_at') THEN
      RAISE EXCEPTION 'Laporan tersimpan tidak dapat diubah' USING ERRCODE='55000'; END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_report_template BEFORE UPDATE OR DELETE ON public.accounting_report_templates
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_report_evidence();
CREATE TRIGGER accounting_guard_report_mapping BEFORE INSERT OR UPDATE OR DELETE ON public.accounting_report_mappings
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_report_evidence();
CREATE TRIGGER accounting_guard_cashflow_tag BEFORE UPDATE OR DELETE ON public.accounting_cashflow_tags
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_report_evidence();
CREATE TRIGGER accounting_guard_report_run BEFORE UPDATE OR DELETE ON public.accounting_report_runs
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_report_evidence();

-- Compare current operational source records through the cutoff with posted source-linked GL.
-- Age is measured from issue date because the operational bill has no due-date contract.
CREATE FUNCTION public.accounting_spp_reconciliation(t uuid,a uuid,r text,e uuid,cutoff date,page_offset integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF cutoff IS NULL OR page_offset IS NULL OR page_offset<0 OR NOT EXISTS
    (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Parameter rekonsiliasi tidak valid' USING ERRCODE='22023'; END IF;
  WITH bills AS (
    SELECT f.id,f.organization_unit_id unit_id,f.fee_type,f.period,f.bill_date,f.amount::numeric amount
    FROM public.finance_bills f JOIN public.accounting_entity_units u
      ON (u.tenant_id,u.unit_id)=(f.tenant_id,f.organization_unit_id)
    WHERE f.tenant_id=t AND u.entity_id=e AND f.payment_type='tuition' AND f.bill_date<=cutoff
  ), payments AS (
    SELECT g.source_id bill_id,sum(g.amount) amount FROM public.finance_ledger g
    WHERE g.tenant_id=t AND g.source_type='bill' AND g.entry_type='income'
      AND (g.posted_at AT TIME ZONE 'Asia/Jakarta')::date<=cutoff GROUP BY g.source_id
  ), linked AS (
    SELECT l.bill_id, sum(CASE WHEN rule.event='accrual' THEN line.debit-line.credit
      WHEN rule.event='settlement' THEN line.credit-line.debit ELSE 0 END) amount,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.accounting_journals rev
        WHERE rev.tenant_id=t AND rev.entity_id=e AND rev.reversal_of=j.id AND rev.status='posted'
          AND rev.journal_date<=cutoff)) reversed
    FROM public.accounting_source_links l JOIN public.accounting_spp_rules rule
      ON (rule.tenant_id,rule.entity_id,rule.id)=(l.tenant_id,l.entity_id,l.rule_id)
    JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    JOIN public.accounting_journal_lines line ON (line.tenant_id,line.entity_id,line.journal_id)=(j.tenant_id,j.entity_id,j.id)
      AND line.account_id=CASE WHEN rule.event='accrual' THEN rule.debit_account_id ELSE rule.credit_account_id END
    WHERE l.tenant_id=t AND l.entity_id=e AND j.status='posted' AND j.journal_date<=cutoff
      AND rule.event IN ('accrual','settlement') GROUP BY l.bill_id
  ), rows AS (
    SELECT b.id,b.unit_id,b.fee_type,b.period,b.bill_date,(cutoff-b.bill_date) age_days,
      b.amount-coalesce(p.amount,0) operational_balance,coalesce(l.amount,0) linked_gl_balance,
      coalesce(l.reversed,0) reversal_review
    FROM bills b LEFT JOIN payments p ON p.bill_id=b.id LEFT JOIN linked l ON l.bill_id=b.id
  )
  SELECT jsonb_build_object('asOf',cutoff,'count',count(*),
    'operational',trunc(coalesce(sum(operational_balance),0))::text,'linkedGl',trunc(coalesce(sum(linked_gl_balance),0))::text,
    'difference',trunc(coalesce(sum(operational_balance-linked_gl_balance),0))::text,
    'reversalReview',coalesce(sum(reversal_review),0),
    'rows',coalesce((SELECT jsonb_agg(to_jsonb(x)||jsonb_build_object(
      'operational_balance',trunc(x.operational_balance)::text,'linked_gl_balance',trunc(x.linked_gl_balance)::text) ORDER BY x.bill_date,x.id)
      FROM (SELECT * FROM rows ORDER BY bill_date,id LIMIT 100 OFFSET page_offset) x),'[]'::jsonb))
    INTO result FROM rows;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_guard_report_evidence(),
  public.accounting_spp_reconciliation(uuid,uuid,text,uuid,date,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_spp_reconciliation(uuid,uuid,text,uuid,date,integer) TO service_role;
COMMIT;
