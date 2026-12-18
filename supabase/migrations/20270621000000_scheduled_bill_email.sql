-- Explicitly scheduled, tenant-scoped billing reminders. No email is sent by SQL.
BEGIN;
CREATE TABLE public.finance_bill_email_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL,
  bill_id uuid NOT NULL, recipient_user_id uuid NOT NULL, requested_by uuid NOT NULL,
  due_date date NOT NULL, scheduled_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','leased','sent','cancelled','failed','review')),
  lease uuid, lease_until timestamptz, first_attempt_at timestamptz, email_hash text,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts>=0), next_attempt_at timestamptz NOT NULL DEFAULT now(),
  provider_id text, created_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz,
  UNIQUE(tenant_id,bill_id,recipient_user_id,due_date),
  FOREIGN KEY(tenant_id,bill_id) REFERENCES public.finance_bills(tenant_id,id),
  FOREIGN KEY(tenant_id,recipient_user_id) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY(tenant_id,requested_by) REFERENCES public.profiles(tenant_id,user_id)
);
CREATE INDEX finance_bill_email_due_idx ON public.finance_bill_email_jobs(tenant_id,next_attempt_at,scheduled_at)
  WHERE status IN ('queued','leased');
ALTER TABLE public.finance_bill_email_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_bill_email_jobs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_bill_email_jobs FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.finance_bill_email_jobs TO service_role;

CREATE FUNCTION public.finance_bill_email_actor(t uuid,a uuid,r text) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.finance_waiver_actor(t,a,r);
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.tenant_id=t AND p.user_id=a AND (
    p.module_permissions->>'finance'='false' OR p.module_permissions->>'finance.tab.bills'='false'
    OR p.module_permissions->>'finance.field.student-billing'='false'
    OR p.module_permissions->>'finance.action.schedule-bill-email'='false')) THEN
    RAISE EXCEPTION 'Akses pengingat ditolak' USING ERRCODE='42501';
  END IF;
END $$;

-- The verified login mapping is the authority for the recipient address.
CREATE FUNCTION public.finance_bill_email_recipient(t uuid,b uuid,u uuid,d date)
-- Read only the verified address through a restricted definer function.
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT lower(btrim(a.email)) FROM public.finance_bills bill
  JOIN public.guardian_students gs ON gs.tenant_id=bill.tenant_id AND gs.student_id=bill.student_id
  JOIN public.guardians g ON (g.tenant_id,g.id)=(gs.tenant_id,gs.guardian_id)
  JOIN public.guardian_user_accounts gu ON (gu.tenant_id,gu.guardian_id)=(g.tenant_id,g.id)
  JOIN public.profiles p ON (p.tenant_id,p.user_id)=(gu.tenant_id,gu.user_id)
  JOIN auth.users a ON a.id=p.user_id
  JOIN public.tenants tnt ON tnt.id=bill.tenant_id
  WHERE bill.tenant_id=t AND bill.id=b AND gu.user_id=u AND bill.due_date=d
    AND bill.status IN ('unpaid','partial') AND bill.amount>bill.paid_amount
    AND gu.status='active' AND p.status='active' AND p.role::text='wali_santri'
    AND lower(btrim(g.status)) IN ('active','aktif') AND tnt.status='active'
    AND a.email_confirmed_at IS NOT NULL AND a.deleted_at IS NULL
    AND a.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  LIMIT 1
$$;

CREATE FUNCTION public.schedule_finance_bill_email(t uuid,a uuid,r text,b uuid,when_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE due date; n integer;
BEGIN
  PERFORM public.finance_bill_email_actor(t,a,r);
  IF when_at IS NULL OR when_at<now()-interval '5 minutes' OR when_at>now()+interval '30 days' THEN
    RAISE EXCEPTION 'Jadwal pengingat tidak valid' USING ERRCODE='22023'; END IF;
  SELECT due_date INTO due FROM public.finance_bills WHERE tenant_id=t AND id=b
    AND status IN ('unpaid','partial') AND amount>paid_amount AND student_id IS NOT NULL FOR SHARE;
  IF NOT FOUND OR due IS NULL THEN RAISE EXCEPTION 'Tagihan tidak memenuhi syarat' USING ERRCODE='23514'; END IF;
  INSERT INTO public.finance_bill_email_jobs(tenant_id,bill_id,recipient_user_id,requested_by,due_date,scheduled_at)
    SELECT DISTINCT t,b,gu.user_id,a,due,when_at
    FROM public.finance_bills bill JOIN public.guardian_students gs
      ON (gs.tenant_id,gs.student_id)=(bill.tenant_id,bill.student_id)
    JOIN public.guardian_user_accounts gu ON (gu.tenant_id,gu.guardian_id)=(gs.tenant_id,gs.guardian_id)
    WHERE bill.tenant_id=t AND bill.id=b AND public.finance_bill_email_recipient(t,b,gu.user_id,due) IS NOT NULL
    ON CONFLICT (tenant_id,bill_id,recipient_user_id,due_date) DO NOTHING;
  GET DIAGNOSTICS n=ROW_COUNT;
  RETURN jsonb_build_object('queued',n);
END $$;

CREATE FUNCTION public.finance_bill_email_list(t uuid,a uuid,r text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.finance_bill_email_actor(t,a,r);
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(j) ORDER BY j.created_at DESC) FROM (
    SELECT id,bill_id,due_date,scheduled_at,status,created_at,sent_at FROM public.finance_bill_email_jobs
    WHERE tenant_id=t ORDER BY created_at DESC,id LIMIT 100
  ) j),'[]'::jsonb);
