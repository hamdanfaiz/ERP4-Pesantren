-- Campaign receipts are linked explicitly to a legal entity and reviewed before posting.
BEGIN;
CREATE TABLE public.accounting_donation_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  campaign_id uuid NOT NULL, payment_method text NOT NULL CHECK (payment_method IN ('cash','bank_transfer','qris','e_wallet','other')),
  version integer NOT NULL CHECK (version>0), effective_on date NOT NULL, debit_account_id uuid NOT NULL,
  credit_account_id uuid NOT NULL, fund_id uuid NOT NULL, rationale text NOT NULL CHECK (length(btrim(rationale)) BETWEEN 3 AND 1000),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved')), created_by uuid NOT NULL,
  approved_by uuid, approved_at timestamptz,
  UNIQUE (tenant_id,entity_id,id), UNIQUE (tenant_id,entity_id,campaign_id,payment_method,version),
  FOREIGN KEY (tenant_id,entity_id) REFERENCES public.accounting_entities(tenant_id,id),
  FOREIGN KEY (tenant_id,campaign_id) REFERENCES public.donation_campaigns(tenant_id,id),
  FOREIGN KEY (tenant_id,entity_id,debit_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,credit_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,fund_id) REFERENCES public.accounting_funds(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK (debit_account_id<>credit_account_id),
  CHECK ((status='draft' AND approved_by IS NULL AND approved_at IS NULL) OR
    (status='approved' AND approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE UNIQUE INDEX accounting_donation_rule_effective ON public.accounting_donation_rules
  (tenant_id,entity_id,campaign_id,payment_method,effective_on) WHERE status='approved';
CREATE TABLE public.accounting_donation_links (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, donation_id uuid NOT NULL, rule_id uuid NOT NULL, journal_id uuid NOT NULL,
  amount numeric(20,0) NOT NULL CHECK (amount>0), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,donation_id), UNIQUE (tenant_id,entity_id,journal_id),
  FOREIGN KEY (tenant_id,donation_id) REFERENCES public.donations(tenant_id,id),
  FOREIGN KEY (tenant_id,entity_id,rule_id) REFERENCES public.accounting_donation_rules(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id) ON DELETE CASCADE
);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['accounting_donation_rules','accounting_donation_links'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',n);
  END LOOP;
END $$;
CREATE FUNCTION public.accounting_guard_donation_rule() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
BEGIN
  IF OLD.status='approved' THEN RAISE EXCEPTION 'Aturan disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_donation_rule BEFORE UPDATE OR DELETE ON public.accounting_donation_rules
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_donation_rule();
CREATE FUNCTION public.accounting_donation_snapshot(t uuid,a uuid,r text,e uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object(
    'campaigns',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',title,'fundType',fund_type) ORDER BY title)
      FROM public.donation_campaigns WHERE tenant_id=t),'[]'::jsonb),
    'rules',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.version DESC) FROM public.accounting_donation_rules x
      WHERE tenant_id=t AND entity_id=e),'[]'::jsonb),
    'receipts',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.received_at DESC,x.id) FROM (
      SELECT d.id,d.campaign_id,d.fund_type,d.payment_method,d.received_at,d.status,d.receipt_number,d.amount::text amount,
        EXISTS (SELECT 1 FROM public.accounting_donation_links l WHERE l.tenant_id=t AND l.donation_id=d.id) linked
      FROM public.donations d WHERE d.tenant_id=t AND d.campaign_id IS NOT NULL
      ORDER BY d.received_at DESC,d.id LIMIT 200) x),'[]'::jsonb));
