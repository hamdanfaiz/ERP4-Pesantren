-- Bind ticket creation replays to the original actor and payload.
BEGIN;
CREATE OR REPLACE FUNCTION public.create_communication_ticket(
  p_tenant_id uuid, p_actor_user_id uuid, p_subject text, p_category text,
  p_description text, p_requested_by_name text, p_client_request_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_role text;
  v_ticket_id uuid;
  v_event public.communication_ticket_events%ROWTYPE;
  v_ticket public.communication_tickets%ROWTYPE;
BEGIN
  v_role := public.assert_tenant_communication_actor(p_tenant_id, p_actor_user_id);
  IF p_client_request_id IS NULL OR p_subject IS NULL OR p_category IS NULL OR p_description IS NULL OR p_requested_by_name IS NULL THEN
    RAISE EXCEPTION 'Invalid ticket payload' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('communication-ticket:' || p_tenant_id::text || ':' || p_client_request_id::text, 0));
  SELECT * INTO v_event FROM public.communication_ticket_events
    WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id;
  IF FOUND THEN
    SELECT * INTO v_ticket FROM public.communication_tickets WHERE tenant_id = p_tenant_id AND id = v_event.ticket_id;
    IF NOT FOUND OR v_event.event_type <> 'created' OR v_event.actor_user_id IS DISTINCT FROM p_actor_user_id
      OR v_ticket.subject IS DISTINCT FROM btrim(p_subject) OR v_ticket.category IS DISTINCT FROM p_category
      OR v_ticket.description IS DISTINCT FROM btrim(p_description) THEN
      RAISE EXCEPTION 'Ticket request conflicts with an existing event' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('id', v_ticket.id, 'alreadyApplied', true);
  END IF;
  v_ticket_id := gen_random_uuid();
  INSERT INTO public.communication_tickets (id, tenant_id, subject, category, description, status, requested_by_user_id, requested_by_name)
    VALUES (v_ticket_id, p_tenant_id, btrim(p_subject), p_category, btrim(p_description), 'open', p_actor_user_id, btrim(p_requested_by_name));
  INSERT INTO public.communication_ticket_events (tenant_id, ticket_id, event_type, client_request_id, actor_user_id, details)
    VALUES (p_tenant_id, v_ticket_id, 'created', p_client_request_id, p_actor_user_id, jsonb_build_object('status', 'open', 'role', v_role));
  RETURN jsonb_build_object('id', v_ticket_id, 'alreadyApplied', false);
END $$;
COMMIT;
