-- Delivery receipts contain provider identifiers and state only.
BEGIN;
ALTER TABLE public.finance_bill_email_jobs
  ADD COLUMN delivery_state text CHECK (delivery_state IN ('delivered','delayed','bounced','complained','failed','suppressed')),
  ADD COLUMN delivery_event_at timestamptz,
  ADD COLUMN delivery_event_id text,
  ADD CONSTRAINT finance_bill_delivery_receipt_complete CHECK (
    (delivery_state IS NULL AND delivery_event_at IS NULL AND delivery_event_id IS NULL) OR
    (delivery_state IS NOT NULL AND delivery_event_at IS NOT NULL AND delivery_event_id IS NOT NULL
      AND length(delivery_event_id) BETWEEN 1 AND 200)
  );
CREATE INDEX finance_bill_email_provider_idx ON public.finance_bill_email_jobs(provider_id) WHERE provider_id IS NOT NULL;

-- Only a verified server webhook may call this. Unknown IDs can be retried
-- after the send worker has recorded the provider's response.
CREATE FUNCTION public.record_finance_bill_delivery_event(
  p_tenants uuid[], p_provider text, p_event_id text, p_state text, p_at timestamptz
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE job public.finance_bill_email_jobs%ROWTYPE; matches integer; old_rank integer; new_rank integer;
BEGIN
  IF p_tenants IS NULL OR cardinality(p_tenants)=0 OR p_provider IS NULL OR length(p_provider) NOT BETWEEN 1 AND 180
    OR p_event_id IS NULL OR length(p_event_id) NOT BETWEEN 1 AND 200
    OR p_state IS NULL OR p_state NOT IN ('delivered','delayed','bounced','complained','failed','suppressed')
    OR p_at IS NULL OR p_at > now()+interval '5 minutes' THEN
    RAISE EXCEPTION 'Bukti pengiriman tidak valid' USING ERRCODE='22023';
  END IF;
  SELECT count(*) INTO matches FROM public.finance_bill_email_jobs
    WHERE tenant_id=ANY(p_tenants) AND provider_id=p_provider AND status='sent';
  IF matches <> 1 THEN RETURN false; END IF;
  SELECT * INTO job FROM public.finance_bill_email_jobs
    WHERE tenant_id=ANY(p_tenants) AND provider_id=p_provider AND status='sent' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  new_rank := CASE p_state WHEN 'delayed' THEN 1 WHEN 'delivered' THEN 2 WHEN 'complained' THEN 4 ELSE 3 END;
  old_rank := CASE job.delivery_state WHEN 'delayed' THEN 1 WHEN 'delivered' THEN 2 WHEN 'complained' THEN 4
    WHEN 'bounced' THEN 3 WHEN 'failed' THEN 3 WHEN 'suppressed' THEN 3 ELSE 0 END;
  IF job.delivery_event_id IS DISTINCT FROM p_event_id AND
    (new_rank > old_rank OR (new_rank = old_rank AND
      (p_at,p_event_id) > (job.delivery_event_at,job.delivery_event_id))) THEN
    UPDATE public.finance_bill_email_jobs SET delivery_state=p_state,delivery_event_at=p_at,delivery_event_id=p_event_id
      WHERE id=job.id;
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.record_finance_bill_delivery_event(uuid[],text,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_finance_bill_delivery_event(uuid[],text,text,text,timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.finance_bill_email_history(t uuid,a uuid,r text,before_at timestamptz,before_id uuid,filter_status text)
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
    SELECT id,bill_id,due_date,scheduled_at,status,created_at,sent_at,series_id,occurrence,delivery_state,delivery_event_at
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
COMMIT;
