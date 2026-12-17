-- Approved, dated expense limits for externally restricted funds.
BEGIN;
CREATE TABLE public.accounting_fund_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL, fund_id uuid NOT NULL,
  account_id uuid NOT NULL, starts_on date NOT NULL, ends_on date NOT NULL, ceiling numeric(20,0) NOT NULL CHECK (ceiling>0),
  evidence text NOT NULL CHECK (length(btrim(evidence)) BETWEEN 3 AND 1000),
  created_by uuid NOT NULL, approved_by uuid, approved_at timestamptz,
  FOREIGN KEY (tenant_id,entity_id,fund_id) REFERENCES public.accounting_funds(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK (ends_on>=starts_on),
  CHECK ((approved_by IS NULL AND approved_at IS NULL) OR
    (approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE INDEX accounting_fund_rules_lookup_idx ON public.accounting_fund_rules(tenant_id,entity_id,fund_id,account_id,starts_on,ends_on);
ALTER TABLE public.accounting_fund_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_fund_rules FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.accounting_fund_rules FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.accounting_guard_fund_rule() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF OLD.approved_by IS NOT NULL THEN RAISE EXCEPTION 'Aturan dana disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_fund_rule BEFORE UPDATE OR DELETE ON public.accounting_fund_rules
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_fund_rule();

CREATE FUNCTION public.accounting_guard_fund_post() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public AS $$
DECLARE x record; rule public.accounting_fund_rules%ROWTYPE; spent numeric; original_date date;
BEGIN
  IF OLD.status<>'draft' OR NEW.status<>'posted' THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text,71342));
  FOR x IN SELECT l.fund_id,l.account_id,sum(l.debit-l.credit) AS change
    FROM public.accounting_journal_lines l JOIN public.accounting_funds f
      ON (f.tenant_id,f.entity_id,f.id)=(l.tenant_id,l.entity_id,l.fund_id)
      JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(l.tenant_id,l.entity_id,l.account_id)
    WHERE l.tenant_id=NEW.tenant_id AND l.entity_id=NEW.entity_id AND l.journal_id=NEW.id
      AND f.restriction<>'unrestricted' AND ac.kind='expense'
    GROUP BY l.fund_id,l.account_id
  LOOP
    SELECT * INTO rule FROM public.accounting_fund_rules WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id
      AND fund_id=x.fund_id AND account_id=x.account_id AND approved_by IS NOT NULL
      AND NEW.journal_date BETWEEN starts_on AND ends_on;
    IF NOT FOUND THEN RAISE EXCEPTION 'Penggunaan dana belum memiliki aturan yang disetujui' USING ERRCODE='55000'; END IF;
    IF x.change<0 THEN
      SELECT journal_date INTO original_date FROM public.accounting_journals WHERE tenant_id=NEW.tenant_id
        AND entity_id=NEW.entity_id AND id=NEW.reversal_of AND status='posted';
      IF original_date IS NULL OR original_date NOT BETWEEN rule.starts_on AND rule.ends_on THEN
        RAISE EXCEPTION 'Pengurangan penggunaan dana harus melalui pembalikan dalam masa aturan' USING ERRCODE='55000'; END IF;
    END IF;
    SELECT coalesce(sum(l.debit-l.credit),0) INTO spent FROM public.accounting_journal_lines l
      JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
      WHERE l.tenant_id=NEW.tenant_id AND l.entity_id=NEW.entity_id AND l.fund_id=x.fund_id AND l.account_id=x.account_id
        AND j.status='posted' AND j.journal_date BETWEEN rule.starts_on AND rule.ends_on;
    IF spent+x.change>rule.ceiling OR spent+x.change<0 THEN
      RAISE EXCEPTION 'Penggunaan melampaui batas dana yang disetujui' USING ERRCODE='55000'; END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_fund_post BEFORE UPDATE OF status ON public.accounting_journals
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_fund_post();

CREATE FUNCTION public.accounting_fund_snapshot(t uuid,a uuid,r text,e uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object(
    'funds',coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'name',f.name,'restriction',f.restriction,
      'terms',f.terms,'income',coalesce((SELECT sum(l.credit-l.debit)::text FROM public.accounting_journal_lines l
        JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
        JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(l.tenant_id,l.entity_id,l.account_id)
        WHERE l.tenant_id=t AND l.entity_id=e AND l.fund_id=f.id AND j.status='posted' AND ac.kind='income'),'0'),
      'expense',coalesce((SELECT sum(l.debit-l.credit)::text FROM public.accounting_journal_lines l
        JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
        JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(l.tenant_id,l.entity_id,l.account_id)
        WHERE l.tenant_id=t AND l.entity_id=e AND l.fund_id=f.id AND j.status='posted' AND ac.kind='expense'),'0'))
      ORDER BY f.code) FROM public.accounting_funds f WHERE f.tenant_id=t AND f.entity_id=e),'[]'::jsonb),
    'rules',coalesce((SELECT jsonb_agg(to_jsonb(x)||jsonb_build_object('ceiling',x.ceiling::text) ORDER BY x.starts_on DESC)
      FROM public.accounting_fund_rules x WHERE x.tenant_id=t AND x.entity_id=e),'[]'::jsonb));
