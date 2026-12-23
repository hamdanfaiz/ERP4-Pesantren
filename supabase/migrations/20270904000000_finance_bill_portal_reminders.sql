-- Scheduled portal notices remain private to the linked guardian and are rechecked on read.
BEGIN;
CREATE TABLE public.finance_bill_portal_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL, bill_id uuid NOT NULL, recipient_user_id uuid NOT NULL,
  requested_by uuid NOT NULL, due_date date NOT NULL, scheduled_at timestamptz NOT NULL,
  series_id uuid NOT NULL, occurrence smallint NOT NULL CHECK (occurrence BETWEEN 0 AND 3),
  created_at timestamptz NOT NULL DEFAULT now(), cancelled_at timestamptz, read_at timestamptz,
  FOREIGN KEY (tenant_id,bill_id) REFERENCES public.finance_bills(tenant_id,id),
  FOREIGN KEY (tenant_id,recipient_user_id) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,requested_by) REFERENCES public.profiles(tenant_id,user_id)
);
CREATE UNIQUE INDEX finance_bill_portal_occurrence_key ON public.finance_bill_portal_reminders
  (tenant_id,bill_id,recipient_user_id,due_date,occurrence) WHERE cancelled_at IS NULL;
CREATE INDEX finance_bill_portal_recipient_idx ON public.finance_bill_portal_reminders
  (tenant_id,recipient_user_id,scheduled_at DESC) WHERE cancelled_at IS NULL;
ALTER TABLE public.finance_bill_portal_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_bill_portal_reminders FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_bill_portal_reminders FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.finance_bill_portal_reminders TO service_role;

CREATE FUNCTION public.finance_bill_portal_actor(t uuid,a uuid,r text) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.finance_waiver_actor(t,a,r);
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.tenant_id=t AND p.user_id=a AND (
    p.module_permissions->>'finance'='false' OR p.module_permissions->>'finance.tab.bills'='false'
    OR p.module_permissions->>'finance.field.student-billing'='false'
    OR p.module_permissions->>'finance.action.schedule-bill-portal'='false')) THEN
    RAISE EXCEPTION 'Akses pengingat ditolak' USING ERRCODE='42501';
  END IF;
END $$;

CREATE FUNCTION public.finance_bill_portal_recipient(t uuid,b uuid,u uuid,d date) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.finance_bills bill
    JOIN public.guardian_students gs ON (gs.tenant_id,gs.student_id)=(bill.tenant_id,bill.student_id)
    JOIN public.guardians g ON (g.tenant_id,g.id)=(gs.tenant_id,gs.guardian_id)
    JOIN public.guardian_user_accounts gu ON (gu.tenant_id,gu.guardian_id)=(g.tenant_id,g.id)
    JOIN public.profiles p ON (p.tenant_id,p.user_id)=(gu.tenant_id,gu.user_id)
    JOIN public.tenants x ON x.id=bill.tenant_id
    WHERE bill.tenant_id=t AND bill.id=b AND gu.user_id=u AND bill.due_date=d
      AND bill.status IN ('unpaid','partial') AND bill.amount>bill.paid_amount
      AND gu.status='active' AND p.status='active' AND p.role::text='wali_santri'
      AND lower(btrim(g.status)) IN ('active','aktif') AND x.status='active'
      AND coalesce(p.module_permissions->>'finance','true')<>'false'
      AND coalesce(p.module_permissions->>'finance.tab.bills','true')<>'false'
      AND coalesce(p.module_permissions->>'finance.field.student-billing','true')<>'false'
  )
$$;

