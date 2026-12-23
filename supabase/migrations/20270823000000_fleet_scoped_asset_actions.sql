BEGIN;

-- Reuse the asset register and its audit events while restricting Fleet writes
-- to the tenant's transport categories. Keep private financial fields intact.
CREATE FUNCTION public.manage_ga_fleet_asset(p_tenant_id uuid, p_actor_user_id uuid, p_item jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_action text := p_item->>'action';
  v_category public.tenant_reference_items%ROWTYPE;
  v_asset public.ga_facilities%ROWTYPE;
  v_event public.ga_facility_events%ROWTYPE;
  v_payload jsonb;
  v_result jsonb;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR jsonb_typeof(p_item) IS DISTINCT FROM 'object'
    OR v_action IS NULL OR v_action NOT IN ('create', 'update', 'opname') THEN
    RAISE EXCEPTION 'Invalid fleet request' USING ERRCODE = '22023';
  END IF;
  IF NULLIF(p_item->>'clientRequestId', '') IS NULL THEN
    RAISE EXCEPTION 'Request ID required' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':ga-facility:' || (p_item->>'clientRequestId')::uuid::text, 0));
  IF v_action <> 'create' THEN
    SELECT * INTO v_asset FROM public.ga_facilities
      WHERE tenant_id = p_tenant_id AND id = (p_item->>'id')::uuid AND status = 'active' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Fleet asset not found' USING ERRCODE = 'P0002'; END IF;
  END IF;
  SELECT * INTO v_category FROM public.tenant_reference_items
    WHERE tenant_id = p_tenant_id AND domain = 'ga_asset_category' AND status = 'active'
      AND code IN ('KENDARAAN', 'LOGISTIK')
      AND id = CASE WHEN v_action = 'create' THEN (p_item->>'categoryReferenceId')::uuid
                    ELSE v_asset.category_reference_id END
    FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transport category required' USING ERRCODE = '42501'; END IF;
  IF v_action = 'create' THEN
    v_payload := jsonb_build_object('action', v_action, 'clientRequestId', p_item->>'clientRequestId',
      'assetCode', p_item->>'assetCode', 'name', p_item->>'name', 'category', v_category.name,
      'location', p_item->>'location', 'condition', p_item->>'condition');
  ELSIF v_action = 'update' THEN
    v_payload := jsonb_build_object('action', v_action, 'id', v_asset.id, 'clientRequestId', p_item->>'clientRequestId',
      'assetCode', v_asset.asset_code, 'name', p_item->>'name', 'category', v_category.name,
      'location', p_item->>'location', 'condition', p_item->>'condition', 'custodian', v_asset.custodian,
      'acquisitionValue', v_asset.acquisition_value, 'acquiredOn', v_asset.acquired_on);
  ELSE
    v_payload := jsonb_build_object('action', v_action, 'id', v_asset.id, 'clientRequestId', p_item->>'clientRequestId',
      'condition', p_item->>'condition', 'opnameOn', p_item->>'opnameOn');
  END IF;
  v_result := public.manage_ga_facility(p_tenant_id, p_actor_user_id, v_payload);
  -- A reused request ID must never disclose an unrelated asset.
  IF NOT EXISTS (SELECT 1 FROM public.ga_facilities WHERE tenant_id = p_tenant_id
    AND id = (v_result->>'id')::uuid AND category_reference_id = v_category.id) THEN
    RAISE EXCEPTION 'Fleet request conflict' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_event FROM public.ga_facility_events WHERE tenant_id = p_tenant_id
    AND client_request_id = (p_item->>'clientRequestId')::uuid;
  IF NOT FOUND OR v_event.created_by <> p_actor_user_id
    OR v_event.event_type <> (CASE v_action WHEN 'create' THEN 'created' WHEN 'update' THEN 'updated' ELSE 'opname' END)
    OR (v_action <> 'create' AND v_event.facility_id <> v_asset.id)
    OR v_event.after_data->>'condition' IS DISTINCT FROM COALESCE(p_item->>'condition', 'Baik')
    OR (v_action <> 'opname' AND (
      v_event.after_data->>'name' IS DISTINCT FROM btrim(COALESCE(p_item->>'name', '')) OR
      v_event.after_data->>'location' IS DISTINCT FROM btrim(COALESCE(p_item->>'location', '')))) THEN
    RAISE EXCEPTION 'Fleet request ID already used for a different mutation' USING ERRCODE = '23505';
  END IF;
  RETURN v_result;
END $$;

REVOKE ALL ON FUNCTION public.manage_ga_fleet_asset(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_ga_fleet_asset(uuid, uuid, jsonb) TO service_role;
COMMIT;
