-- Approved operational expenses become reviewed journal drafts through explicit rules.
BEGIN;
CREATE TABLE public.accounting_expense_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL, unit_id uuid NOT NULL,
  category_domain text NOT NULL DEFAULT 'finance_expense_category' CHECK (category_domain='finance_expense_category'),
  category_id uuid NOT NULL, debit_account_id uuid NOT NULL, credit_account_id uuid NOT NULL, fund_id uuid,
  starts_on date NOT NULL, rationale text NOT NULL CHECK (length(btrim(rationale)) BETWEEN 3 AND 1000),
  created_by uuid NOT NULL, approved_by uuid, approved_at timestamptz,
  FOREIGN KEY (tenant_id,entity_id,unit_id) REFERENCES public.accounting_entity_units(tenant_id,entity_id,unit_id),
  FOREIGN KEY (tenant_id,category_domain,category_id) REFERENCES public.tenant_reference_items(tenant_id,domain,id),
  FOREIGN KEY (tenant_id,entity_id,debit_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,credit_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,fund_id) REFERENCES public.accounting_funds(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK (debit_account_id<>credit_account_id),
  CHECK ((approved_by IS NULL AND approved_at IS NULL) OR
    (approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE UNIQUE INDEX accounting_expense_rule_effective_idx ON public.accounting_expense_rules
  (tenant_id,entity_id,unit_id,category_id,starts_on) WHERE approved_by IS NOT NULL;
CREATE TABLE public.accounting_expense_links (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, ledger_id uuid NOT NULL REFERENCES public.finance_ledger(id),
  expense_id uuid NOT NULL REFERENCES public.finance_expenses(id), rule_id uuid NOT NULL REFERENCES public.accounting_expense_rules(id),
  journal_id uuid NOT NULL, amount numeric(20,0) NOT NULL CHECK (amount>0),
  PRIMARY KEY (tenant_id,ledger_id), UNIQUE (tenant_id,expense_id), UNIQUE (tenant_id,entity_id,journal_id),
  FOREIGN KEY (tenant_id,entity_id,journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id) ON DELETE CASCADE
);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['accounting_expense_rules','accounting_expense_links'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',n);
  END LOOP;
END $$;
CREATE FUNCTION public.accounting_guard_expense_rule() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF OLD.approved_by IS NOT NULL THEN RAISE EXCEPTION 'Aturan disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_expense_rule BEFORE UPDATE OR DELETE ON public.accounting_expense_rules
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_expense_rule();
CREATE FUNCTION public.accounting_validate_expense_rule(t uuid,e uuid,d uuid,c uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=d
    AND kind='expense' AND active AND posting_allowed)
    OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=c
      AND kind IN ('asset','liability') AND active AND posting_allowed) THEN
    RAISE EXCEPTION 'Akun pengeluaran tidak valid' USING ERRCODE='23514'; END IF;
END $$;
CREATE FUNCTION public.accounting_guard_expense_post() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public AS $$
DECLARE link public.accounting_expense_links%ROWTYPE; rule public.accounting_expense_rules%ROWTYPE;
  expense public.finance_expenses%ROWTYPE; ledger public.finance_ledger%ROWTYPE;
BEGIN
  IF OLD.status<>'draft' OR NEW.status<>'posted' THEN RETURN NEW; END IF;
  SELECT * INTO link FROM public.accounting_expense_links WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id AND journal_id=NEW.id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  SELECT * INTO rule FROM public.accounting_expense_rules WHERE id=link.rule_id AND tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id;
  SELECT * INTO expense FROM public.finance_expenses WHERE tenant_id=NEW.tenant_id AND id=link.expense_id FOR SHARE;
  IF NOT FOUND OR expense.status<>'approved' OR expense.amount<>link.amount OR expense.unit_id IS DISTINCT FROM rule.unit_id
    OR expense.category_reference_id IS DISTINCT FROM rule.category_id OR expense.expense_date<>NEW.journal_date THEN
    RAISE EXCEPTION 'Pengeluaran sumber berubah' USING ERRCODE='55000'; END IF;
  SELECT * INTO ledger FROM public.finance_ledger WHERE tenant_id=NEW.tenant_id AND id=link.ledger_id FOR SHARE;
  IF NOT FOUND OR ledger.source_type<>'expense' OR ledger.entry_type<>'expense' OR ledger.source_id<>expense.id
    OR ledger.amount<>link.amount OR ledger.unit_id IS DISTINCT FROM rule.unit_id OR rule.approved_by IS NULL
    OR rule.starts_on>NEW.journal_date OR EXISTS (SELECT 1 FROM public.accounting_expense_rules z
      WHERE z.tenant_id=NEW.tenant_id AND z.entity_id=NEW.entity_id AND z.unit_id=rule.unit_id AND z.category_id=rule.category_id
        AND z.approved_by IS NOT NULL AND z.starts_on<=NEW.journal_date AND z.starts_on>rule.starts_on) THEN
    RAISE EXCEPTION 'Sumber atau aturan pengeluaran berubah' USING ERRCODE='55000'; END IF;
  PERFORM public.accounting_validate_expense_rule(NEW.tenant_id,NEW.entity_id,rule.debit_account_id,rule.credit_account_id);
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_expense_post BEFORE UPDATE OF status ON public.accounting_journals
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_expense_post();

CREATE FUNCTION public.accounting_expense_snapshot(t uuid,a uuid,r text,e uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object(
    'categories',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code) ORDER BY name)
      FROM public.tenant_reference_items WHERE tenant_id=t AND domain='finance_expense_category' AND status='active'),'[]'::jsonb),
    'rules',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.starts_on DESC) FROM public.accounting_expense_rules x
      WHERE x.tenant_id=t AND x.entity_id=e),'[]'::jsonb),
    'sources',coalesce((SELECT jsonb_agg(to_jsonb(x)||jsonb_build_object('amount',x.amount::text) ORDER BY x.expense_date DESC)
      FROM (SELECT g.id ledger_id,f.id expense_id,f.unit_id,f.category_reference_id category_id,f.expense_date,f.amount,
        EXISTS(SELECT 1 FROM public.accounting_expense_links l WHERE l.tenant_id=t AND l.ledger_id=g.id) linked
        FROM public.finance_ledger g JOIN public.finance_expenses f ON (f.tenant_id,f.id)=(g.tenant_id,g.source_id)
        JOIN public.accounting_entity_units u ON (u.tenant_id,u.unit_id)=(f.tenant_id,f.unit_id)
        WHERE g.tenant_id=t AND u.entity_id=e AND g.source_type='expense' AND g.entry_type='expense' AND f.status='approved'
          AND f.category_reference_id IS NOT NULL AND g.unit_id=f.unit_id AND g.amount=f.amount
        ORDER BY f.expense_date DESC,g.id LIMIT 200) x),'[]'::jsonb));
