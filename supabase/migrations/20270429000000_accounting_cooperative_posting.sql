-- Explicitly approved mappings for cooperative custodial flows. Operational records stay unchanged.
BEGIN;
CREATE TABLE public.accounting_cooperative_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL, unit_id uuid NOT NULL,
  event text NOT NULL CHECK (event IN ('topup','sale')), starts_on date NOT NULL,
  cash_id uuid, liability_id uuid NOT NULL, revenue_id uuid, expense_id uuid, inventory_id uuid,
  rationale text NOT NULL CHECK (length(btrim(rationale)) BETWEEN 3 AND 1000),
  created_by uuid NOT NULL, approved_by uuid, approved_at timestamptz,
  FOREIGN KEY (tenant_id,entity_id,unit_id) REFERENCES public.accounting_entity_units(tenant_id,entity_id,unit_id),
  FOREIGN KEY (tenant_id,entity_id,cash_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,liability_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,revenue_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,expense_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,inventory_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK ((event='topup' AND cash_id IS NOT NULL AND revenue_id IS NULL AND expense_id IS NULL AND inventory_id IS NULL)
    OR (event='sale' AND cash_id IS NULL AND revenue_id IS NOT NULL AND expense_id IS NOT NULL AND inventory_id IS NOT NULL)),
  CHECK ((approved_by IS NULL AND approved_at IS NULL) OR
    (approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE UNIQUE INDEX accounting_cooperative_rule_date_idx ON public.accounting_cooperative_rules(tenant_id,event,starts_on)
  WHERE approved_by IS NOT NULL;
CREATE TABLE public.accounting_cooperative_links (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, ledger_id uuid NOT NULL REFERENCES public.finance_ledger(id),
  rule_id uuid NOT NULL REFERENCES public.accounting_cooperative_rules(id), journal_id uuid NOT NULL,
  amount numeric(20,0) NOT NULL CHECK (amount>0), cost numeric(20,0) NOT NULL CHECK (cost>=0),
  PRIMARY KEY (tenant_id,ledger_id), UNIQUE (tenant_id,entity_id,journal_id),
  FOREIGN KEY (tenant_id,entity_id,journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id) ON DELETE CASCADE
);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['accounting_cooperative_rules','accounting_cooperative_links'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',n);
  END LOOP;
END $$;
CREATE FUNCTION public.accounting_cooperative_source(t uuid)
RETURNS TABLE(ledger_id uuid,event text,source_date date,amount numeric,cost numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT g.id,'topup'::text,(g.posted_at AT TIME ZONE tz.name)::date,g.amount,0::numeric
  FROM public.finance_ledger g JOIN public.cooperative_wallet_ledger w ON (w.tenant_id,w.id)=(g.tenant_id,g.source_id)
  JOIN public.tenants tenant ON tenant.id=g.tenant_id
  JOIN pg_timezone_names tz ON tz.name=tenant.time_zone
  WHERE g.tenant_id=t AND g.source_type='cooperative_wallet' AND g.entry_type='custodial_inflow'
    AND w.entry_type='top_up' AND w.amount_delta=g.amount AND g.amount>0 AND g.amount=trunc(g.amount)
  UNION ALL
  SELECT g.id,'sale'::text,(g.posted_at AT TIME ZONE tz.name)::date,g.amount,items.cost
  FROM public.finance_ledger g JOIN public.cooperative_sales s ON (s.tenant_id,s.id)=(g.tenant_id,g.source_id)
  JOIN public.tenants tenant ON tenant.id=g.tenant_id JOIN pg_timezone_names tz ON tz.name=tenant.time_zone
  JOIN LATERAL (SELECT sum(i.cost_price*i.quantity) cost,sum(i.line_total) total,count(*) count
    FROM public.cooperative_sale_items i WHERE i.tenant_id=t AND i.sale_id=s.id) items ON true
  WHERE g.tenant_id=t AND g.source_type='cooperative_sale' AND g.entry_type='custodial_release'
    AND s.status='completed' AND s.total_amount=g.amount AND g.amount>0 AND g.amount=trunc(g.amount)
    AND items.count>0 AND items.total=g.amount AND items.cost>0 AND items.cost=trunc(items.cost)
    AND EXISTS (SELECT 1 FROM public.cooperative_wallet_ledger w WHERE w.tenant_id=t AND w.sale_id=s.id
      AND w.wallet_id=s.wallet_id AND w.student_id=s.student_id AND w.entry_type='purchase' AND w.amount_delta=-g.amount);
$$;
CREATE FUNCTION public.accounting_validate_cooperative_rule(t uuid,e uuid,rule public.accounting_cooperative_rules)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=rule.liability_id
      AND kind='liability' AND active AND posting_allowed)
    OR (rule.event='topup' AND NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e
      AND id=rule.cash_id AND kind='asset' AND active AND posting_allowed))
    OR (rule.event='sale' AND (NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e
      AND id=rule.revenue_id AND kind='income' AND active AND posting_allowed)
      OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e
      AND id=rule.expense_id AND kind='expense' AND active AND posting_allowed)
      OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e
      AND id=rule.inventory_id AND kind='asset' AND active AND posting_allowed))) THEN
    RAISE EXCEPTION 'Pemetaan akun koperasi tidak valid' USING ERRCODE='23514'; END IF;