END $$;
CREATE FUNCTION public.cancel_finance_bill_email(t uuid,a uuid,r text,j uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.finance_bill_email_actor(t,a,r);
  UPDATE public.finance_bill_email_jobs SET status='cancelled'
    WHERE tenant_id=t AND id=j AND status='queued' AND first_attempt_at IS NULL;
  RETURN FOUND;
END $$;

-- Leases serialize workers. Revalidate the bill, recipient and requester before each attempt.
CREATE FUNCTION public.claim_finance_bill_email(tenants uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE j public.finance_bill_email_jobs%ROWTYPE; addr text; permitted boolean;
BEGIN
  IF tenants IS NULL OR cardinality(tenants)=0 THEN RETURN NULL; END IF;
  FOR j IN SELECT * FROM public.finance_bill_email_jobs q WHERE q.tenant_id=ANY(tenants)
    AND q.scheduled_at<=now() AND q.next_attempt_at<=now()
    AND (q.status='queued' OR (q.status='leased' AND q.lease_until<now()))
    ORDER BY q.scheduled_at,q.id FOR UPDATE SKIP LOCKED LIMIT 20
  LOOP
    BEGIN
      PERFORM public.finance_bill_email_actor(j.tenant_id,j.requested_by,
        (SELECT lower(p.role::text) FROM public.profiles p WHERE p.tenant_id=j.tenant_id AND p.user_id=j.requested_by));
      permitted:=true;
    EXCEPTION WHEN insufficient_privilege THEN permitted:=false;
    END;
    addr:=public.finance_bill_email_recipient(j.tenant_id,j.bill_id,j.recipient_user_id,j.due_date);
    IF NOT permitted OR addr IS NULL THEN
      UPDATE public.finance_bill_email_jobs SET status='cancelled',lease=NULL,lease_until=NULL WHERE id=j.id;
      CONTINUE;
    END IF;
    IF (j.first_attempt_at IS NOT NULL AND j.first_attempt_at<now()-interval '23 hours')
      OR (j.email_hash IS NOT NULL AND j.email_hash<>md5(addr)) THEN
      UPDATE public.finance_bill_email_jobs SET status='review',lease=NULL,lease_until=NULL WHERE id=j.id;
      CONTINUE;
    END IF;
    UPDATE public.finance_bill_email_jobs SET status='leased',lease=gen_random_uuid(),lease_until=now()+interval '60 seconds',
      first_attempt_at=coalesce(first_attempt_at,now()),email_hash=coalesce(email_hash,md5(addr)),attempts=attempts+1
      WHERE id=j.id RETURNING * INTO j;
    RETURN jsonb_build_object('id',j.id,'lease',j.lease,'email',addr);
  END LOOP;
  RETURN NULL;
END $$;
CREATE FUNCTION public.finish_finance_bill_email(j uuid,l uuid,outcome text,provider text) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  IF outcome NOT IN ('sent','retry','failed','review') OR outcome IS NULL THEN
    RAISE EXCEPTION 'Hasil pengiriman tidak valid' USING ERRCODE='22023'; END IF;
  UPDATE public.finance_bill_email_jobs SET status=CASE WHEN outcome='retry' THEN 'queued' ELSE outcome END,
    provider_id=CASE WHEN outcome='sent' THEN left(provider,180) ELSE provider_id END,
    sent_at=CASE WHEN outcome='sent' THEN now() ELSE sent_at END,
    next_attempt_at=CASE WHEN outcome='retry' THEN now()+interval '5 minutes' ELSE next_attempt_at END,
    lease=NULL,lease_until=NULL
    WHERE id=j AND status='leased' AND lease=l;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.finance_bill_email_actor(uuid,uuid,text),
 public.finance_bill_email_recipient(uuid,uuid,uuid,date),
 public.schedule_finance_bill_email(uuid,uuid,text,uuid,timestamptz),
 public.finance_bill_email_list(uuid,uuid,text), public.cancel_finance_bill_email(uuid,uuid,text,uuid),
 public.claim_finance_bill_email(uuid[]), public.finish_finance_bill_email(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finance_bill_email_actor(uuid,uuid,text),
 public.finance_bill_email_recipient(uuid,uuid,uuid,date),
 public.schedule_finance_bill_email(uuid,uuid,text,uuid,timestamptz),
 public.finance_bill_email_list(uuid,uuid,text), public.cancel_finance_bill_email(uuid,uuid,text,uuid),
 public.claim_finance_bill_email(uuid[]), public.finish_finance_bill_email(uuid,uuid,text,text) TO service_role;
COMMIT;
