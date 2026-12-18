-- A linked accounting draft or posting needs a reviewed correction before a waiver.
BEGIN;
CREATE FUNCTION public.finance_guard_waiver_accounting() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.status='waived' AND OLD.status IS DISTINCT FROM NEW.status AND (
    EXISTS(SELECT 1 FROM public.accounting_source_links WHERE tenant_id=NEW.tenant_id AND bill_id=NEW.id)
    OR EXISTS(SELECT 1 FROM public.accounting_spp_advance_applications WHERE tenant_id=NEW.tenant_id AND bill_id=NEW.id)
  ) THEN RAISE EXCEPTION 'Tagihan memiliki hubungan akuntansi. Tinjau koreksi jurnal terlebih dahulu.' USING ERRCODE='55000'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER finance_guard_waiver_accounting BEFORE UPDATE OF status ON public.finance_bills
  FOR EACH ROW EXECUTE FUNCTION public.finance_guard_waiver_accounting();
CREATE FUNCTION public.accounting_guard_waived_bill_link() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public AS $$
DECLARE state text;
BEGIN
  SELECT status INTO state FROM public.finance_bills WHERE tenant_id=NEW.tenant_id AND id=NEW.bill_id FOR SHARE;
  IF NOT FOUND OR state='waived' THEN
    RAISE EXCEPTION 'Tagihan sumber telah dibebaskan atau tidak ditemukan' USING ERRCODE='55000'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_waived_bill_link BEFORE INSERT OR UPDATE OF bill_id,tenant_id
  ON public.accounting_source_links FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_waived_bill_link();
CREATE TRIGGER accounting_guard_waived_advance_link BEFORE INSERT OR UPDATE OF bill_id,tenant_id
  ON public.accounting_spp_advance_applications FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_waived_bill_link();
REVOKE ALL ON FUNCTION public.finance_guard_waiver_accounting(),public.accounting_guard_waived_bill_link()
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.accounting_spp_rules_snapshot(t uuid,a uuid,r text,e uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object(
    'rules',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.event,x.version DESC) FROM public.accounting_spp_rules x
      WHERE x.tenant_id=t AND x.entity_id=e),'[]'::jsonb),
    'sources',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.source_date DESC,x.source_id) FROM (
      SELECT 'bill'::text source_kind,f.id source_id,f.id bill_id,f.bill_date source_date,trunc(f.amount)::text amount,
        EXISTS(SELECT 1 FROM public.accounting_source_links l WHERE l.tenant_id=t AND l.source_kind='bill' AND l.source_id=f.id) linked
      FROM public.finance_bills f JOIN public.accounting_entity_units u ON (u.tenant_id,u.unit_id)=(f.tenant_id,f.organization_unit_id)
      WHERE f.tenant_id=t AND u.entity_id=e AND f.payment_type='tuition' AND f.status<>'waived'
      UNION ALL
      SELECT 'ledger',g.id,f.id,(g.posted_at AT TIME ZONE 'Asia/Jakarta')::date,trunc(g.amount)::text,
        EXISTS(SELECT 1 FROM public.accounting_source_links l WHERE l.tenant_id=t AND l.source_kind='ledger' AND l.source_id=g.id)
      FROM public.finance_ledger g JOIN public.finance_bills f ON (f.tenant_id,f.id)=(g.tenant_id,g.source_id)
        JOIN public.accounting_entity_units u ON (u.tenant_id,u.unit_id)=(f.tenant_id,f.organization_unit_id)
      WHERE g.tenant_id=t AND u.entity_id=e AND f.payment_type='tuition' AND g.source_type='bill' AND g.entry_type='income'
      ORDER BY source_date DESC,source_id LIMIT 200
    ) x),'[]'::jsonb)
  );
END $$;