CREATE FUNCTION public.schedule_finance_bill_portal(
  t uuid,a uuid,r text,b uuid,when_at timestamptz,step_days integer,repeat_count integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE due date; series uuid:=gen_random_uuid(); n integer;
BEGIN
  PERFORM public.finance_bill_portal_actor(t,a,r);
  IF when_at IS NULL OR when_at<now()-interval '5 minutes' OR step_days IS NULL
    OR step_days NOT IN (7,14,21) OR repeat_count IS NULL OR repeat_count NOT BETWEEN 1 AND 4
    OR when_at+make_interval(days=>step_days*(repeat_count-1))>now()+interval '30 days' THEN
    RAISE EXCEPTION 'Jadwal pengingat tidak valid' USING ERRCODE='22023';
  END IF;
  SELECT due_date INTO due FROM public.finance_bills WHERE tenant_id=t AND id=b
    AND status IN ('unpaid','partial') AND amount>paid_amount AND student_id IS NOT NULL FOR UPDATE;
  IF NOT FOUND OR due IS NULL THEN RAISE EXCEPTION 'Tagihan tidak memenuhi syarat' USING ERRCODE='23514'; END IF;
  IF EXISTS (SELECT 1 FROM public.finance_bill_portal_reminders
    WHERE tenant_id=t AND bill_id=b AND due_date=due AND cancelled_at IS NULL) THEN
    RETURN jsonb_build_object('scheduled',0);
  END IF;
  INSERT INTO public.finance_bill_portal_reminders
    (tenant_id,bill_id,recipient_user_id,requested_by,due_date,scheduled_at,series_id,occurrence)
    SELECT DISTINCT t,b,gu.user_id,a,due,when_at+make_interval(days=>step_days*i),series,i
    FROM public.finance_bills bill
    JOIN public.guardian_students gs ON (gs.tenant_id,gs.student_id)=(bill.tenant_id,bill.student_id)
    JOIN public.guardian_user_accounts gu ON (gu.tenant_id,gu.guardian_id)=(gs.tenant_id,gs.guardian_id)
    CROSS JOIN generate_series(0,repeat_count-1) i
    WHERE bill.tenant_id=t AND bill.id=b AND public.finance_bill_portal_recipient(t,b,gu.user_id,due)
    ON CONFLICT (tenant_id,bill_id,recipient_user_id,due_date,occurrence) WHERE cancelled_at IS NULL DO NOTHING;
  GET DIAGNOSTICS n=ROW_COUNT;
  RETURN jsonb_build_object('scheduled',n);
END $$;

CREATE FUNCTION public.finance_bill_portal_list(t uuid,a uuid,r text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.finance_bill_portal_actor(t,a,r);
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(j) ORDER BY j.created_at DESC,j.scheduled_at) FROM (
    SELECT id,bill_id,series_id,occurrence,scheduled_at,created_at,
      CASE WHEN cancelled_at IS NOT NULL THEN 'cancelled' WHEN read_at IS NOT NULL THEN 'read'
        WHEN scheduled_at<=now() THEN 'available' ELSE 'scheduled' END AS status
    FROM public.finance_bill_portal_reminders WHERE tenant_id=t ORDER BY created_at DESC,scheduled_at,id LIMIT 100
  ) j),'[]'::jsonb);
END $$;

CREATE FUNCTION public.cancel_finance_bill_portal(t uuid,a uuid,r text,s uuid) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE n integer;
BEGIN
  PERFORM public.finance_bill_portal_actor(t,a,r);
  UPDATE public.finance_bill_portal_reminders SET cancelled_at=now()
    WHERE tenant_id=t AND series_id=s AND scheduled_at>now() AND cancelled_at IS NULL AND read_at IS NULL;
  GET DIAGNOSTICS n=ROW_COUNT;
  RETURN n;
END $$;

CREATE FUNCTION public.my_finance_bill_portal(t uuid,u uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(j) ORDER BY j.scheduled_at DESC,j.id) FROM (
    SELECT id,scheduled_at,read_at FROM public.finance_bill_portal_reminders q
    WHERE q.tenant_id=t AND q.recipient_user_id=u AND q.scheduled_at<=now() AND q.cancelled_at IS NULL
      AND public.finance_bill_portal_recipient(t,q.bill_id,u,q.due_date)
    ORDER BY scheduled_at DESC,id LIMIT 20
  ) j),'[]'::jsonb);
END $$;
CREATE FUNCTION public.read_finance_bill_portal(t uuid,u uuid,j uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  UPDATE public.finance_bill_portal_reminders q SET read_at=coalesce(q.read_at,now())
    WHERE q.tenant_id=t AND q.recipient_user_id=u AND q.id=j AND q.scheduled_at<=now()
      AND q.cancelled_at IS NULL AND public.finance_bill_portal_recipient(t,q.bill_id,u,q.due_date);
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.finance_bill_portal_actor(uuid,uuid,text),
  public.finance_bill_portal_recipient(uuid,uuid,uuid,date),
  public.schedule_finance_bill_portal(uuid,uuid,text,uuid,timestamptz,integer,integer),
  public.finance_bill_portal_list(uuid,uuid,text),public.cancel_finance_bill_portal(uuid,uuid,text,uuid),
  public.my_finance_bill_portal(uuid,uuid),public.read_finance_bill_portal(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finance_bill_portal_actor(uuid,uuid,text),
  public.finance_bill_portal_recipient(uuid,uuid,uuid,date),
  public.schedule_finance_bill_portal(uuid,uuid,text,uuid,timestamptz,integer,integer),
  public.finance_bill_portal_list(uuid,uuid,text),public.cancel_finance_bill_portal(uuid,uuid,text,uuid),
  public.my_finance_bill_portal(uuid,uuid),public.read_finance_bill_portal(uuid,uuid,uuid) TO service_role;
COMMIT;