END $$;
CREATE FUNCTION public.accounting_expense_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(p->>'entityId')::uuid; act text:=p->>'action'; obj uuid; rule public.accounting_expense_rules%ROWTYPE;
  prev public.accounting_requests%ROWTYPE; result jsonb; jr jsonb; f public.finance_expenses%ROWTYPE; g public.finance_ledger%ROWTYPE;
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
    PERFORM public.accounting_validate_expense_rule(t,e,(p->>'debitAccountId')::uuid,(p->>'creditAccountId')::uuid);
    IF NOT EXISTS (SELECT 1 FROM public.tenant_reference_items WHERE tenant_id=t AND id=(p->>'categoryId')::uuid
      AND domain='finance_expense_category' AND status='active' AND (organization_unit_id IS NULL OR organization_unit_id=(p->>'unitId')::uuid)) THEN
      RAISE EXCEPTION 'Kategori pengeluaran tidak valid' USING ERRCODE='23514'; END IF;
    INSERT INTO public.accounting_expense_rules(tenant_id,entity_id,unit_id,category_id,debit_account_id,credit_account_id,fund_id,starts_on,rationale,created_by)
      VALUES(t,e,(p->>'unitId')::uuid,(p->>'categoryId')::uuid,(p->>'debitAccountId')::uuid,(p->>'creditAccountId')::uuid,
        nullif(p->>'fundId','')::uuid,(p->>'startsOn')::date,btrim(p->>'rationale'),a) RETURNING id INTO obj;
  WHEN 'approve_rule','discard_rule' THEN
    SELECT * INTO rule FROM public.accounting_expense_rules WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid FOR UPDATE;
    IF NOT FOUND OR rule.approved_by IS NOT NULL THEN RAISE EXCEPTION 'Rancangan aturan tidak tersedia' USING ERRCODE='55000'; END IF;
    obj:=rule.id;
    IF act='approve_rule' AND rule.created_by<>a THEN
      PERFORM public.accounting_validate_expense_rule(t,e,rule.debit_account_id,rule.credit_account_id);
      UPDATE public.accounting_expense_rules SET approved_by=a,approved_at=now() WHERE id=rule.id;
    ELSIF act='discard_rule' AND rule.created_by=a THEN DELETE FROM public.accounting_expense_rules WHERE id=rule.id;
    ELSE RAISE EXCEPTION 'Aturan memerlukan pengguna berbeda' USING ERRCODE='55000'; END IF;
  WHEN 'create_journal' THEN
    SELECT * INTO rule FROM public.accounting_expense_rules WHERE tenant_id=t AND entity_id=e AND id=(p->>'ruleId')::uuid AND approved_by IS NOT NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Aturan disetujui tidak ditemukan' USING ERRCODE='55000'; END IF;
    SELECT * INTO g FROM public.finance_ledger WHERE tenant_id=t AND id=(p->>'ledgerId')::uuid AND source_type='expense' AND entry_type='expense' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Buku operasional tidak ditemukan' USING ERRCODE='P0002'; END IF;
    SELECT * INTO f FROM public.finance_expenses WHERE tenant_id=t AND id=g.source_id FOR SHARE;
    IF NOT FOUND OR f.status<>'approved' OR f.amount<>g.amount OR f.amount<>trunc(f.amount) OR f.unit_id IS DISTINCT FROM g.unit_id
      OR f.unit_id IS DISTINCT FROM rule.unit_id OR f.category_reference_id IS DISTINCT FROM rule.category_id
      OR f.expense_date<rule.starts_on OR EXISTS (SELECT 1 FROM public.accounting_expense_rules z
        WHERE z.tenant_id=t AND z.entity_id=e AND z.unit_id=rule.unit_id AND z.category_id=rule.category_id
          AND z.approved_by IS NOT NULL AND z.starts_on<=f.expense_date AND z.starts_on>rule.starts_on) THEN
      RAISE EXCEPTION 'Pengeluaran tidak sesuai aturan' USING ERRCODE='55000'; END IF;
    IF EXISTS (SELECT 1 FROM public.accounting_expense_links WHERE tenant_id=t AND (ledger_id=g.id OR expense_id=f.id)) THEN
      RAISE EXCEPTION 'Pengeluaran sudah memiliki jurnal' USING ERRCODE='23505'; END IF;
    PERFORM public.accounting_validate_expense_rule(t,e,rule.debit_account_id,rule.credit_account_id);
    jr:=public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
      'date',f.expense_date,'description','Pengeluaran operasional','lines',jsonb_build_array(
        jsonb_build_object('accountId',rule.debit_account_id,'unitId',rule.unit_id,'fundId',rule.fund_id,'debit',trunc(f.amount)::text,'credit','0'),
        jsonb_build_object('accountId',rule.credit_account_id,'unitId',rule.unit_id,'fundId',rule.fund_id,'debit','0','credit',trunc(f.amount)::text))));
    obj:=(jr->>'id')::uuid;
    INSERT INTO public.accounting_expense_links VALUES(t,e,g.id,f.id,rule.id,obj,f.amount);
  ELSE RAISE EXCEPTION 'Tindakan tidak valid' USING ERRCODE='22023'; END CASE;
  result:=jsonb_build_object('success',true,'id',obj,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,p,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_guard_expense_rule(),public.accounting_validate_expense_rule(uuid,uuid,uuid,uuid),
  public.accounting_guard_expense_post(),public.accounting_expense_snapshot(uuid,uuid,text,uuid),
  public.accounting_expense_mutate(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_expense_snapshot(uuid,uuid,text,uuid),
  public.accounting_expense_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