END $$;
CREATE FUNCTION public.accounting_donation_mutate(t uuid,a uuid,r text,req uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(payload->>'entityId')::uuid; act text:=payload->>'action'; obj uuid; v integer;
  rule public.accounting_donation_rules%ROWTYPE; d public.donations%ROWTYPE; prior public.accounting_requests%ROWTYPE;
  result jsonb; jr jsonb; dt date; credit_kind text;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>payload THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  CASE act
  WHEN 'create_rule' THEN
    IF NOT EXISTS (SELECT 1 FROM public.donation_campaigns WHERE tenant_id=t AND id=(payload->>'campaignId')::uuid)
      OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=(payload->>'debitAccountId')::uuid
        AND kind='asset' AND active AND posting_allowed)
      OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=(payload->>'creditAccountId')::uuid
        AND kind IN ('income','liability') AND active AND posting_allowed)
      OR NOT EXISTS (SELECT 1 FROM public.accounting_funds WHERE tenant_id=t AND entity_id=e AND id=(payload->>'fundId')::uuid
        AND restriction IN ('unrestricted','external')) THEN
      RAISE EXCEPTION 'Pemetaan donasi tidak valid' USING ERRCODE='23514'; END IF;
    SELECT coalesce(max(version),0)+1 INTO v FROM public.accounting_donation_rules WHERE tenant_id=t AND entity_id=e
      AND campaign_id=(payload->>'campaignId')::uuid AND payment_method=payload->>'paymentMethod';
    INSERT INTO public.accounting_donation_rules(tenant_id,entity_id,campaign_id,payment_method,version,effective_on,
      debit_account_id,credit_account_id,fund_id,rationale,created_by)
      VALUES(t,e,(payload->>'campaignId')::uuid,payload->>'paymentMethod',v,(payload->>'effectiveOn')::date,
        (payload->>'debitAccountId')::uuid,(payload->>'creditAccountId')::uuid,nullif(payload->>'fundId','')::uuid,
        btrim(payload->>'rationale'),a) RETURNING id INTO obj;
  WHEN 'approve_rule' THEN
    SELECT * INTO rule FROM public.accounting_donation_rules WHERE tenant_id=t AND entity_id=e AND id=(payload->>'id')::uuid;
    IF NOT FOUND OR EXISTS (SELECT 1 FROM public.accounting_donation_rules x WHERE x.tenant_id=t
      AND x.campaign_id=rule.campaign_id AND x.payment_method=rule.payment_method AND x.entity_id<>e AND x.status='approved') THEN
      RAISE EXCEPTION 'Kampanye telah dipetakan ke badan hukum lain' USING ERRCODE='55000'; END IF;
    UPDATE public.accounting_donation_rules SET status='approved',approved_by=a,approved_at=now()
      WHERE tenant_id=t AND entity_id=e AND id=(payload->>'id')::uuid AND status='draft' AND created_by<>a RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Aturan harus disetujui pengguna lain' USING ERRCODE='55000'; END IF;
  WHEN 'create_journal' THEN
    SELECT * INTO rule FROM public.accounting_donation_rules WHERE tenant_id=t AND entity_id=e AND id=(payload->>'ruleId')::uuid AND status='approved';
    IF NOT FOUND THEN RAISE EXCEPTION 'Aturan disetujui tidak ditemukan' USING ERRCODE='55000'; END IF;
    SELECT * INTO d FROM public.donations WHERE tenant_id=t AND id=(payload->>'sourceId')::uuid AND status='confirmed';
    IF NOT FOUND OR d.campaign_id IS DISTINCT FROM rule.campaign_id OR d.payment_method<>rule.payment_method THEN
      RAISE EXCEPTION 'Donasi tidak sesuai aturan' USING ERRCODE='23514'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.donation_campaigns WHERE tenant_id=t AND id=d.campaign_id AND fund_type=d.fund_type) THEN
      RAISE EXCEPTION 'Jenis dana donasi berbeda dari kampanye' USING ERRCODE='23514'; END IF;
    dt:=(d.received_at AT TIME ZONE 'Asia/Jakarta')::date;
    IF dt<rule.effective_on OR EXISTS (SELECT 1 FROM public.accounting_donation_rules WHERE tenant_id=t AND entity_id=e
      AND campaign_id=rule.campaign_id AND payment_method=rule.payment_method AND status='approved' AND effective_on<=dt AND effective_on>rule.effective_on)
      OR d.amount<>trunc(d.amount) THEN RAISE EXCEPTION 'Tanggal atau nominal tidak sesuai aturan' USING ERRCODE='23514'; END IF;
    IF EXISTS (SELECT 1 FROM public.accounting_donation_links WHERE tenant_id=t AND donation_id=d.id) THEN
      RAISE EXCEPTION 'Donasi sudah memiliki jurnal' USING ERRCODE='23505'; END IF;
    jr:=public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,'date',dt,
      'description','Donasi '||d.id::text,'lines',jsonb_build_array(
        jsonb_build_object('accountId',rule.debit_account_id,'fundId',rule.fund_id,'debit',trunc(d.amount)::text,'credit','0'),
        jsonb_build_object('accountId',rule.credit_account_id,'fundId',rule.fund_id,'debit','0','credit',trunc(d.amount)::text))));
    obj:=(jr->>'id')::uuid;
    INSERT INTO public.accounting_donation_links(tenant_id,entity_id,donation_id,rule_id,journal_id,amount)
      VALUES(t,e,d.id,rule.id,obj,d.amount);
  ELSE RAISE EXCEPTION 'Tindakan tidak dikenal' USING ERRCODE='22023'; END CASE;
  result:=jsonb_build_object('success',true,'id',obj,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,payload,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_guard_donation_rule(),public.accounting_donation_snapshot(uuid,uuid,text,uuid),
  public.accounting_donation_mutate(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_donation_snapshot(uuid,uuid,text,uuid),
  public.accounting_donation_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
