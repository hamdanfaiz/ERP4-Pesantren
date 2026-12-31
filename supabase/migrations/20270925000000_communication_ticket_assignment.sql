-- Give each Helpdesk ticket an accountable tenant staff member with an immutable assignment trail.
-- Existing tickets remain unassigned; no records are removed or rewritten.
BEGIN;

ALTER TABLE public.communication_tickets
  ADD COLUMN assigned_to_user_id UUID,
  ADD CONSTRAINT communication_tickets_assignee_tenant_fk
    FOREIGN KEY (tenant_id, assigned_to_user_id)
    REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT;

CREATE INDEX communication_tickets_tenant_assignee_idx
  ON public.communication_tickets (tenant_id, assigned_to_user_id, created_at DESC)
  WHERE assigned_to_user_id IS NOT NULL;

ALTER TABLE public.communication_ticket_events
  DROP CONSTRAINT communication_ticket_events_event_type_check,
  ADD CONSTRAINT communication_ticket_events_event_type_check
    CHECK (event_type IN ('created', 'status_changed', 'assigned'));

CREATE OR REPLACE FUNCTION public.assign_communication_ticket(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_ticket_id UUID,
  p_assigned_to_user_id UUID,
  p_client_request_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_role TEXT;
  v_ticket public.communication_tickets%ROWTYPE;
  v_event public.communication_ticket_events%ROWTYPE;
BEGIN
  v_role := public.assert_tenant_communication_actor(p_tenant_id, p_actor_user_id);
  IF lower(v_role) NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Admin required for ticket assignment' USING ERRCODE = '42501';
  END IF;
  IF p_ticket_id IS NULL OR p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'Invalid ticket assignment' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('communication-ticket-assignment:' || p_tenant_id::TEXT || ':' || p_client_request_id::TEXT, 0));
  SELECT * INTO v_event
  FROM public.communication_ticket_events
  WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_event.ticket_id IS DISTINCT FROM p_ticket_id
      OR v_event.event_type <> 'assigned'
      OR v_event.actor_user_id IS DISTINCT FROM p_actor_user_id
      OR v_event.details ->> 'toUserId' IS DISTINCT FROM p_assigned_to_user_id::TEXT THEN
      RAISE EXCEPTION 'Ticket assignment request conflicts with an existing event' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object(
      'id', p_ticket_id,
      'assignedToUserId', p_assigned_to_user_id,
      'alreadyApplied', true
    );
  END IF;

  SELECT * INTO v_ticket
  FROM public.communication_tickets
  WHERE tenant_id = p_tenant_id AND id = p_ticket_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ticket not found' USING ERRCODE = 'P0002'; END IF;
  IF v_ticket.status = 'closed' THEN RAISE EXCEPTION 'Closed ticket cannot be reassigned' USING ERRCODE = '22023'; END IF;

  IF p_assigned_to_user_id IS NOT NULL THEN
    PERFORM 1 FROM public.profiles
    WHERE tenant_id = p_tenant_id
      AND user_id = p_assigned_to_user_id
      AND status = 'active'
    FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Assignee unavailable in tenant' USING ERRCODE = '42501'; END IF;
  END IF;

  IF v_ticket.assigned_to_user_id IS NOT DISTINCT FROM p_assigned_to_user_id THEN
    RETURN jsonb_build_object('id', p_ticket_id, 'assignedToUserId', p_assigned_to_user_id, 'alreadyApplied', true);
  END IF;

  UPDATE public.communication_tickets
  SET assigned_to_user_id = p_assigned_to_user_id, updated_at = now()
  WHERE tenant_id = p_tenant_id AND id = p_ticket_id;
  INSERT INTO public.communication_ticket_events (
    tenant_id, ticket_id, event_type, client_request_id, actor_user_id, details
  ) VALUES (
    p_tenant_id, p_ticket_id, 'assigned', p_client_request_id, p_actor_user_id,
    jsonb_build_object('fromUserId', v_ticket.assigned_to_user_id, 'toUserId', p_assigned_to_user_id)
  );
  RETURN jsonb_build_object('id', p_ticket_id, 'assignedToUserId', p_assigned_to_user_id, 'alreadyApplied', false);
END $$;

