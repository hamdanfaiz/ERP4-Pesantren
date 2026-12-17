-- Revalidate operational sources at the moment a draft is posted.
BEGIN;
CREATE FUNCTION public.accounting_guard_source_post() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
DECLARE link public.accounting_source_links%ROWTYPE; dl public.accounting_donation_links%ROWTYPE;
  dr public.accounting_donation_rules%ROWTYPE; b public.finance_bills%ROWTYPE; g public.finance_ledger%ROWTYPE;
  d public.donations%ROWTYPE;
BEGIN
  IF OLD.status<>'draft' OR NEW.status<>'posted' THEN RETURN NEW; END IF;
  SELECT * INTO link FROM public.accounting_source_links WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id AND journal_id=NEW.id;
  IF FOUND THEN
    IF link.source_kind='bill' THEN
      SELECT * INTO b FROM public.finance_bills WHERE tenant_id=NEW.tenant_id AND id=link.source_id FOR SHARE;
      IF NOT FOUND OR b.payment_type IS DISTINCT FROM 'tuition' OR b.amount<>link.amount THEN
        RAISE EXCEPTION 'Tagihan sumber berubah. Buat rancangan baru' USING ERRCODE='55000'; END IF;
    ELSE
      SELECT * INTO g FROM public.finance_ledger WHERE tenant_id=NEW.tenant_id AND id=link.source_id FOR SHARE;
      IF NOT FOUND OR g.source_type<>'bill' OR g.entry_type<>'income' OR g.source_id<>link.bill_id OR g.amount<>link.amount THEN
        RAISE EXCEPTION 'Penerimaan sumber berubah. Buat rancangan baru' USING ERRCODE='55000'; END IF;
      SELECT * INTO b FROM public.finance_bills WHERE tenant_id=NEW.tenant_id AND id=link.bill_id FOR SHARE;
      IF NOT FOUND OR b.payment_type IS DISTINCT FROM 'tuition' THEN
        RAISE EXCEPTION 'Tagihan sumber berubah' USING ERRCODE='55000'; END IF;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.accounting_entity_units WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id
      AND unit_id=b.organization_unit_id) THEN RAISE EXCEPTION 'Unit sumber berubah' USING ERRCODE='55000'; END IF;
    IF EXISTS (SELECT 1 FROM public.accounting_journal_lines WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id
      AND journal_id=NEW.id AND unit_id IS DISTINCT FROM b.organization_unit_id) THEN
      RAISE EXCEPTION 'Unit sumber berbeda dari jurnal' USING ERRCODE='55000'; END IF;
  END IF;
  SELECT * INTO dl FROM public.accounting_donation_links WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id AND journal_id=NEW.id;
  IF FOUND THEN
    SELECT * INTO dr FROM public.accounting_donation_rules WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id AND id=dl.rule_id;
    SELECT * INTO d FROM public.donations WHERE tenant_id=NEW.tenant_id AND id=dl.donation_id FOR SHARE;
    IF NOT FOUND OR d.status<>'confirmed' OR d.amount<>dl.amount OR d.campaign_id IS DISTINCT FROM dr.campaign_id
      OR d.payment_method<>dr.payment_method OR (d.received_at AT TIME ZONE 'Asia/Jakarta')::date<>NEW.journal_date THEN
      RAISE EXCEPTION 'Donasi sumber berubah. Buat rancangan baru' USING ERRCODE='55000'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.donation_campaigns WHERE tenant_id=NEW.tenant_id
      AND id=d.campaign_id AND fund_type=d.fund_type FOR SHARE) THEN
      RAISE EXCEPTION 'Jenis dana kampanye berubah' USING ERRCODE='55000'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_source_post BEFORE UPDATE OF status ON public.accounting_journals
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_source_post();
REVOKE ALL ON FUNCTION public.accounting_guard_source_post() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
