-- Explicit, versioned SPP posting rules. Operational Finance is never modified.
BEGIN;
CREATE TABLE public.accounting_spp_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  event text NOT NULL CHECK (event IN ('accrual','settlement','advance')),
  version integer NOT NULL CHECK (version > 0), effective_on date NOT NULL,
  debit_account_id uuid NOT NULL, credit_account_id uuid NOT NULL,
  rationale text NOT NULL CHECK (length(btrim(rationale)) BETWEEN 3 AND 1000),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved')),
  created_by uuid NOT NULL, approved_by uuid, approved_at timestamptz,
  UNIQUE (tenant_id,entity_id,id), UNIQUE (tenant_id,entity_id,event,version),
  FOREIGN KEY (tenant_id,entity_id) REFERENCES public.accounting_entities(tenant_id,id),
  FOREIGN KEY (tenant_id,entity_id,debit_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,credit_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK (debit_account_id <> credit_account_id),
  CHECK ((status='draft' AND approved_by IS NULL AND approved_at IS NULL) OR
    (status='approved' AND approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE UNIQUE INDEX accounting_spp_rule_effective_uidx ON public.accounting_spp_rules
  (tenant_id,entity_id,event,effective_on) WHERE status='approved';
CREATE TABLE public.accounting_source_links (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, source_kind text NOT NULL CHECK (source_kind IN ('bill','ledger')),
  source_id uuid NOT NULL, bill_id uuid NOT NULL, rule_id uuid NOT NULL, journal_id uuid NOT NULL,
  amount numeric(20,0) NOT NULL CHECK (amount>0), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,source_kind,source_id), UNIQUE (tenant_id,entity_id,journal_id),
  FOREIGN KEY (tenant_id,entity_id,rule_id) REFERENCES public.accounting_spp_rules(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id) ON DELETE CASCADE
);
ALTER TABLE public.accounting_spp_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_spp_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_source_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_source_links FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.accounting_spp_rules,public.accounting_source_links FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.accounting_guard_spp_rule() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
BEGIN
  IF OLD.status='approved' THEN RAISE EXCEPTION 'Aturan disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_spp_rule BEFORE UPDATE OR DELETE ON public.accounting_spp_rules
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_spp_rule();

CREATE FUNCTION public.accounting_validate_spp_accounts(t uuid,e uuid,ev text,d uuid,c uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE dk text; ck text;
BEGIN
  CASE ev WHEN 'accrual' THEN dk:='asset'; ck:='income';
    WHEN 'settlement' THEN dk:='asset'; ck:='asset';
    WHEN 'advance' THEN dk:='asset'; ck:='liability';
    ELSE RAISE EXCEPTION 'Kejadian tidak valid' USING ERRCODE='22023'; END CASE;
  IF d IS NOT DISTINCT FROM c OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts
    WHERE tenant_id=t AND entity_id=e AND id=d AND kind=dk AND active AND posting_allowed)
    OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts
    WHERE tenant_id=t AND entity_id=e AND id=c AND kind=ck AND active AND posting_allowed) THEN
    RAISE EXCEPTION 'Pemetaan akun tidak valid' USING ERRCODE='23514'; END IF;
END $$;

CREATE FUNCTION public.accounting_spp_rules_snapshot(t uuid,a uuid,r text,e uuid) RETURNS jsonb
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
      WHERE f.tenant_id=t AND u.entity_id=e AND f.payment_type='tuition'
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

CREATE FUNCTION public.accounting_spp_mutate(t uuid,a uuid,r text,req uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid := (payload->>'entityId')::uuid; act text := payload->>'action'; obj uuid; v integer;
  existing public.accounting_requests%ROWTYPE; rule public.accounting_spp_rules%ROWTYPE;
  b public.finance_bills%ROWTYPE; g public.finance_ledger%ROWTYPE; v_source_id uuid;
  v_source_kind text; v_amount numeric; jdate date; result jsonb; jr jsonb; v_unit_id uuid;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(payload) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO existing FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF existing.actor_id<>a OR existing.payload<>payload THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN existing.result || jsonb_build_object('alreadyApplied',true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  CASE act
  WHEN 'create_rule' THEN
    PERFORM public.accounting_validate_spp_accounts(t,e,payload->>'event',(payload->>'debitAccountId')::uuid,(payload->>'creditAccountId')::uuid);
    SELECT coalesce(max(version),0)+1 INTO v FROM public.accounting_spp_rules WHERE tenant_id=t AND entity_id=e AND event=payload->>'event';
    INSERT INTO public.accounting_spp_rules(tenant_id,entity_id,event,version,effective_on,debit_account_id,credit_account_id,rationale,created_by)
      VALUES(t,e,payload->>'event',v,(payload->>'effectiveOn')::date,(payload->>'debitAccountId')::uuid,
        (payload->>'creditAccountId')::uuid,btrim(payload->>'rationale'),a) RETURNING id INTO obj;
  WHEN 'approve_rule' THEN
    SELECT * INTO rule FROM public.accounting_spp_rules WHERE tenant_id=t AND entity_id=e AND id=(payload->>'id')::uuid AND status='draft';
    IF NOT FOUND OR rule.created_by=a THEN RAISE EXCEPTION 'Aturan harus disetujui pengguna lain' USING ERRCODE='55000'; END IF;
    PERFORM public.accounting_validate_spp_accounts(t,e,rule.event,rule.debit_account_id,rule.credit_account_id);
    UPDATE public.accounting_spp_rules SET status='approved',approved_by=a,approved_at=now()
      WHERE id=rule.id AND tenant_id=t AND entity_id=e RETURNING id INTO obj;
  WHEN 'create_from_source' THEN
    SELECT * INTO rule FROM public.accounting_spp_rules WHERE tenant_id=t AND entity_id=e AND id=(payload->>'ruleId')::uuid AND status='approved';
    IF NOT FOUND THEN RAISE EXCEPTION 'Aturan disetujui tidak ditemukan' USING ERRCODE='55000'; END IF;
    jdate := (payload->>'date')::date;
    IF jdate IS NULL OR jdate<rule.effective_on OR EXISTS (SELECT 1 FROM public.accounting_spp_rules
      WHERE tenant_id=t AND entity_id=e AND event=rule.event AND status='approved'
        AND effective_on<=jdate AND effective_on>rule.effective_on) THEN
      RAISE EXCEPTION 'Versi aturan tidak berlaku pada tanggal jurnal' USING ERRCODE='55000'; END IF;
    v_source_id := (payload->>'sourceId')::uuid;
    IF rule.event='accrual' THEN
      v_source_kind:='bill';
      SELECT * INTO b FROM public.finance_bills WHERE tenant_id=t AND id=v_source_id AND payment_type='tuition';
      IF NOT FOUND THEN RAISE EXCEPTION 'Tagihan tidak ditemukan' USING ERRCODE='P0002'; END IF;
      v_amount:=b.amount;
    ELSE
      v_source_kind:='ledger';
      SELECT * INTO g FROM public.finance_ledger WHERE tenant_id=t AND id=v_source_id AND source_type='bill' AND entry_type='income';
      IF NOT FOUND THEN RAISE EXCEPTION 'Pelunasan tidak ditemukan' USING ERRCODE='P0002'; END IF;
      SELECT * INTO b FROM public.finance_bills WHERE tenant_id=t AND id=g.source_id AND payment_type='tuition';
      IF NOT FOUND THEN RAISE EXCEPTION 'Tagihan tidak ditemukan' USING ERRCODE='P0002'; END IF;
      v_amount:=g.amount;
    END IF;
    SELECT u.unit_id INTO v_unit_id FROM public.accounting_entity_units u
      WHERE u.tenant_id=t AND u.entity_id=e AND u.unit_id=b.organization_unit_id;
    IF v_unit_id IS NULL THEN RAISE EXCEPTION 'Unit tagihan belum terhubung ke badan hukum' USING ERRCODE='55000'; END IF;
    IF EXISTS (SELECT 1 FROM public.accounting_source_links l WHERE l.tenant_id=t AND l.source_kind=v_source_kind AND l.source_id=v_source_id) THEN
      RAISE EXCEPTION 'Sumber sudah memiliki jurnal' USING ERRCODE='23505'; END IF;
    PERFORM public.accounting_validate_spp_accounts(t,e,rule.event,rule.debit_account_id,rule.credit_account_id);
    IF v_amount<=0 OR v_amount<>trunc(v_amount) OR v_amount>b.amount THEN RAISE EXCEPTION 'Nominal sumber tidak valid' USING ERRCODE='23514'; END IF;
    jr:=public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
      'date',jdate,'description',btrim(payload->>'description'),'kind','general','lines',jsonb_build_array(
        jsonb_build_object('accountId',rule.debit_account_id,'unitId',v_unit_id,'debit',trunc(v_amount)::text,'credit','0'),
        jsonb_build_object('accountId',rule.credit_account_id,'unitId',v_unit_id,'debit','0','credit',trunc(v_amount)::text))));
    obj:=(jr->>'id')::uuid;
    INSERT INTO public.accounting_source_links VALUES(t,e,v_source_kind,v_source_id,b.id,rule.id,obj,v_amount,now());
  ELSE RAISE EXCEPTION 'Tindakan tidak dikenal' USING ERRCODE='22023';
  END CASE;
  result:=jsonb_build_object('success',true,'id',obj,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,payload,result);
  RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.accounting_guard_spp_rule(),public.accounting_validate_spp_accounts(uuid,uuid,text,uuid,uuid),
  public.accounting_spp_rules_snapshot(uuid,uuid,text,uuid),public.accounting_spp_mutate(uuid,uuid,text,uuid,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_spp_rules_snapshot(uuid,uuid,text,uuid),
  public.accounting_spp_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