CREATE OR REPLACE FUNCTION public.transition_communication_ticket(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_ticket_id UUID,
  p_next_status TEXT,
  p_client_request_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_role TEXT;
  v_ticket public.communication_tickets%ROWTYPE;
  v_event public.communication_ticket_events%ROWTYPE;
  v_allowed BOOLEAN := false;
BEGIN
  v_role := public.assert_tenant_communication_actor(p_tenant_id, p_actor_user_id);
  IF p_ticket_id IS NULL OR p_client_request_id IS NULL OR p_next_status IS NULL OR p_next_status NOT IN ('in_progress', 'resolved', 'closed') THEN
    RAISE EXCEPTION 'Invalid ticket transition' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('communication-ticket:' || p_tenant_id::TEXT || ':' || p_client_request_id::TEXT, 0));
  SELECT * INTO v_event
  FROM public.communication_ticket_events
  WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_event.event_type <> 'status_changed'
      OR v_event.ticket_id IS DISTINCT FROM p_ticket_id
      OR v_event.actor_user_id IS DISTINCT FROM p_actor_user_id
      OR v_event.details ->> 'to' IS DISTINCT FROM p_next_status THEN
      RAISE EXCEPTION 'Ticket transition request conflicts with an existing event' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('id', p_ticket_id, 'status', p_next_status, 'alreadyApplied', true);
  END IF;
  SELECT * INTO v_ticket
  FROM public.communication_tickets
  WHERE tenant_id = p_tenant_id AND id = p_ticket_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ticket not found' USING ERRCODE = 'P0002'; END IF;
  IF lower(v_role) NOT IN ('admin', 'super_admin') AND v_ticket.assigned_to_user_id IS DISTINCT FROM p_actor_user_id THEN
    RAISE EXCEPTION 'Only the assigned responder may transition this ticket' USING ERRCODE = '42501';
  END IF;
  IF v_ticket.status = 'open' AND p_next_status IN ('in_progress', 'resolved', 'closed') THEN v_allowed := true; END IF;
  IF v_ticket.status = 'in_progress' AND p_next_status IN ('resolved', 'closed') THEN v_allowed := true; END IF;
  IF v_ticket.status = 'resolved' AND p_next_status = 'closed' THEN v_allowed := true; END IF;
  IF NOT v_allowed THEN RAISE EXCEPTION 'Ticket transition not allowed' USING ERRCODE = '22023'; END IF;
  UPDATE public.communication_tickets
  SET status = p_next_status,
      resolved_at = CASE WHEN p_next_status IN ('resolved', 'closed') THEN COALESCE(resolved_at, now()) ELSE NULL END,
      updated_at = now()
  WHERE tenant_id = p_tenant_id AND id = p_ticket_id;
  INSERT INTO public.communication_ticket_events (
    tenant_id, ticket_id, event_type, client_request_id, actor_user_id, details
  ) VALUES (
    p_tenant_id, p_ticket_id, 'status_changed', p_client_request_id, p_actor_user_id,
    jsonb_build_object('from', v_ticket.status, 'to', p_next_status)
  );
  RETURN jsonb_build_object('id', p_ticket_id, 'status', p_next_status, 'alreadyApplied', false);
END $$;

-- Extend only the explicit Pegawai module ceiling; communication records remain
-- inaccessible directly because the feature tables grant data access to service_role only.
CREATE OR REPLACE FUNCTION private.has_module_access(p_module TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_role_modules TEXT[];
BEGIN
  IF p_module IS NULL OR btrim(p_module) = '' THEN RETURN FALSE; END IF;
  SELECT lower(btrim(p.role::TEXT)), p.module_permissions
    INTO v_role, v_permissions
  FROM public.profiles AS p
  JOIN public.tenants AS t ON t.id = p.tenant_id
  WHERE p.user_id = auth.uid() AND p.status = 'active' AND t.status = 'active';
  IF NOT FOUND THEN RETURN FALSE; END IF;

  CASE v_role
    WHEN 'super_admin' THEN
      v_role_modules := ARRAY[
        'dashboard', 'master-data', 'users', 'settings', 'ppdb', 'tahfidz', 'boarding',
        'finance', 'communication', 'academic', 'healthcare', 'cooperative', 'hris',
        'document', 'library', 'donation', 'laundry', 'enterprise', 'erp', 'ga', 'alumni',
        'crm', 'lms', 'intelligence', 'marketplace', 'cbt'
      ]::TEXT[];
    WHEN 'admin' THEN
      v_role_modules := ARRAY[
        'dashboard', 'master-data', 'users', 'ppdb', 'tahfidz', 'boarding', 'finance',
        'communication', 'academic', 'healthcare', 'cooperative', 'hris', 'document',
        'library', 'donation', 'laundry', 'enterprise', 'erp', 'ga', 'alumni', 'crm',
        'lms', 'intelligence', 'marketplace', 'cbt'
      ]::TEXT[];
    WHEN 'ustadz' THEN
      v_role_modules := ARRAY['dashboard', 'academic', 'tahfidz', 'boarding', 'finance', 'lms', 'communication', 'library']::TEXT[];
    WHEN 'pegawai' THEN
      v_role_modules := ARRAY['hris', 'cooperative', 'laundry', 'donation', 'communication']::TEXT[];
    WHEN 'santri' THEN
      v_role_modules := ARRAY['dashboard', 'academic', 'tahfidz', 'boarding', 'lms', 'cbt', 'library']::TEXT[];
    WHEN 'wali_santri' THEN
      v_role_modules := ARRAY['dashboard', 'academic', 'tahfidz', 'boarding', 'finance', 'communication']::TEXT[];
    ELSE RETURN FALSE;
  END CASE;
  IF NOT (p_module = ANY(v_role_modules)) THEN RETURN FALSE; END IF;
  IF v_role = 'super_admin' THEN RETURN TRUE; END IF;
  IF v_role = 'pegawai' THEN
    RETURN v_permissions ? p_module
      AND jsonb_typeof(v_permissions -> p_module) = 'boolean'
      AND (v_permissions ->> p_module) = 'true';
  END IF;
  IF v_permissions ? p_module THEN
    RETURN jsonb_typeof(v_permissions -> p_module) = 'boolean'
      AND (v_permissions ->> p_module) = 'true';
  END IF;
  RETURN TRUE;
END;
$$;
COMMENT ON FUNCTION private.has_module_access(TEXT) IS
  'Internal RLS helper. Enforces role module ceiling, explicit-only operational module grants for Pegawai, and optional per-user deny.';

REVOKE ALL ON FUNCTION public.assign_communication_ticket(UUID, UUID, UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_communication_ticket(UUID, UUID, UUID, UUID, UUID) TO service_role;

COMMIT;
