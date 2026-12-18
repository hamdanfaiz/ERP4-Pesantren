-- Additive: historical permits keep unknown times. Existing request/transition contracts remain valid.
BEGIN;
ALTER TABLE public.boarding_permits
  ADD COLUMN expected_return_at timestamptz,
  ADD COLUMN exited_at timestamptz,
  ADD COLUMN returned_at timestamptz,
  ADD CONSTRAINT boarding_return_time_order CHECK (returned_at IS NULL OR exited_at IS NULL OR returned_at >= exited_at);

CREATE FUNCTION public.boarding_stamp_gate_times() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    IF NEW.status = 'Active' THEN NEW.exited_at := now(); END IF;
    IF NEW.status = 'Returned' THEN NEW.returned_at := now(); END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER boarding_gate_times BEFORE UPDATE OF status ON public.boarding_permits
  FOR EACH ROW EXECUTE FUNCTION public.boarding_stamp_gate_times();

CREATE FUNCTION public.request_boarding_permit_with_return(
  t uuid, s uuid, typ text, reason text, start_day date, end_day date,
  actor uuid, role_name text, request_id uuid, expected timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE zone text; result jsonb; permit uuid; existing_time timestamptz;
BEGIN
  SELECT COALESCE(NULLIF(time_zone, ''), 'Asia/Jakarta') INTO zone FROM public.tenants WHERE id=t AND status='active';
  IF NOT FOUND OR expected IS NULL OR (expected AT TIME ZONE zone)::date IS DISTINCT FROM end_day THEN
    RAISE EXCEPTION 'Waktu kembali tidak sesuai tanggal izin' USING ERRCODE='22023';
  END IF;
  result := public.request_boarding_permit(t,s,typ,reason,start_day,end_day,actor,role_name,request_id);
  permit := (result->>'permitId')::uuid;
  SELECT expected_return_at INTO existing_time FROM public.boarding_permits WHERE tenant_id=t AND id=permit FOR UPDATE;
  IF (result->>'alreadyApplied')::boolean THEN
    IF existing_time IS DISTINCT FROM expected THEN
      RAISE EXCEPTION 'Kunci permintaan izin digunakan untuk waktu kembali berbeda' USING ERRCODE='23505';
    END IF;
  ELSE
    UPDATE public.boarding_permits SET expected_return_at=expected WHERE tenant_id=t AND id=permit;
  END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.boarding_stamp_gate_times() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.request_boarding_permit_with_return(uuid,uuid,text,text,date,date,uuid,text,uuid,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_boarding_permit_with_return(uuid,uuid,text,text,date,date,uuid,text,uuid,timestamptz) TO service_role;
COMMIT;