END $$;
CREATE FUNCTION public.accounting_guard_cooperative_rule() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF OLD.approved_by IS NOT NULL THEN RAISE EXCEPTION 'Aturan disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_cooperative_rule BEFORE UPDATE OR DELETE ON public.accounting_cooperative_rules
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_cooperative_rule();
CREATE FUNCTION public.accounting_guard_cooperative_post() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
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
      SELECT 1 FROM public.accounting_cooperative_rules x WHERE x.tenant_id=NEW.tenant_id AND x.event=rule.event
        AND x.approved_by IS NOT NULL AND x.starts_on<=NEW.journal_date AND x.starts_on>rule.starts_on) THEN
    RAISE EXCEPTION 'Sumber atau aturan koperasi berubah' USING ERRCODE='55000'; END IF;
  PERFORM public.accounting_validate_cooperative_rule(NEW.tenant_id,NEW.entity_id,rule);
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_cooperative_post BEFORE UPDATE OF status ON public.accounting_journals
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_cooperative_post();
CREATE FUNCTION public.accounting_cooperative_snapshot(t uuid,a uuid,r text,e uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object(
    'rules',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.starts_on DESC) FROM public.accounting_cooperative_rules x
      WHERE x.tenant_id=t AND x.entity_id=e),'[]'::jsonb),
    'sources',coalesce((SELECT jsonb_agg(jsonb_build_object('ledgerId',x.ledger_id,'event',x.event,'date',x.source_date,
      'amount',x.amount::text,'cost',x.cost::text,'linked',x.linked) ORDER BY x.source_date DESC)
      FROM (SELECT s.*,EXISTS(SELECT 1 FROM public.accounting_cooperative_links l WHERE l.tenant_id=t AND l.ledger_id=s.ledger_id) linked
        FROM public.accounting_cooperative_source(t) s ORDER BY s.source_date DESC,s.ledger_id LIMIT 200) x),'[]'::jsonb));
END $$;
CREATE FUNCTION public.accounting_cooperative_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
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
      SELECT 1 FROM public.accounting_cooperative_rules x WHERE x.tenant_id=t AND x.event=rule.event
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
REVOKE ALL ON FUNCTION public.accounting_cooperative_source(uuid),public.accounting_validate_cooperative_rule(uuid,uuid,public.accounting_cooperative_rules),
  public.accounting_guard_cooperative_rule(),public.accounting_guard_cooperative_post(),
  public.accounting_cooperative_snapshot(uuid,uuid,text,uuid),public.accounting_cooperative_mutate(uuid,uuid,text,uuid,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_cooperative_snapshot(uuid,uuid,text,uuid),
  public.accounting_cooperative_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
