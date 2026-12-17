-- Apply a previously posted advance to its accrued bill through a reviewed journal.
BEGIN;
CREATE TABLE public.accounting_spp_advance_applications (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, bill_id uuid NOT NULL, advance_source_id uuid NOT NULL,
  advance_journal_id uuid NOT NULL, accrual_journal_id uuid NOT NULL, journal_id uuid NOT NULL,
  amount numeric(20,0) NOT NULL CHECK (amount>0),
  PRIMARY KEY (tenant_id,entity_id,journal_id),
  FOREIGN KEY (tenant_id,entity_id,journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id,entity_id,advance_journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,accrual_journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id)
);
CREATE INDEX accounting_spp_advance_source_idx ON public.accounting_spp_advance_applications(tenant_id,advance_source_id);
ALTER TABLE public.accounting_spp_advance_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_spp_advance_applications FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.accounting_spp_advance_applications FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.accounting_guard_spp_payment_classification() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
DECLARE ev text;
BEGIN
  IF NEW.source_kind<>'ledger' THEN RETURN NEW; END IF;
  SELECT event INTO ev FROM public.accounting_spp_rules WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id AND id=NEW.rule_id;
  IF ev IN ('advance','settlement') AND EXISTS (
    SELECT 1 FROM public.accounting_source_links l JOIN public.accounting_spp_rules r
      ON (r.tenant_id,r.entity_id,r.id)=(l.tenant_id,l.entity_id,l.rule_id)
    WHERE l.tenant_id=NEW.tenant_id AND l.entity_id=NEW.entity_id AND l.bill_id=NEW.bill_id
      AND r.event IN ('advance','settlement') AND r.event<>ev) THEN
    RAISE EXCEPTION 'Penerimaan tagihan sudah diklasifikasikan' USING ERRCODE='23505'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_spp_payment_classification BEFORE INSERT ON public.accounting_source_links
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_spp_payment_classification();

CREATE FUNCTION public.accounting_spp_advance_candidates(t uuid,a uuid,r text,e uuid) RETURNS jsonb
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
    WHERE adv.tenant_id=t AND adv.entity_id=e AND adv.source_kind='ledger' AND adv.amount<=accr.amount
      AND aj.journal_date<=cj.journal_date
      AND NOT EXISTS (SELECT 1 FROM public.accounting_journals j WHERE j.tenant_id=t AND j.entity_id=e AND j.status='posted' AND j.reversal_of IN (aj.id,cj.id))
      AND NOT EXISTS (SELECT 1 FROM public.accounting_spp_advance_applications ap
        JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(ap.tenant_id,ap.entity_id,ap.journal_id)
        WHERE ap.tenant_id=t AND ap.entity_id=e AND ap.advance_source_id=adv.source_id
        AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=t AND rev.entity_id=e AND rev.reversal_of=j.id AND rev.status='posted'))
    ORDER BY aj.journal_date DESC LIMIT 200
  ) x),'[]'::jsonb);
END $$;

