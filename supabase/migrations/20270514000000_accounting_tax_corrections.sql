-- Corrections retain the original register and require a posted reversal and independent approval.
BEGIN;
CREATE TABLE public.accounting_tax_voids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL, entry_id uuid NOT NULL,
  journal_id uuid NOT NULL, line_no integer NOT NULL, reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), approved_by uuid, approved_at timestamptz,
  canceled_at timestamptz,
  FOREIGN KEY(tenant_id,entity_id,entry_id) REFERENCES public.accounting_tax_entries(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,entity_id,journal_id,line_no) REFERENCES public.accounting_journal_lines(tenant_id,entity_id,journal_id,line_no),
  FOREIGN KEY(tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY(tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK((approved_by IS NULL AND approved_at IS NULL) OR
    (approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL AND canceled_at IS NULL))
);
CREATE UNIQUE INDEX accounting_tax_void_entry_active ON public.accounting_tax_voids(tenant_id,entity_id,entry_id) WHERE canceled_at IS NULL;
CREATE UNIQUE INDEX accounting_tax_void_line_active ON public.accounting_tax_voids(tenant_id,entity_id,journal_id,line_no) WHERE canceled_at IS NULL;
ALTER TABLE public.accounting_tax_voids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_tax_voids FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.accounting_tax_voids FROM PUBLIC,anon,authenticated,service_role;
ALTER FUNCTION public.accounting_tax_mutate(uuid,uuid,text,uuid,jsonb) RENAME TO accounting_tax_mutate_base;
REVOKE ALL ON FUNCTION public.accounting_tax_mutate_base(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.accounting_tax_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid; act text:=p->>'action'; v public.accounting_tax_voids%ROWTYPE; ent public.accounting_tax_entries%ROWTYPE;
  rule public.accounting_tax_rules%ROWTYPE; orig public.accounting_journal_lines%ROWTYPE;
  rev public.accounting_journal_lines%ROWTYPE; prior public.accounting_requests%ROWTYPE; obj uuid; result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  e:=nullif(p->>'entityId','')::uuid;
  IF act IN ('create_entry','settle') AND EXISTS (
    SELECT 1 FROM public.accounting_tax_settlements WHERE tenant_id=t AND entity_id=e
      AND journal_id=(p->>'journalId')::uuid AND line_no=(p->>'lineNo')::integer
    UNION ALL SELECT 1 FROM public.accounting_tax_voids WHERE tenant_id=t AND entity_id=e AND canceled_at IS NULL
      AND journal_id=(p->>'journalId')::uuid AND line_no=(p->>'lineNo')::integer
  ) THEN RAISE EXCEPTION 'Baris jurnal sudah digunakan' USING ERRCODE='23505'; END IF;
  IF act='settle' AND EXISTS (SELECT 1 FROM public.accounting_tax_voids WHERE tenant_id=t AND entity_id=e
    AND entry_id=(p->>'id')::uuid AND canceled_at IS NULL) THEN
    RAISE EXCEPTION 'Catatan sedang dikoreksi' USING ERRCODE='55000'; END IF;
  IF act='settle' AND EXISTS (SELECT 1 FROM public.accounting_tax_entries WHERE tenant_id=t AND entity_id=e
    AND journal_id=(p->>'journalId')::uuid AND line_no=(p->>'lineNo')::integer) THEN
    RAISE EXCEPTION 'Baris jurnal sudah tercatat sebagai pajak' USING ERRCODE='23505'; END IF;
  IF act NOT IN ('request_void','approve_void','cancel_void') OR act IS NULL THEN
    RETURN public.accounting_tax_mutate_base(t,a,r,req,p);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF act='request_void' THEN
    SELECT * INTO ent FROM public.accounting_tax_entries WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid AND approved_by IS NOT NULL;
    IF NOT FOUND OR EXISTS (SELECT 1 FROM public.accounting_tax_settlements WHERE tenant_id=t AND entity_id=e AND entry_id=ent.id) THEN
      RAISE EXCEPTION 'Catatan tidak dapat dikoreksi setelah pelunasan' USING ERRCODE='55000'; END IF;
    SELECT * INTO orig FROM public.accounting_journal_lines WHERE tenant_id=t AND entity_id=e AND journal_id=ent.journal_id AND line_no=ent.line_no;
    SELECT l.* INTO rev FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
      WHERE l.tenant_id=t AND l.entity_id=e AND l.journal_id=(p->>'journalId')::uuid AND l.line_no=(p->>'lineNo')::integer
        AND j.status='posted' AND j.reversal_of=ent.journal_id AND j.journal_date>=ent.tax_date;
    IF NOT FOUND OR rev.account_id<>orig.account_id OR rev.debit<>orig.credit OR rev.credit<>orig.debit OR EXISTS
      (SELECT 1 FROM public.accounting_tax_entries WHERE tenant_id=t AND entity_id=e AND journal_id=rev.journal_id AND line_no=rev.line_no)
      OR EXISTS (SELECT 1 FROM public.accounting_tax_settlements WHERE tenant_id=t AND entity_id=e AND journal_id=rev.journal_id AND line_no=rev.line_no) THEN
      RAISE EXCEPTION 'Jurnal pembalik tidak sesuai' USING ERRCODE='23514'; END IF;
    INSERT INTO public.accounting_tax_voids(tenant_id,entity_id,entry_id,journal_id,line_no,reason,created_by)
      VALUES(t,e,ent.id,rev.journal_id,rev.line_no,btrim(p->>'reason'),a) RETURNING id INTO obj;
  ELSIF act='approve_void' THEN
    UPDATE public.accounting_tax_voids SET approved_by=a,approved_at=now()
      WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid AND created_by<>a AND approved_by IS NULL AND canceled_at IS NULL RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Koreksi memerlukan penyetuju lain' USING ERRCODE='55000'; END IF;
  ELSE
    UPDATE public.accounting_tax_voids SET canceled_at=now() WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid
      AND created_by=a AND approved_by IS NULL AND canceled_at IS NULL RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Koreksi tidak dapat dibatalkan' USING ERRCODE='55000'; END IF;
  END IF;
  result:=jsonb_build_object('success',true,'id',obj);
  INSERT INTO public.accounting_requests VALUES(t,req,a,p,result,now());
  RETURN result;
END $$;

ALTER FUNCTION public.accounting_tax_report(uuid,uuid,text,uuid,date,date,integer) RENAME TO accounting_tax_report_base;
REVOKE ALL ON FUNCTION public.accounting_tax_report_base(uuid,uuid,text,uuid,date,date,integer) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.accounting_tax_report(t uuid,a uuid,r text,e uuid,starts date,ends date,off integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb; items jsonb;
BEGIN
  result:=public.accounting_tax_report_base(t,a,r,e,starts,ends,off);
  SELECT coalesce(jsonb_agg(item||CASE WHEN v.id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(
    'void_id',v.id,'void_by',v.created_by,'void_approved',v.approved_at,
    'voided',v.approved_at IS NOT NULL AND j.journal_date<=ends,
    'outstanding',CASE WHEN v.approved_at IS NOT NULL AND j.journal_date<=ends THEN '0' ELSE item->>'outstanding' END) END
    ORDER BY item->>'tax_date',item->>'id'),'[]'::jsonb) INTO items
  FROM jsonb_array_elements(result->'entries') item
  LEFT JOIN public.accounting_tax_voids v ON v.tenant_id=t AND v.entity_id=e AND v.entry_id=(item->>'id')::uuid AND v.canceled_at IS NULL
  LEFT JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(v.tenant_id,v.entity_id,v.journal_id);
  RETURN result||jsonb_build_object('entries',items,'revision',(result->>'revision')||':'||
    (SELECT md5(coalesce(string_agg(to_jsonb(v)::text,'|' ORDER BY v.id),''))
     FROM public.accounting_tax_voids v JOIN public.accounting_tax_entries z
       ON (z.tenant_id,z.entity_id,z.id)=(v.tenant_id,v.entity_id,v.entry_id)
     WHERE v.tenant_id=t AND v.entity_id=e AND z.tax_date BETWEEN starts AND ends));
END $$;
REVOKE ALL ON FUNCTION public.accounting_tax_mutate(uuid,uuid,text,uuid,jsonb),
  public.accounting_tax_report(uuid,uuid,text,uuid,date,date,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_tax_mutate(uuid,uuid,text,uuid,jsonb),
  public.accounting_tax_report(uuid,uuid,text,uuid,date,date,integer) TO service_role;
COMMIT;
