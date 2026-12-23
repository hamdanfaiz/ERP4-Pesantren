BEGIN;

-- Vehicle trips reference the existing asset and employee registers.
CREATE TABLE public.ga_fleet_trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  facility_id uuid NOT NULL,
  driver_employee_id uuid NOT NULL,
  destination text NOT NULL CHECK (length(btrim(destination)) BETWEEN 1 AND 180),
  purpose text NOT NULL CHECK (length(btrim(purpose)) BETWEEN 1 AND 500),
  departure_odometer integer NOT NULL CHECK (departure_odometer >= 0),
  return_odometer integer CHECK (return_odometer >= departure_odometer),
  departed_at timestamptz NOT NULL DEFAULT now(),
  returned_at timestamptz,
  departure_request_id uuid NOT NULL,
  return_request_id uuid,
  departed_by uuid NOT NULL,
  returned_by uuid,
  UNIQUE (tenant_id, departure_request_id),
  UNIQUE (tenant_id, return_request_id),
  FOREIGN KEY (tenant_id, facility_id) REFERENCES public.ga_facilities(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, driver_employee_id) REFERENCES public.hris_employees(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, departed_by) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, returned_by) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT,
  CHECK ((returned_at IS NULL AND return_odometer IS NULL AND return_request_id IS NULL AND returned_by IS NULL)
    OR (returned_at IS NOT NULL AND return_odometer IS NOT NULL AND return_request_id IS NOT NULL
      AND returned_by IS NOT NULL AND returned_at >= departed_at)),
  CHECK (return_request_id IS NULL OR return_request_id <> departure_request_id)
);
CREATE UNIQUE INDEX ga_fleet_one_open_trip ON public.ga_fleet_trips(tenant_id,facility_id) WHERE returned_at IS NULL;
CREATE INDEX ga_fleet_trip_history ON public.ga_fleet_trips(tenant_id,departed_at DESC,id DESC);
ALTER TABLE public.ga_fleet_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ga_fleet_trips FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.ga_fleet_trips FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.ga_fleet_trips TO service_role;

CREATE FUNCTION public.record_ga_fleet_trip(t uuid, a uuid, req uuid, p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  action text := p->>'action';
  trip public.ga_fleet_trips%ROWTYPE;
  asset public.ga_facilities%ROWTYPE;
  driver uuid;
  odometer integer;
  destination text;
  purpose text;
  previous integer;
BEGIN
  IF t IS NULL OR a IS NULL OR req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object'
    OR action IS NULL OR action NOT IN ('depart','return') THEN
    RAISE EXCEPTION 'Invalid trip request' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM public.tenants WHERE id=t AND status='active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tenant unavailable' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM public.profiles WHERE tenant_id=t AND user_id=a AND status='active'
    AND role IN ('admin','super_admin')
    AND (NOT coalesce(module_permissions ? 'ga',false) OR module_permissions->>'ga'='true')
    AND coalesce(module_permissions->>'ga.tab.fleet','true')='true'
    AND coalesce(module_permissions->>'ga.action.record-fleet-trip','true')='true' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fleet permission required' USING ERRCODE='42501'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(t::text || ':ga-fleet-trip:' || req::text,0));
  SELECT * INTO trip FROM public.ga_fleet_trips
    WHERE tenant_id=t AND (departure_request_id=req OR return_request_id=req);
  IF FOUND THEN
    IF action='depart' AND trip.departure_request_id=req AND trip.departed_by=a
      AND trip.facility_id=(p->>'facilityId')::uuid AND trip.driver_employee_id=(p->>'driverId')::uuid
      AND trip.destination=btrim(p->>'destination') AND trip.purpose=btrim(p->>'purpose')
      AND trip.departure_odometer=(p->>'odometer')::integer THEN
      RETURN jsonb_build_object('id',trip.id,'replayed',true);
    ELSIF action='return' AND trip.return_request_id=req AND trip.returned_by=a
      AND trip.id=(p->>'tripId')::uuid AND trip.return_odometer=(p->>'odometer')::integer THEN
      RETURN jsonb_build_object('id',trip.id,'replayed',true);
    END IF;
    RAISE EXCEPTION 'Trip request ID already used' USING ERRCODE='23505';
  END IF;

  odometer := (p->>'odometer')::integer;
  IF odometer IS NULL OR odometer < 0 OR odometer > 10000000 THEN
    RAISE EXCEPTION 'Invalid odometer' USING ERRCODE='22023';
  END IF;
  IF action='depart' THEN
    destination := btrim(p->>'destination'); purpose := btrim(p->>'purpose'); driver := (p->>'driverId')::uuid;
    IF destination IS NULL OR length(destination) NOT BETWEEN 1 AND 180
      OR purpose IS NULL OR length(purpose) NOT BETWEEN 1 AND 500 THEN
      RAISE EXCEPTION 'Destination and purpose required' USING ERRCODE='22023';
    END IF;
    SELECT * INTO asset FROM public.ga_facilities WHERE tenant_id=t AND id=(p->>'facilityId')::uuid
      AND status='active' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Vehicle not found' USING ERRCODE='P0002'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.tenant_reference_items WHERE tenant_id=t
      AND id=asset.category_reference_id AND domain='ga_asset_category' AND status='active'
      AND code IN ('KENDARAAN','LOGISTIK')) THEN
      RAISE EXCEPTION 'Fleet category required' USING ERRCODE='42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.hris_employees WHERE tenant_id=t AND id=driver AND employment_status='active') THEN
      RAISE EXCEPTION 'Active driver not found' USING ERRCODE='P0002';
    END IF;
    IF EXISTS (SELECT 1 FROM public.ga_fleet_trips WHERE tenant_id=t AND facility_id=asset.id AND returned_at IS NULL) THEN
      RAISE EXCEPTION 'Vehicle already on a trip' USING ERRCODE='23505';
    END IF;
    SELECT max(return_odometer) INTO previous FROM public.ga_fleet_trips WHERE tenant_id=t AND facility_id=asset.id;
    IF previous IS NOT NULL AND odometer < previous THEN
      RAISE EXCEPTION 'Odometer below last return' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.ga_fleet_trips(tenant_id,facility_id,driver_employee_id,destination,purpose,
      departure_odometer,departure_request_id,departed_by)
      VALUES(t,asset.id,driver,destination,purpose,odometer,req,a) RETURNING * INTO trip;
  ELSE
    SELECT * INTO trip FROM public.ga_fleet_trips WHERE tenant_id=t AND id=(p->>'tripId')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Trip not found' USING ERRCODE='P0002'; END IF;
    IF trip.returned_at IS NOT NULL THEN RAISE EXCEPTION 'Trip already returned' USING ERRCODE='23505'; END IF;
    IF odometer < trip.departure_odometer THEN RAISE EXCEPTION 'Odometer decreased' USING ERRCODE='22023'; END IF;
    UPDATE public.ga_fleet_trips SET return_odometer=odometer, returned_at=now(), return_request_id=req, returned_by=a
      WHERE tenant_id=t AND id=trip.id RETURNING * INTO trip;
  END IF;
  RETURN jsonb_build_object('id',trip.id,'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.record_ga_fleet_trip(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_ga_fleet_trip(uuid,uuid,uuid,jsonb) TO service_role;
COMMIT;