CREATE OR REPLACE FUNCTION public.accounting_spp_reconciliation(t uuid,a uuid,r text,e uuid,cutoff date,page_offset integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF cutoff IS NULL OR page_offset IS NULL OR page_offset<0 OR NOT EXISTS
    (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Parameter rekonsiliasi tidak valid' USING ERRCODE='22023'; END IF;
  WITH bills AS (
    SELECT f.id,f.organization_unit_id unit_id,f.fee_type,f.period,f.bill_date,f.due_date,f.waived_at,f.amount::numeric amount
    FROM public.finance_bills f JOIN public.accounting_entity_units u ON (u.tenant_id,u.unit_id)=(f.tenant_id,f.organization_unit_id)
    WHERE f.tenant_id=t AND u.entity_id=e AND f.payment_type='tuition' AND f.bill_date<=cutoff
  ), payments AS (
    SELECT g.source_id bill_id,sum(g.amount) amount FROM public.finance_ledger g
    WHERE g.tenant_id=t AND g.source_type='bill' AND g.entry_type='income'
      AND (g.posted_at AT TIME ZONE 'Asia/Jakarta')::date<=cutoff GROUP BY g.source_id
  ), entries AS (
    SELECT l.bill_id,j.id,j.journal_date,CASE rule.event WHEN 'accrual' THEN l.amount WHEN 'settlement' THEN -l.amount ELSE 0 END amount
    FROM public.accounting_source_links l JOIN public.accounting_spp_rules rule
      ON (rule.tenant_id,rule.entity_id,rule.id)=(l.tenant_id,l.entity_id,l.rule_id)
    JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND j.status='posted' AND j.journal_date<=cutoff
    UNION ALL
    SELECT ap.bill_id,j.id,j.journal_date,-ap.amount FROM public.accounting_spp_advance_applications ap
    JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(ap.tenant_id,ap.entity_id,ap.journal_id)
    WHERE ap.tenant_id=t AND ap.entity_id=e AND j.status='posted' AND j.journal_date<=cutoff
  ), linked AS (
    SELECT x.bill_id,sum(x.amount) - coalesce(sum(x.amount) FILTER (WHERE rev.id IS NOT NULL),0) amount,
      count(rev.id) reversed
    FROM entries x LEFT JOIN public.accounting_journals rev ON rev.tenant_id=t AND rev.entity_id=e
      AND rev.reversal_of=x.id AND rev.status='posted' AND rev.journal_date<=cutoff
    GROUP BY x.bill_id
  ), rows AS (
    SELECT b.id,b.unit_id,b.fee_type,b.period,b.bill_date,b.due_date,(cutoff-b.due_date) age_days,
      CASE WHEN b.waived_at IS NOT NULL AND (b.waived_at AT TIME ZONE 'Asia/Jakarta')::date<=cutoff THEN 0 ELSE b.amount-coalesce(p.amount,0) END operational_balance,coalesce(l.amount,0) linked_gl_balance,coalesce(l.reversed,0) reversal_review
    FROM bills b LEFT JOIN payments p ON p.bill_id=b.id LEFT JOIN linked l ON l.bill_id=b.id
  )
  SELECT jsonb_build_object('asOf',cutoff,'count',count(*),
    'operational',trunc(coalesce(sum(operational_balance),0))::text,'linkedGl',trunc(coalesce(sum(linked_gl_balance),0))::text,
    'difference',trunc(coalesce(sum(operational_balance-linked_gl_balance),0))::text,
    'reversalReview',coalesce(sum(reversal_review),0),
    'rows',coalesce((SELECT jsonb_agg(to_jsonb(x)||jsonb_build_object(
      'operational_balance',trunc(x.operational_balance)::text,'linked_gl_balance',trunc(x.linked_gl_balance)::text) ORDER BY x.bill_date,x.id)
      FROM (SELECT * FROM rows ORDER BY bill_date,id LIMIT 100 OFFSET page_offset) x),'[]'::jsonb),
    'aging',jsonb_build_object('basis','due_date',
      'operationalCredits',trunc(coalesce(sum(least(operational_balance,0)),0))::text,
      'linkedGlCredits',trunc(coalesce(sum(least(linked_gl_balance,0)),0))::text,
      'buckets',(SELECT jsonb_agg(jsonb_build_object('label',bucket.label,
        'operational',bucket.operational,'linkedGl',bucket.linked_gl) ORDER BY bucket.n) FROM (
          SELECT b.n,b.label,trunc(coalesce(sum(greatest(rw.operational_balance,0)),0))::text operational,
            trunc(coalesce(sum(greatest(rw.linked_gl_balance,0)),0))::text linked_gl
          FROM (VALUES (1,'Belum lewat jatuh tempo',-2147483648,0),(2,'1–30 hari',1,30),(3,'31–60 hari',31,60),(4,'61–90 hari',61,90),(5,'Lebih dari 90 hari',91,2147483647),(6,'Jatuh tempo belum ditetapkan',NULL::integer,NULL::integer)) b(n,label,lo,hi)
          LEFT JOIN rows rw ON (rw.age_days BETWEEN b.lo AND b.hi OR (b.n=6 AND rw.age_days IS NULL)) GROUP BY b.n,b.label
        ) bucket
      ))) INTO result FROM rows;
  RETURN result;
END $$;

COMMIT;
