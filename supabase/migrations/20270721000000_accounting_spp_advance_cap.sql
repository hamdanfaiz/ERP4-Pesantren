-- Reserve accrued tuition against all active advance applications, including drafts.
BEGIN;
CREATE FUNCTION public.accounting_guard_spp_advance_cap() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE accrued numeric; reserved numeric;
BEGIN
  IF TG_OP='UPDATE' THEN
    RAISE EXCEPTION 'Penerapan uang muka tidak dapat diubah' USING ERRCODE='55000';
  END IF;
  -- Match the lock used by accounting_mutate and accounting_spp_apply_advance.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text,71342));
  SELECT l.amount INTO accrued
  FROM public.accounting_source_links l
  JOIN public.accounting_spp_rules r ON (r.tenant_id,r.entity_id,r.id)=(l.tenant_id,l.entity_id,l.rule_id)
  WHERE l.tenant_id=NEW.tenant_id AND l.entity_id=NEW.entity_id AND l.source_kind='bill'
    AND l.source_id=NEW.bill_id AND l.journal_id=NEW.accrual_journal_id AND r.event='accrual';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akrual tagihan tidak valid' USING ERRCODE='55000';
  END IF;
  SELECT coalesce(sum(ap.amount),0) INTO reserved
  FROM public.accounting_spp_advance_applications ap
  WHERE ap.tenant_id=NEW.tenant_id AND ap.entity_id=NEW.entity_id
    AND ap.accrual_journal_id=NEW.accrual_journal_id
    AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev
      WHERE rev.tenant_id=ap.tenant_id AND rev.entity_id=ap.entity_id
        AND rev.reversal_of=ap.journal_id AND rev.status='posted');
  IF reserved+NEW.amount>accrued THEN
    RAISE EXCEPTION 'Total penerapan uang muka melebihi akrual tagihan' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_spp_advance_cap
  BEFORE INSERT OR UPDATE ON public.accounting_spp_advance_applications
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_spp_advance_cap();
REVOKE ALL ON FUNCTION public.accounting_guard_spp_advance_cap() FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.accounting_spp_advance_candidates(t uuid,a uuid,r text,e uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.advance_date DESC) FROM (
    SELECT adv.source_id,adv.bill_id,adv.amount::text amount,aj.journal_date advance_date
    FROM public.accounting_source_links adv
    JOIN public.accounting_spp_rules ar ON (ar.tenant_id,ar.entity_id,ar.id)=(adv.tenant_id,adv.entity_id,adv.rule_id) AND ar.event='advance'
    JOIN public.accounting_journals aj ON (aj.tenant_id,aj.entity_id,aj.id)=(adv.tenant_id,adv.entity_id,adv.journal_id) AND aj.status='posted'
    JOIN public.accounting_source_links accr ON (accr.tenant_id,accr.entity_id,accr.bill_id)=(adv.tenant_id,adv.entity_id,adv.bill_id) AND accr.source_kind='bill'
    JOIN public.accounting_spp_rules cr ON (cr.tenant_id,cr.entity_id,cr.id)=(accr.tenant_id,accr.entity_id,accr.rule_id) AND cr.event='accrual'
    JOIN public.accounting_journals cj ON (cj.tenant_id,cj.entity_id,cj.id)=(accr.tenant_id,accr.entity_id,accr.journal_id) AND cj.status='posted'
    WHERE adv.tenant_id=t AND adv.entity_id=e AND adv.source_kind='ledger'
      AND adv.amount+coalesce((SELECT sum(ap.amount) FROM public.accounting_spp_advance_applications ap
        WHERE ap.tenant_id=t AND ap.entity_id=e AND ap.accrual_journal_id=accr.journal_id
          AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=t AND rev.entity_id=e
            AND rev.reversal_of=ap.journal_id AND rev.status='posted')),0)<=accr.amount
      AND aj.journal_date<=cj.journal_date
      AND NOT EXISTS (SELECT 1 FROM public.accounting_journals j WHERE j.tenant_id=t AND j.entity_id=e AND j.status='posted' AND j.reversal_of IN (aj.id,cj.id))
      AND NOT EXISTS (SELECT 1 FROM public.accounting_spp_advance_applications ap
        JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(ap.tenant_id,ap.entity_id,ap.journal_id)
        WHERE ap.tenant_id=t AND ap.entity_id=e AND ap.advance_source_id=adv.source_id
          AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=t AND rev.entity_id=e AND rev.reversal_of=j.id AND rev.status='posted'))
    ORDER BY aj.journal_date DESC LIMIT 200
  ) x),'[]'::jsonb);
END $$;
COMMIT;
