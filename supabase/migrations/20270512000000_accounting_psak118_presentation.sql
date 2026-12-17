-- Versioned presentation policies. Classification is an accounting judgment.
BEGIN;
CREATE TABLE public.accounting_presentation_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  version integer NOT NULL CHECK(version>0), name text NOT NULL CHECK(length(btrim(name)) BETWEEN 3 AND 160),
  rationale text NOT NULL CHECK(length(btrim(rationale)) BETWEEN 3 AND 20000),
  created_by uuid NOT NULL, approved_by uuid, approved_at timestamptz,
  UNIQUE(tenant_id,entity_id,id), UNIQUE(tenant_id,entity_id,version),
  FOREIGN KEY(tenant_id,entity_id) REFERENCES public.accounting_entities(tenant_id,id),
  FOREIGN KEY(tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY(tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK((approved_by IS NULL AND approved_at IS NULL) OR
    (approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE TABLE public.accounting_presentation_accounts (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, policy_id uuid NOT NULL, account_id uuid NOT NULL,
  category text NOT NULL CHECK(category IN ('operating','investing','financing','income_tax','discontinued',
    'oci_reclassifiable','oci_nonreclassifiable')),
  PRIMARY KEY(tenant_id,entity_id,policy_id,account_id),
  FOREIGN KEY(tenant_id,entity_id,policy_id) REFERENCES public.accounting_presentation_policies(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,entity_id,account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id)
);
ALTER TABLE public.accounting_presentation_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_presentation_policies FORCE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_presentation_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_presentation_accounts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.accounting_presentation_policies,public.accounting_presentation_accounts FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.accounting_presentation_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid; pol uuid; m jsonb; prior public.accounting_requests%ROWTYPE; result jsonb; v integer;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  e := nullif(p->>'entityId','')::uuid;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF p->>'action'='create' THEN
    IF jsonb_typeof(p->'mappings') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'mappings') NOT BETWEEN 1 AND 1000 THEN
      RAISE EXCEPTION 'Pemetaan diperlukan' USING ERRCODE='22023'; END IF;
    SELECT coalesce(max(version),0)+1 INTO v FROM public.accounting_presentation_policies WHERE tenant_id=t AND entity_id=e;
    INSERT INTO public.accounting_presentation_policies(tenant_id,entity_id,version,name,rationale,created_by)
      VALUES(t,e,v,btrim(p->>'name'),btrim(p->>'rationale'),a) RETURNING id INTO pol;
    FOR m IN SELECT value FROM jsonb_array_elements(p->'mappings') LOOP
      IF NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e
        AND id=(m->>'accountId')::uuid AND kind IN ('income','expense') AND posting_allowed AND active) THEN
        RAISE EXCEPTION 'Akun penyajian tidak valid' USING ERRCODE='23514'; END IF;
      INSERT INTO public.accounting_presentation_accounts VALUES(t,e,pol,(m->>'accountId')::uuid,m->>'category');
    END LOOP;
  ELSIF p->>'action'='approve' THEN
    UPDATE public.accounting_presentation_policies SET approved_by=a,approved_at=now()
      WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid AND approved_by IS NULL AND created_by<>a RETURNING id INTO pol;
    IF NOT FOUND THEN RAISE EXCEPTION 'Kebijakan memerlukan penyetuju lain' USING ERRCODE='55000'; END IF;
  ELSE RAISE EXCEPTION 'Tindakan tidak valid' USING ERRCODE='22023'; END IF;
  result := jsonb_build_object('success',true,'id',pol);
  INSERT INTO public.accounting_requests VALUES(t,req,a,p,result,now());
  RETURN result;
END $$;

CREATE FUNCTION public.accounting_presentation_report(t uuid,a uuid,r text,e uuid,pol uuid,per uuid,prev uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF pol IS NULL THEN
    RETURN jsonb_build_object('policies',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY version DESC)
      FROM public.accounting_presentation_policies p WHERE tenant_id=t AND entity_id=e),'[]'::jsonb));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_presentation_policies WHERE tenant_id=t AND entity_id=e AND id=pol AND approved_by IS NOT NULL)
    OR NOT EXISTS (SELECT 1 FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e AND id=per)
    OR (prev IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.accounting_periods x JOIN public.accounting_periods y
      ON (y.tenant_id,y.entity_id,y.id)=(t,e,per) WHERE x.tenant_id=t AND x.entity_id=e AND x.id=prev AND x.ends_on<y.starts_on)) THEN
    RAISE EXCEPTION 'Kebijakan atau periode tidak valid' USING ERRCODE='22023'; END IF;
  WITH amounts AS (
    SELECT l.account_id,
      coalesce(sum(l.credit-l.debit) FILTER(WHERE j.period_id=per),0) current_amount,
      coalesce(sum(l.credit-l.debit) FILTER(WHERE j.period_id=prev),0) previous_amount
    FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(l.tenant_id,l.entity_id,l.account_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND j.status='posted' AND j.period_id IN (per,prev)
      AND ac.kind IN ('income','expense') GROUP BY l.account_id
  ), classified AS (
    SELECT ac.code,ac.name,m.category,am.current_amount,am.previous_amount FROM amounts am
    JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(t,e,am.account_id)
    LEFT JOIN public.accounting_presentation_accounts m ON (m.tenant_id,m.entity_id,m.policy_id,m.account_id)=(t,e,pol,am.account_id)
  )
  SELECT jsonb_build_object('policy', (SELECT to_jsonb(p) FROM public.accounting_presentation_policies p WHERE tenant_id=t AND entity_id=e AND id=pol),
    'period', (SELECT name FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e AND id=per),
    'previous', (SELECT name FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e AND id=prev),
    'unmapped', count(*) FILTER(WHERE category IS NULL AND (current_amount<>0 OR previous_amount<>0)),
    'rows',coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('current_amount',current_amount::text,'previous_amount',previous_amount::text)
      ORDER BY category,code),'[]'::jsonb)) INTO result FROM classified c;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_presentation_mutate(uuid,uuid,text,uuid,jsonb),
  public.accounting_presentation_report(uuid,uuid,text,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_presentation_mutate(uuid,uuid,text,uuid,jsonb),
  public.accounting_presentation_report(uuid,uuid,text,uuid,uuid,uuid,uuid) TO service_role;
COMMIT;
