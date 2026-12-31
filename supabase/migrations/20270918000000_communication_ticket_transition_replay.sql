-- Bind helpdesk status-transition retries to the original actor and target status.
BEGIN;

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
  IF v_role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Admin required for ticket transition' USING ERRCODE = '42501';
  END IF;
  IF p_ticket_id IS NULL OR p_client_request_id IS NULL OR p_next_status NOT IN ('in_progress', 'resolved', 'closed') THEN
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

COMMIT;

