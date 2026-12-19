-- Preserve existing one-time jobs as occurrence zero.
BEGIN;
ALTER TABLE public.finance_bill_email_jobs
  ADD COLUMN occurrence smallint NOT NULL DEFAULT 0 CHECK (occurrence BETWEEN 0 AND 3),
  ADD COLUMN series_id uuid;
DO $$
DECLARE old_constraint name;
BEGIN
  SELECT conname INTO STRICT old_constraint FROM pg_constraint
  WHERE conrelid='public.finance_bill_email_jobs'::regclass AND contype='u'
    AND pg_get_constraintdef(oid)='UNIQUE (tenant_id, bill_id, recipient_user_id, due_date)';
  EXECUTE format('ALTER TABLE public.finance_bill_email_jobs DROP CONSTRAINT %I',old_constraint);
END $$;
ALTER TABLE public.finance_bill_email_jobs ADD CONSTRAINT finance_bill_email_occurrence_key
  UNIQUE(tenant_id,bill_id,recipient_user_id,due_date,occurrence);
CREATE INDEX finance_bill_email_series_idx ON public.finance_bill_email_jobs(tenant_id,series_id)
  WHERE series_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.schedule_finance_bill_email(t uuid,a uuid,r text,b uuid,when_at timestamptz)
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
    ON CONFLICT (tenant_id,bill_id,recipient_user_id,due_date,occurrence) DO NOTHING;
  GET DIAGNOSTICS n=ROW_COUNT;
  RETURN jsonb_build_object('queued',n);
END $$;

-- An explicit selection creates a bounded series. Existing schedules are left intact.
CREATE FUNCTION public.schedule_finance_bill_email_series(
  t uuid,a uuid,r text,bills uuid[],when_at timestamptz,step_days integer,repeat_count integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE b uuid; due date; series uuid; first_count integer; added integer; total integer:=0; skipped integer:=0;
BEGIN
  PERFORM public.finance_bill_email_actor(t,a,r);
  IF bills IS NULL OR cardinality(bills) NOT BETWEEN 1 AND 50
    OR (SELECT count(DISTINCT x) FROM unnest(bills) x)<>cardinality(bills)
    OR when_at IS NULL OR when_at<now()-interval '5 minutes'
    OR step_days IS NULL OR step_days NOT BETWEEN 7 AND 30
    OR repeat_count IS NULL OR repeat_count NOT BETWEEN 1 AND 4
    OR when_at+make_interval(days=>step_days*(repeat_count-1))>now()+interval '30 days' THEN
    RAISE EXCEPTION 'Jadwal pengingat berulang tidak valid' USING ERRCODE='22023';
  END IF;
  -- Consistent order prevents competing batches from locking bills in reverse order.
  FOR b IN SELECT x FROM unnest(bills) x ORDER BY x LOOP
    SELECT due_date INTO due FROM public.finance_bills WHERE tenant_id=t AND id=b
      AND status IN ('unpaid','partial') AND amount>paid_amount AND student_id IS NOT NULL FOR UPDATE;
    IF NOT FOUND OR due IS NULL THEN RAISE EXCEPTION 'Tagihan tidak memenuhi syarat' USING ERRCODE='23514'; END IF;
    IF EXISTS (SELECT 1 FROM public.finance_bill_email_jobs WHERE tenant_id=t AND bill_id=b AND due_date=due) THEN
      skipped:=skipped+1; CONTINUE;
    END IF;
    SELECT (public.schedule_finance_bill_email(t,a,r,b,when_at)->>'queued')::integer INTO first_count;
    IF first_count=0 THEN skipped:=skipped+1; CONTINUE; END IF;
    IF first_count>5 THEN RAISE EXCEPTION 'Penerima per tagihan melebihi batas' USING ERRCODE='22023'; END IF;
    series:=gen_random_uuid();
    UPDATE public.finance_bill_email_jobs SET series_id=series
      WHERE tenant_id=t AND bill_id=b AND due_date=due AND occurrence=0;
    INSERT INTO public.finance_bill_email_jobs(
      tenant_id,bill_id,recipient_user_id,requested_by,due_date,scheduled_at,occurrence,series_id)
      SELECT t,b,j.recipient_user_id,a,due,when_at+make_interval(days=>step_days*i),i,series
      FROM public.finance_bill_email_jobs j CROSS JOIN generate_series(1,repeat_count-1) i
      WHERE j.tenant_id=t AND j.series_id=series AND j.occurrence=0;
    GET DIAGNOSTICS added=ROW_COUNT;
    total:=total+first_count+added;
  END LOOP;
  RETURN jsonb_build_object('queued',total,'skippedBills',skipped);
END $$;

CREATE OR REPLACE FUNCTION public.finance_bill_email_list(t uuid,a uuid,r text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.finance_bill_email_actor(t,a,r);
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(j) ORDER BY j.created_at DESC,j.scheduled_at) FROM (
    SELECT id,bill_id,due_date,scheduled_at,status,created_at,sent_at,series_id,occurrence
    FROM public.finance_bill_email_jobs WHERE tenant_id=t ORDER BY created_at DESC,id LIMIT 100
  ) j),'[]'::jsonb);
END $$;
CREATE FUNCTION public.cancel_finance_bill_email_series(t uuid,a uuid,r text,s uuid) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE n integer;
BEGIN
  PERFORM public.finance_bill_email_actor(t,a,r);
  UPDATE public.finance_bill_email_jobs SET status='cancelled'
    WHERE tenant_id=t AND series_id=s AND status='queued' AND first_attempt_at IS NULL;
  GET DIAGNOSTICS n=ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.schedule_finance_bill_email_series(uuid,uuid,text,uuid[],timestamptz,integer,integer),
  public.cancel_finance_bill_email_series(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.schedule_finance_bill_email_series(uuid,uuid,text,uuid[],timestamptz,integer,integer),
  public.cancel_finance_bill_email_series(uuid,uuid,text,uuid) TO service_role;
COMMIT;
