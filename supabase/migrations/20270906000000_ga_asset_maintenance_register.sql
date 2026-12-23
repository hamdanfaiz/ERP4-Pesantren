BEGIN;
-- Keep maintenance in the existing immutable asset event register.
ALTER TABLE public.ga_facility_events DROP CONSTRAINT ga_facility_events_event_type_check;
ALTER TABLE public.ga_facility_events ADD CONSTRAINT ga_facility_events_event_type_check
  CHECK (event_type IN ('created','updated','opname','disposed','maintenance'));
CREATE INDEX ga_facility_maintenance_history_idx ON public.ga_facility_events
  (tenant_id,created_at DESC,id DESC) WHERE event_type='maintenance';

CREATE FUNCTION public.require_ga_maintenance_access(t uuid, a uuid, scope text, writing boolean)
RETURNS void LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE perms jsonb; tab text; action text;
BEGIN
  IF scope NOT IN ('facilities','fleet') OR scope IS NULL THEN
    RAISE EXCEPTION 'Invalid asset scope' USING ERRCODE='22023';
  END IF;
  tab := 'ga.tab.' || scope;
  action := CASE scope WHEN 'fleet' THEN 'ga.action.record-fleet-maintenance' ELSE 'ga.action.record-asset-maintenance' END;
  SELECT p.module_permissions INTO perms FROM public.profiles p JOIN public.tenants n ON n.id=p.tenant_id
    WHERE p.tenant_id=t AND p.user_id=a AND p.status='active' AND n.status='active'
      AND p.role IN ('admin','super_admin') FOR SHARE OF p,n;
  IF NOT FOUND OR (perms ? 'ga' AND coalesce(perms->>'ga','false') <> 'true')
    OR coalesce(perms->>tab,'true') <> 'true'
    OR (writing AND coalesce(perms->>action,'true') <> 'true') THEN
    RAISE EXCEPTION 'Asset maintenance permission required' USING ERRCODE='42501';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.require_ga_maintenance_access(uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.record_ga_asset_maintenance(t uuid,a uuid,scope text,req uuid,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE asset public.ga_facilities%ROWTYPE; prior public.ga_facility_events%ROWTYPE;
  fleet boolean; performed date; service text; result text; notes text; today_jakarta date;
BEGIN
  PERFORM public.require_ga_maintenance_access(t,a,scope,true);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid maintenance request' USING ERRCODE='22023';
  END IF;
  performed := (p->>'performedOn')::date; service := p->>'serviceType';
  result := p->>'condition'; notes := btrim(p->>'notes');
  today_jakarta := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  IF performed IS NULL OR performed > today_jakarta OR service IS NULL OR service NOT IN ('preventive','corrective')
    OR result IS NULL OR result NOT IN ('Baik','Perlu Servis','Rusak Berat')
    OR notes IS NULL OR length(notes) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'Invalid maintenance fields' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text || ':ga-facility:' || req::text,0));
  SELECT * INTO prior FROM public.ga_facility_events WHERE tenant_id=t AND client_request_id=req;
  IF FOUND THEN
    IF prior.event_type='maintenance' AND prior.created_by=a AND prior.facility_id=(p->>'facilityId')::uuid
      AND prior.after_data->>'scope'=scope AND prior.after_data->>'performedOn'=performed::text
      AND prior.after_data->>'serviceType'=service AND prior.after_data->>'condition'=result
      AND prior.after_data->>'notes'=notes THEN
      RETURN jsonb_build_object('id',prior.id,'replayed',true);
    END IF;
    RAISE EXCEPTION 'Request ID already used' USING ERRCODE='23505';
  END IF;
  SELECT * INTO asset FROM public.ga_facilities WHERE tenant_id=t AND id=(p->>'facilityId')::uuid
    AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Asset not found' USING ERRCODE='P0002'; END IF;
  SELECT EXISTS(SELECT 1 FROM public.tenant_reference_items WHERE tenant_id=t AND id=asset.category_reference_id
    AND domain='ga_asset_category' AND code IN ('KENDARAAN','LOGISTIK')) INTO fleet;
  IF (scope='fleet') IS DISTINCT FROM fleet THEN
    RAISE EXCEPTION 'Asset outside selected scope' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.ga_facility_events(tenant_id,facility_id,event_type,before_data,after_data,client_request_id,created_by)
    VALUES(t,asset.id,'maintenance',jsonb_build_object('condition',asset.condition),
      jsonb_build_object('scope',scope,'performedOn',performed,'serviceType',service,'condition',result,'notes',notes),req,a)
    RETURNING * INTO prior;
  -- Historical entries do not overwrite the current condition.
  IF performed=today_jakarta THEN
    UPDATE public.ga_facilities SET condition=result,updated_by=a,updated_at=now() WHERE tenant_id=t AND id=asset.id;
  END IF;
  RETURN jsonb_build_object('id',prior.id,'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.record_ga_asset_maintenance(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_ga_asset_maintenance(uuid,uuid,text,uuid,jsonb) TO service_role;

CREATE FUNCTION public.list_ga_asset_maintenance(t uuid,a uuid,scope text,off_rows integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.require_ga_maintenance_access(t,a,scope,false);
  IF off_rows IS NULL OR off_rows < 0 OR off_rows > 100000 THEN
    RAISE EXCEPTION 'Invalid offset' USING ERRCODE='22023';
  END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC,q.id DESC),'[]'::jsonb) INTO result FROM (
    SELECT e.id,e.facility_id,f.asset_code,f.name,e.after_data->>'performedOn' AS performed_on,
      e.after_data->>'serviceType' AS service_type,e.after_data->>'condition' AS condition,
      e.after_data->>'notes' AS notes,e.created_at
    FROM public.ga_facility_events e JOIN public.ga_facilities f ON f.tenant_id=e.tenant_id AND f.id=e.facility_id
    WHERE e.tenant_id=t AND e.event_type='maintenance' AND e.after_data->>'scope'=scope
    ORDER BY e.created_at DESC,e.id DESC LIMIT 51 OFFSET off_rows
  ) q;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.list_ga_asset_maintenance(uuid,uuid,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_ga_asset_maintenance(uuid,uuid,text,integer) TO service_role;

-- An open trip must retain an active transport asset until its return is recorded.
CREATE FUNCTION public.guard_ga_fleet_open_trip() RETURNS trigger LANGUAGE plpgsql
  SET search_path=public,pg_temp AS $$
BEGIN
  IF (NEW.status <> 'active' OR NEW.category_reference_id IS DISTINCT FROM OLD.category_reference_id)
    AND EXISTS(SELECT 1 FROM public.ga_fleet_trips WHERE tenant_id=OLD.tenant_id AND facility_id=OLD.id AND returned_at IS NULL) THEN
    RAISE EXCEPTION 'Vehicle has an open trip' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_ga_fleet_open_trip() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zz_ga_facilities_guard_open_trip BEFORE UPDATE OF status,category_reference_id,category ON public.ga_facilities
  FOR EACH ROW EXECUTE FUNCTION public.guard_ga_fleet_open_trip();
COMMIT;