END $$;

CREATE FUNCTION public.accounting_fund_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(p->>'entityId')::uuid; act text:=p->>'action'; obj uuid; rule public.accounting_fund_rules%ROWTYPE;
  prev public.accounting_requests%ROWTYPE; result jsonb; cap numeric;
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
  IF act='create_rule' THEN
    cap:=(p->>'ceiling')::numeric;
    IF cap IS NULL OR cap<=0 OR cap<>trunc(cap) OR cap>99999999999999
      OR NOT EXISTS (SELECT 1 FROM public.accounting_funds WHERE tenant_id=t AND entity_id=e AND id=(p->>'fundId')::uuid AND restriction='external')
      OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e
        AND id=(p->>'accountId')::uuid AND kind='expense' AND active AND posting_allowed) THEN
      RAISE EXCEPTION 'Dana, akun atau batas tidak valid' USING ERRCODE='23514'; END IF;
    INSERT INTO public.accounting_fund_rules(tenant_id,entity_id,fund_id,account_id,starts_on,ends_on,ceiling,evidence,created_by)
      VALUES(t,e,(p->>'fundId')::uuid,(p->>'accountId')::uuid,(p->>'startsOn')::date,(p->>'endsOn')::date,cap,btrim(p->>'evidence'),a)
      RETURNING id INTO obj;
  ELSE
    SELECT * INTO rule FROM public.accounting_fund_rules WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid FOR UPDATE;
    IF NOT FOUND OR rule.approved_by IS NOT NULL THEN RAISE EXCEPTION 'Rancangan aturan tidak tersedia' USING ERRCODE='55000'; END IF;
    obj:=rule.id;
    IF act='approve_rule' AND rule.created_by<>a THEN
      IF EXISTS (SELECT 1 FROM public.accounting_fund_rules z WHERE z.tenant_id=t AND z.entity_id=e AND z.fund_id=rule.fund_id
        AND z.account_id=rule.account_id AND z.approved_by IS NOT NULL AND daterange(z.starts_on,z.ends_on,'[]') && daterange(rule.starts_on,rule.ends_on,'[]')) THEN
        RAISE EXCEPTION 'Periode aturan dana bertumpang tindih' USING ERRCODE='55000'; END IF;
      UPDATE public.accounting_fund_rules SET approved_by=a,approved_at=now() WHERE id=rule.id;
    ELSIF act='discard_rule' AND rule.created_by=a THEN DELETE FROM public.accounting_fund_rules WHERE id=rule.id;
    ELSE RAISE EXCEPTION 'Aturan memerlukan pengguna berbeda' USING ERRCODE='55000'; END IF;
  END IF;
  result:=jsonb_build_object('success',true,'id',obj,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,p,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_guard_fund_rule(),public.accounting_guard_fund_post(),
  public.accounting_fund_snapshot(uuid,uuid,text,uuid),public.accounting_fund_mutate(uuid,uuid,text,uuid,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_fund_snapshot(uuid,uuid,text,uuid),
  public.accounting_fund_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
