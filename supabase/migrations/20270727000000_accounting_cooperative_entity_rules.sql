-- Cooperative policies are versioned independently per legal entity and unit.
BEGIN;
DROP INDEX public.accounting_cooperative_rule_date_idx;
CREATE UNIQUE INDEX accounting_cooperative_rule_date_idx
  ON public.accounting_cooperative_rules(tenant_id,entity_id,unit_id,event,starts_on)
  WHERE approved_by IS NOT NULL;

CREATE OR REPLACE FUNCTION public.accounting_guard_cooperative_post() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public AS $$
DECLARE link public.accounting_cooperative_links%ROWTYPE; rule public.accounting_cooperative_rules%ROWTYPE; src record;
BEGIN
  IF OLD.status<>'draft' OR NEW.status<>'posted' THEN RETURN NEW; END IF;
  SELECT * INTO link FROM public.accounting_cooperative_links WHERE tenant_id=NEW.tenant_id
    AND entity_id=NEW.entity_id AND journal_id=NEW.id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  SELECT * INTO rule FROM public.accounting_cooperative_rules WHERE id=link.rule_id AND tenant_id=NEW.tenant_id
    AND entity_id=NEW.entity_id AND approved_by IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aturan koperasi tidak tersedia' USING ERRCODE='55000'; END IF;
  SELECT * INTO src FROM public.accounting_cooperative_source(NEW.tenant_id) WHERE ledger_id=link.ledger_id;
  IF NOT FOUND OR src.event<>rule.event OR src.source_date<>NEW.journal_date OR src.source_date<rule.starts_on
    OR src.amount<>link.amount OR src.cost<>link.cost OR EXISTS (
      SELECT 1 FROM public.accounting_cooperative_rules x WHERE x.tenant_id=NEW.tenant_id AND x.entity_id=rule.entity_id AND x.unit_id=rule.unit_id AND x.event=rule.event
        AND x.approved_by IS NOT NULL AND x.starts_on<=NEW.journal_date AND x.starts_on>rule.starts_on) THEN
    RAISE EXCEPTION 'Sumber atau aturan koperasi berubah' USING ERRCODE='55000'; END IF;
  PERFORM public.accounting_validate_cooperative_rule(NEW.tenant_id,NEW.entity_id,rule);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.accounting_cooperative_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(p->>'entityId')::uuid; act text:=p->>'action'; obj uuid; rule public.accounting_cooperative_rules%ROWTYPE;
  prev public.accounting_requests%ROWTYPE; result jsonb; jr jsonb; src record; lines jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prev FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prev.actor_id<>a OR prev.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prev.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  CASE act
  WHEN 'create_rule' THEN
    INSERT INTO public.accounting_cooperative_rules(tenant_id,entity_id,unit_id,event,starts_on,cash_id,liability_id,
      revenue_id,expense_id,inventory_id,rationale,created_by)
    VALUES(t,e,(p->>'unitId')::uuid,p->>'event',(p->>'startsOn')::date,nullif(p->>'cashId','')::uuid,
      (p->>'liabilityId')::uuid,nullif(p->>'revenueId','')::uuid,nullif(p->>'expenseId','')::uuid,
      nullif(p->>'inventoryId','')::uuid,btrim(p->>'rationale'),a) RETURNING * INTO rule;
    PERFORM public.accounting_validate_cooperative_rule(t,e,rule); obj:=rule.id;
  WHEN 'approve_rule','discard_rule' THEN
    SELECT * INTO rule FROM public.accounting_cooperative_rules WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid FOR UPDATE;
    IF NOT FOUND OR rule.approved_by IS NOT NULL THEN RAISE EXCEPTION 'Aturan tidak tersedia' USING ERRCODE='55000'; END IF;
    obj:=rule.id;
    IF act='approve_rule' AND rule.created_by<>a THEN
      PERFORM public.accounting_validate_cooperative_rule(t,e,rule);
      UPDATE public.accounting_cooperative_rules SET approved_by=a,approved_at=now() WHERE id=obj;
    ELSIF act='discard_rule' AND rule.created_by=a THEN DELETE FROM public.accounting_cooperative_rules WHERE id=obj;
    ELSE RAISE EXCEPTION 'Aturan memerlukan pengguna berbeda' USING ERRCODE='55000'; END IF;
  WHEN 'create_journal' THEN
    SELECT * INTO rule FROM public.accounting_cooperative_rules WHERE tenant_id=t AND entity_id=e
      AND id=(p->>'ruleId')::uuid AND approved_by IS NOT NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Aturan disetujui tidak ditemukan' USING ERRCODE='55000'; END IF;
    SELECT * INTO src FROM public.accounting_cooperative_source(t) WHERE ledger_id=(p->>'ledgerId')::uuid;
    IF NOT FOUND OR src.event<>rule.event OR src.source_date<rule.starts_on OR EXISTS (
      SELECT 1 FROM public.accounting_cooperative_rules x WHERE x.tenant_id=t AND x.entity_id=rule.entity_id AND x.unit_id=rule.unit_id AND x.event=rule.event
        AND x.approved_by IS NOT NULL AND x.starts_on<=src.source_date AND x.starts_on>rule.starts_on) THEN
      RAISE EXCEPTION 'Sumber tidak sesuai aturan' USING ERRCODE='55000'; END IF;
    IF EXISTS (SELECT 1 FROM public.accounting_cooperative_links WHERE tenant_id=t AND ledger_id=src.ledger_id) THEN
      RAISE EXCEPTION 'Sumber sudah memiliki jurnal' USING ERRCODE='23505'; END IF;
    PERFORM public.accounting_validate_cooperative_rule(t,e,rule);
    IF rule.event='topup' THEN
      lines:=jsonb_build_array(jsonb_build_object('accountId',rule.cash_id,'unitId',rule.unit_id,'debit',src.amount::numeric(20,0)::text,'credit','0'),
        jsonb_build_object('accountId',rule.liability_id,'unitId',rule.unit_id,'debit','0','credit',src.amount::numeric(20,0)::text));
    ELSE
      lines:=jsonb_build_array(jsonb_build_object('accountId',rule.liability_id,'unitId',rule.unit_id,'debit',src.amount::numeric(20,0)::text,'credit','0'),
        jsonb_build_object('accountId',rule.revenue_id,'unitId',rule.unit_id,'debit','0','credit',src.amount::numeric(20,0)::text),
        jsonb_build_object('accountId',rule.expense_id,'unitId',rule.unit_id,'debit',src.cost::numeric(20,0)::text,'credit','0'),
        jsonb_build_object('accountId',rule.inventory_id,'unitId',rule.unit_id,'debit','0','credit',src.cost::numeric(20,0)::text));
    END IF;
    jr:=public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
      'date',src.source_date,'description','Transaksi koperasi','lines',lines));
    obj:=(jr->>'id')::uuid;
    INSERT INTO public.accounting_cooperative_links VALUES(t,e,src.ledger_id,rule.id,obj,src.amount,src.cost);
  ELSE RAISE EXCEPTION 'Tindakan tidak valid' USING ERRCODE='22023'; END CASE;
  result:=jsonb_build_object('success',true,'id',obj,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,p,result);
  RETURN result;
END $$;
COMMIT;
