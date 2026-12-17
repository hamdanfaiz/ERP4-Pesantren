-- Compare approved RKAT allocations with posted GL expenses using reviewed mappings.
BEGIN;
CREATE TABLE public.accounting_budget_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  plan_id uuid NOT NULL, line_id uuid NOT NULL, account_id uuid NOT NULL,
  rationale text NOT NULL CHECK (length(btrim(rationale)) BETWEEN 3 AND 1000),
  created_by uuid NOT NULL, approved_by uuid, approved_at timestamptz,
  UNIQUE (tenant_id,entity_id,plan_id,line_id), UNIQUE (tenant_id,entity_id,plan_id,account_id),
  FOREIGN KEY (tenant_id,entity_id) REFERENCES public.accounting_entities(tenant_id,id),
  FOREIGN KEY (tenant_id,plan_id) REFERENCES public.finance_budget_plans(tenant_id,id),
  FOREIGN KEY (tenant_id,line_id) REFERENCES public.finance_budget_lines(tenant_id,id),
  FOREIGN KEY (tenant_id,entity_id,account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK ((approved_by IS NULL AND approved_at IS NULL) OR
    (approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
ALTER TABLE public.accounting_budget_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_budget_mappings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.accounting_budget_mappings FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.accounting_guard_budget_mapping() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
BEGIN
  IF OLD.approved_by IS NOT NULL THEN RAISE EXCEPTION 'Pemetaan disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_budget_mapping BEFORE UPDATE OR DELETE ON public.accounting_budget_mappings
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_budget_mapping();

CREATE FUNCTION public.accounting_budget_snapshot(t uuid,a uuid,r text,e uuid,plan uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE selected_plan public.finance_budget_plans%ROWTYPE;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF plan IS NULL THEN
    RETURN jsonb_build_object('plans',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.period_label,
      'code',u.code,'start',p.period_start,'end',p.period_end) ORDER BY p.period_start DESC)
      FROM public.finance_budget_plans p JOIN public.accounting_entity_units eu ON (eu.tenant_id,eu.unit_id)=(p.tenant_id,p.unit_id)
      JOIN public.organization_units u ON (u.tenant_id,u.id)=(p.tenant_id,p.unit_id)
      WHERE p.tenant_id=t AND eu.entity_id=e AND p.status IN ('approved','closed')),'[]'::jsonb));
  END IF;
  SELECT * INTO selected_plan FROM public.finance_budget_plans b WHERE b.tenant_id=t AND b.id=plan AND b.status IN ('approved','closed')
    AND EXISTS (SELECT 1 FROM public.accounting_entity_units WHERE tenant_id=t AND entity_id=e AND unit_id=b.unit_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'RKAT tidak ditemukan pada badan hukum' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object('planId',plan,'unitId',selected_plan.unit_id,'start',selected_plan.period_start,'end',selected_plan.period_end,
    'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'category',l.category,'allocated',l.allocated_amount::text,
      'mapping',CASE WHEN m.id IS NULL THEN NULL ELSE jsonb_build_object('id',m.id,'accountId',m.account_id,
        'rationale',m.rationale,'createdBy',m.created_by,'approvedBy',m.approved_by) END,
      'actual',CASE WHEN m.approved_by IS NULL THEN NULL ELSE coalesce((SELECT sum(jl.debit-jl.credit)::text
        FROM public.accounting_journal_lines jl JOIN public.accounting_journals j
          ON (j.tenant_id,j.entity_id,j.id)=(jl.tenant_id,jl.entity_id,jl.journal_id)
        WHERE jl.tenant_id=t AND jl.entity_id=e AND jl.unit_id=selected_plan.unit_id AND jl.account_id=m.account_id
          AND j.status='posted' AND j.journal_date BETWEEN selected_plan.period_start AND selected_plan.period_end),'0') END)
      ORDER BY l.category,l.id) FROM public.finance_budget_lines l LEFT JOIN public.accounting_budget_mappings m
      ON (m.tenant_id,m.entity_id,m.plan_id,m.line_id)=(t,e,plan,l.id)
      WHERE l.tenant_id=t AND l.plan_id=plan),'[]'::jsonb));
END $$;

CREATE FUNCTION public.accounting_budget_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(p->>'entityId')::uuid; act text:=p->>'action'; id_map uuid; m public.accounting_budget_mappings%ROWTYPE;
  prior public.accounting_requests%ROWTYPE; result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF act='create_mapping' THEN
    IF NOT EXISTS (SELECT 1 FROM public.finance_budget_lines l JOIN public.finance_budget_plans b
      ON (b.tenant_id,b.id)=(l.tenant_id,l.plan_id) JOIN public.accounting_entity_units eu
      ON (eu.tenant_id,eu.unit_id)=(b.tenant_id,b.unit_id)
      WHERE l.tenant_id=t AND l.id=(p->>'lineId')::uuid AND b.id=(p->>'planId')::uuid
        AND b.status IN ('approved','closed') AND eu.entity_id=e)
      OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e
        AND id=(p->>'accountId')::uuid AND kind='expense' AND active AND posting_allowed) THEN
      RAISE EXCEPTION 'RKAT atau akun beban tidak valid' USING ERRCODE='23514'; END IF;
    INSERT INTO public.accounting_budget_mappings(tenant_id,entity_id,plan_id,line_id,account_id,rationale,created_by)
      VALUES(t,e,(p->>'planId')::uuid,(p->>'lineId')::uuid,(p->>'accountId')::uuid,btrim(p->>'rationale'),a) RETURNING id INTO id_map;
  ELSE
    SELECT * INTO m FROM public.accounting_budget_mappings WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid FOR UPDATE;
    IF NOT FOUND OR m.approved_by IS NOT NULL THEN RAISE EXCEPTION 'Rancangan pemetaan tidak tersedia' USING ERRCODE='55000'; END IF;
    id_map:=m.id;
    IF act='approve_mapping' AND m.created_by<>a THEN
      UPDATE public.accounting_budget_mappings SET approved_by=a,approved_at=now() WHERE id=m.id;
    ELSIF act='discard_mapping' AND m.created_by=a THEN DELETE FROM public.accounting_budget_mappings WHERE id=m.id;
    ELSE RAISE EXCEPTION 'Pemetaan memerlukan pengguna berbeda' USING ERRCODE='55000'; END IF;
  END IF;
  result:=jsonb_build_object('success',true,'id',id_map,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,p,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_guard_budget_mapping(), public.accounting_budget_snapshot(uuid,uuid,text,uuid,uuid),
  public.accounting_budget_mutate(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_budget_snapshot(uuid,uuid,text,uuid,uuid),
  public.accounting_budget_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
