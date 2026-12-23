-- Restricted tracking only. Fulfilment and retention follow the institution's policy.
CREATE TABLE public.communication_privacy_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  case_reference TEXT NOT NULL CHECK (case_reference ~ '^[A-Z0-9][A-Z0-9_-]{2,39}$'),
  request_type TEXT NOT NULL CHECK (request_type IN ('access','correction','deletion','withdrawal','other')),
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','verified','in_review','completed','rejected')),
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, case_reference),
  FOREIGN KEY (tenant_id, created_by) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT
);
CREATE TABLE public.communication_privacy_request_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  request_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  client_request_id UUID NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('received','verified','in_review','completed','rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, request_id) REFERENCES public.communication_privacy_requests(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, actor_user_id) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT
);
CREATE INDEX communication_privacy_requests_tenant_updated_idx ON public.communication_privacy_requests(tenant_id, updated_at DESC, id);
CREATE INDEX communication_privacy_events_request_idx ON public.communication_privacy_request_events(tenant_id, request_id, created_at);
ALTER TABLE public.communication_privacy_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_privacy_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE public.communication_privacy_request_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_privacy_request_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.communication_privacy_requests, public.communication_privacy_request_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.communication_privacy_requests, public.communication_privacy_request_events TO service_role;

CREATE FUNCTION public.record_communication_privacy_request(
  p_tenant UUID, p_actor UUID, p_request_key UUID, p_case_reference TEXT,
  p_request_type TEXT, p_id UUID, p_status TEXT
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_role TEXT;
  v_row public.communication_privacy_requests%ROWTYPE;
  v_event public.communication_privacy_request_events%ROWTYPE;
  v_id UUID;
  v_status TEXT;
BEGIN
  v_role := public.assert_tenant_communication_actor(p_tenant, p_actor);
  IF v_role NOT IN ('admin','super_admin') OR v_role IS NULL THEN
    RAISE EXCEPTION 'Admin required' USING ERRCODE = '42501';
  END IF;
  IF p_request_key IS NULL OR (p_id IS NULL AND (
    p_case_reference IS NULL OR p_case_reference !~ '^[A-Z0-9][A-Z0-9_-]{2,39}$'
    OR p_request_type IS NULL OR p_request_type NOT IN ('access','correction','deletion','withdrawal','other')
    OR p_status IS NOT NULL
  )) OR (p_id IS NOT NULL AND (p_case_reference IS NOT NULL OR p_request_type IS NOT NULL
    OR p_status IS NULL OR p_status NOT IN ('verified','in_review','completed','rejected'))) THEN
    RAISE EXCEPTION 'Invalid privacy request' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('privacy:' || p_tenant::text || ':' || p_request_key::text, 0));
  SELECT * INTO v_event FROM public.communication_privacy_request_events
    WHERE tenant_id = p_tenant AND client_request_id = p_request_key;
  IF FOUND THEN
    SELECT * INTO v_row FROM public.communication_privacy_requests WHERE tenant_id = p_tenant AND id = v_event.request_id;
    IF v_event.actor_user_id <> p_actor OR
      (p_id IS NULL AND (v_event.status <> 'received' OR v_row.case_reference <> p_case_reference OR v_row.request_type <> p_request_type)) OR
      (p_id IS NOT NULL AND (v_event.request_id <> p_id OR v_event.status <> p_status)) THEN
      RAISE EXCEPTION 'Request key reused' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('id', v_event.request_id, 'alreadyApplied', true);
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.communication_privacy_requests(tenant_id, case_reference, request_type, created_by)
      VALUES (p_tenant, p_case_reference, p_request_type, p_actor) RETURNING id INTO v_id;
    v_status := 'received';
  ELSE
    SELECT * INTO v_row FROM public.communication_privacy_requests WHERE tenant_id = p_tenant AND id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Request not found' USING ERRCODE = 'P0002'; END IF;
    IF NOT ((v_row.status = 'received' AND p_status IN ('verified','rejected')) OR
      (v_row.status = 'verified' AND p_status IN ('in_review','rejected')) OR
      (v_row.status = 'in_review' AND p_status IN ('completed','rejected'))) THEN
      RAISE EXCEPTION 'Invalid status transition' USING ERRCODE = '23505';
    END IF;
    UPDATE public.communication_privacy_requests SET status = p_status, updated_at = now()
      WHERE tenant_id = p_tenant AND id = p_id;
    v_id := p_id;
    v_status := p_status;
  END IF;
  INSERT INTO public.communication_privacy_request_events(tenant_id, request_id, actor_user_id, client_request_id, status)
    VALUES (p_tenant, v_id, p_actor, p_request_key, v_status);
  RETURN jsonb_build_object('id', v_id, 'alreadyApplied', false);
END $$;
REVOKE ALL ON FUNCTION public.record_communication_privacy_request(UUID,UUID,UUID,TEXT,TEXT,UUID,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_communication_privacy_request(UUID,UUID,UUID,TEXT,TEXT,UUID,TEXT) TO service_role;