CREATE FUNCTION public.accounting_spp_apply_advance(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(p->>'entityId')::uuid; source uuid:=(p->>'sourceId')::uuid; d date:=(p->>'date')::date;
  adv public.accounting_source_links%ROWTYPE; accr public.accounting_source_links%ROWTYPE;
  ar public.accounting_spp_rules%ROWTYPE; cr public.accounting_spp_rules%ROWTYPE;
  aj public.accounting_journals%ROWTYPE; cj public.accounting_journals%ROWTYPE;
  b public.finance_bills%ROWTYPE; existing public.accounting_requests%ROWTYPE; j jsonb; result jsonb; jid uuid;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR p->>'action' IS DISTINCT FROM 'apply_advance' OR d IS NULL THEN
    RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO existing FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF existing.actor_id<>a OR existing.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN existing.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  SELECT * INTO adv FROM public.accounting_source_links WHERE tenant_id=t AND entity_id=e AND source_kind='ledger' AND source_id=source;
  IF NOT FOUND THEN RAISE EXCEPTION 'Penerimaan di muka tidak ditemukan' USING ERRCODE='P0002'; END IF;
  SELECT * INTO ar FROM public.accounting_spp_rules WHERE tenant_id=t AND entity_id=e AND id=adv.rule_id AND event='advance' AND status='approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'Sumber bukan penerimaan di muka' USING ERRCODE='55000'; END IF;
  SELECT * INTO accr FROM public.accounting_source_links WHERE tenant_id=t AND entity_id=e AND source_kind='bill' AND source_id=adv.bill_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Akrual tagihan belum tersedia' USING ERRCODE='55000'; END IF;
  SELECT * INTO cr FROM public.accounting_spp_rules WHERE tenant_id=t AND entity_id=e AND id=accr.rule_id AND event='accrual' AND status='approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'Aturan akrual tidak valid' USING ERRCODE='55000'; END IF;
  SELECT * INTO aj FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e AND id=adv.journal_id AND status='posted';
  IF NOT FOUND THEN RAISE EXCEPTION 'Jurnal penerimaan belum terposting' USING ERRCODE='55000'; END IF;
  SELECT * INTO cj FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e AND id=accr.journal_id AND status='posted';
  IF NOT FOUND OR d<greatest(aj.journal_date,cj.journal_date) OR aj.journal_date>cj.journal_date OR adv.amount>accr.amount THEN
    RAISE EXCEPTION 'Tanggal atau nominal penerapan tidak valid' USING ERRCODE='55000'; END IF;
  IF EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e AND status='posted' AND reversal_of IN (aj.id,cj.id)) THEN
    RAISE EXCEPTION 'Jurnal sumber telah dibalik' USING ERRCODE='55000'; END IF;
  IF EXISTS (SELECT 1 FROM public.accounting_spp_advance_applications ap JOIN public.accounting_journals j
    ON (j.tenant_id,j.entity_id,j.id)=(ap.tenant_id,ap.entity_id,ap.journal_id)
    WHERE ap.tenant_id=t AND ap.entity_id=e AND ap.advance_source_id=source AND NOT EXISTS (
      SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=t AND rev.entity_id=e AND rev.reversal_of=j.id AND rev.status='posted')) THEN
    RAISE EXCEPTION 'Penerimaan sudah memiliki penerapan aktif' USING ERRCODE='23505'; END IF;
  IF EXISTS (SELECT 1 FROM public.accounting_source_links l JOIN public.accounting_spp_rules rule
    ON (rule.tenant_id,rule.entity_id,rule.id)=(l.tenant_id,l.entity_id,l.rule_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND l.bill_id=adv.bill_id AND rule.event='settlement') THEN
    RAISE EXCEPTION 'Tagihan memiliki pelunasan langsung' USING ERRCODE='55000'; END IF;
  SELECT * INTO b FROM public.finance_bills WHERE tenant_id=t AND id=adv.bill_id AND payment_type='tuition' FOR SHARE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.accounting_entity_units WHERE tenant_id=t AND entity_id=e AND unit_id=b.organization_unit_id) THEN
    RAISE EXCEPTION 'Unit tagihan tidak valid' USING ERRCODE='55000'; END IF;
  j:=public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,'date',d,
    'description','Penerapan penerimaan SPP di muka','kind','general','lines',jsonb_build_array(
      jsonb_build_object('accountId',ar.credit_account_id,'unitId',b.organization_unit_id,'debit',adv.amount::text,'credit','0'),
      jsonb_build_object('accountId',cr.debit_account_id,'unitId',b.organization_unit_id,'debit','0','credit',adv.amount::text))));
  jid:=(j->>'id')::uuid;
  INSERT INTO public.accounting_spp_advance_applications VALUES(t,e,adv.bill_id,source,aj.id,cj.id,jid,adv.amount);
  result:=jsonb_build_object('success',true,'id',jid,'alreadyApplied',false);
  INSERT INTO public.accounting_requests VALUES(t,req,a,p,result,now());
  RETURN result;
END $$;

CREATE FUNCTION public.accounting_guard_spp_advance_application() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
DECLARE ap public.accounting_spp_advance_applications%ROWTYPE;
BEGIN
  IF OLD.status<>'draft' OR NEW.status<>'posted' THEN RETURN NEW; END IF;
  IF NEW.reversal_of IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.accounting_spp_advance_applications x JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(x.tenant_id,x.entity_id,x.journal_id)
    WHERE x.tenant_id=NEW.tenant_id AND x.entity_id=NEW.entity_id
      AND NEW.reversal_of IN (x.advance_journal_id,x.accrual_journal_id)
      AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=x.tenant_id
        AND rev.entity_id=x.entity_id AND rev.reversal_of=j.id AND rev.status='posted')) THEN
    RAISE EXCEPTION 'Batalkan rancangan atau balikkan penerapan uang muka terlebih dahulu' USING ERRCODE='55000'; END IF;
  SELECT * INTO ap FROM public.accounting_spp_advance_applications WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id AND journal_id=NEW.id;
  IF FOUND AND EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id
    AND status='posted' AND reversal_of IN (ap.advance_journal_id,ap.accrual_journal_id)) THEN
    RAISE EXCEPTION 'Jurnal sumber telah dibalik' USING ERRCODE='55000'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_spp_advance_application BEFORE UPDATE OF status ON public.accounting_journals
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_spp_advance_application();
REVOKE ALL ON FUNCTION public.accounting_spp_advance_candidates(uuid,uuid,text,uuid),
  public.accounting_spp_apply_advance(uuid,uuid,text,uuid,jsonb),public.accounting_guard_spp_advance_application(),
  public.accounting_guard_spp_payment_classification()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_spp_advance_candidates(uuid,uuid,text,uuid),
  public.accounting_spp_apply_advance(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
