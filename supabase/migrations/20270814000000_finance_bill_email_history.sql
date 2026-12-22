-- Read-only, tenant-scoped history with stable pagination for reminder operators.
BEGIN;
CREATE INDEX finance_bill_email_history_idx ON public.finance_bill_email_jobs(tenant_id,created_at DESC,id DESC);

CREATE FUNCTION public.finance_bill_email_history(t uuid,a uuid,r text,before_at timestamptz,before_id uuid,filter_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb; totals jsonb; next_cursor jsonb;
BEGIN
  PERFORM public.finance_bill_email_actor(t,a,r);
  IF (before_at IS NULL) <> (before_id IS NULL) OR
     (filter_status IS NOT NULL AND filter_status NOT IN ('queued','leased','sent','cancelled','failed','review')) THEN
    RAISE EXCEPTION 'Filter riwayat tidak valid' USING ERRCODE='22023';
  END IF;
  SELECT coalesce(jsonb_object_agg(status,n),'{}'::jsonb) INTO totals FROM (
    SELECT status,count(*) AS n FROM public.finance_bill_email_jobs WHERE tenant_id=t GROUP BY status
  ) counts;
  WITH page AS (
    SELECT id,bill_id,due_date,scheduled_at,status,created_at,sent_at,series_id,occurrence
    FROM public.finance_bill_email_jobs
    WHERE tenant_id=t AND (filter_status IS NULL OR status=filter_status)
      AND (before_at IS NULL OR (created_at,id)<(before_at,before_id))
    ORDER BY created_at DESC,id DESC LIMIT 101
  ), numbered AS (
    SELECT *,row_number() OVER (ORDER BY created_at DESC,id DESC) AS rn FROM page
  )
  SELECT coalesce(jsonb_agg(to_jsonb(n)-'rn' ORDER BY rn) FILTER (WHERE rn<=100),'[]'::jsonb),
    CASE WHEN max(rn)>100 THEN (jsonb_agg(jsonb_build_object('at',created_at,'id',id)) FILTER (WHERE rn=100))->0 ELSE NULL END
    INTO result,next_cursor FROM numbered n;
  RETURN jsonb_build_object('jobs',result,'next',next_cursor,'counts',totals);
END $$;
REVOKE ALL ON FUNCTION public.finance_bill_email_history(uuid,uuid,text,timestamptz,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finance_bill_email_history(uuid,uuid,text,timestamptz,uuid,text) TO service_role;
COMMIT;
