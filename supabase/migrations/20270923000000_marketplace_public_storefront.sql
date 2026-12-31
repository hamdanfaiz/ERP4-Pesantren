-- Public Marketplace requests reuse the existing product catalog and order ledger.
-- Public requests do not reserve stock or accept payment; an authorized staff member
-- must accept a request through the existing transactional order RPC.
BEGIN;

CREATE TABLE public.marketplace_public_store_sessions (
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  session_id UUID NOT NULL,
  business_date DATE NOT NULL,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  converted_at TIMESTAMPTZ,
  PRIMARY KEY (tenant_id, session_id),
  CHECK (converted_at IS NULL OR converted_at >= first_seen_at)
);
CREATE INDEX marketplace_public_store_sessions_last_seen_idx
  ON public.marketplace_public_store_sessions(tenant_id, last_seen_at);

CREATE TABLE public.marketplace_public_store_daily_metrics (
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  business_date DATE NOT NULL,
  visits BIGINT NOT NULL DEFAULT 0 CHECK (visits >= 0),
  converted_sessions BIGINT NOT NULL DEFAULT 0 CHECK (converted_sessions >= 0 AND converted_sessions <= visits),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, business_date)
);

CREATE TABLE public.marketplace_public_order_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL CHECK (length(btrim(customer_name)) BETWEEN 1 AND 160),
  customer_phone TEXT NOT NULL CHECK (customer_phone ~ '^\+?[0-9]{8,20}$'),
  consent_at TIMESTAMPTZ NOT NULL,
  consent_version TEXT NOT NULL CHECK (consent_version = 'marketplace-public-v1'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  client_request_id UUID NOT NULL,
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{32}$'),
  accepted_order_id UUID,
  accepted_by UUID,
  accepted_at TIMESTAMPTZ,
  declined_by UUID,
  declined_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, accepted_order_id) REFERENCES public.marketplace_orders(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, accepted_by) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, declined_by) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT,
  CHECK ((status = 'accepted') = (accepted_order_id IS NOT NULL AND accepted_by IS NOT NULL AND accepted_at IS NOT NULL)),
  CHECK ((status = 'declined') = (declined_by IS NOT NULL AND declined_at IS NOT NULL))
);
CREATE INDEX marketplace_public_order_requests_tenant_status_idx
  ON public.marketplace_public_order_requests(tenant_id, status, created_at DESC, id DESC);

CREATE TABLE public.marketplace_public_order_request_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  request_id UUID NOT NULL,
  product_id UUID NOT NULL,
  product_sku_snapshot TEXT NOT NULL,
  product_name_snapshot TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  unit_price_snapshot NUMERIC(16,2) NOT NULL CHECK (unit_price_snapshot >= 0),
  line_total_snapshot NUMERIC(18,2) NOT NULL CHECK (line_total_snapshot >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, request_id) REFERENCES public.marketplace_public_order_requests(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, product_id) REFERENCES public.marketplace_products(tenant_id, id) ON DELETE RESTRICT
);
CREATE INDEX marketplace_public_order_request_items_request_idx
  ON public.marketplace_public_order_request_items(tenant_id, request_id, created_at, id);

DO $$ DECLARE v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'marketplace_public_store_sessions',
    'marketplace_public_store_daily_metrics',
    'marketplace_public_order_requests',
    'marketplace_public_order_request_items'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', v_table);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', v_table);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO service_role', v_table);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.record_marketplace_public_store_visit(p_tenant_id UUID, p_session_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_time_zone TEXT;
  v_day DATE;
  v_inserted INTEGER;
BEGIN
  IF p_tenant_id IS NULL OR p_session_id IS NULL THEN
    RAISE EXCEPTION 'Invalid public Marketplace session' USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE(NULLIF(time_zone, ''), 'UTC') INTO v_time_zone
  FROM public.tenants WHERE id = p_tenant_id AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Tenant unavailable' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = v_time_zone) THEN v_time_zone := 'UTC'; END IF;
  v_day := (now() AT TIME ZONE v_time_zone)::DATE;

  -- This table contains only random browser session UUIDs, never IP or contact data.
  -- Expire deduplication keys after 31 days; daily metrics remain aggregate-only.
  DELETE FROM public.marketplace_public_store_sessions
  WHERE tenant_id = p_tenant_id AND last_seen_at < now() - INTERVAL '31 days';
  INSERT INTO public.marketplace_public_store_sessions(tenant_id, session_id, business_date)
  VALUES (p_tenant_id, p_session_id, v_day) ON CONFLICT (tenant_id, session_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 1 THEN
    INSERT INTO public.marketplace_public_store_daily_metrics(tenant_id, business_date, visits)
    VALUES (p_tenant_id, v_day, 1)
    ON CONFLICT (tenant_id, business_date) DO UPDATE
      SET visits = public.marketplace_public_store_daily_metrics.visits + 1, updated_at = now();
  ELSE
    UPDATE public.marketplace_public_store_sessions
    SET last_seen_at = now()
    WHERE tenant_id = p_tenant_id AND session_id = p_session_id;
  END IF;
  RETURN jsonb_build_object('counted', v_inserted = 1);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_marketplace_public_order_request(
  p_tenant_id UUID, p_session_id UUID, p_order JSONB
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_name TEXT;
  v_phone TEXT;
  v_phone_input TEXT;
  v_request_id UUID;
  v_existing_id UUID;
  v_existing_fingerprint TEXT;
  v_fingerprint TEXT;
  v_items JSONB;
  v_item RECORD;
  v_product public.marketplace_products%ROWTYPE;
  v_request public.marketplace_public_order_requests%ROWTYPE;
  v_day DATE;
BEGIN
  IF p_tenant_id IS NULL OR p_session_id IS NULL OR jsonb_typeof(p_order) IS DISTINCT FROM 'object'
     OR p_order->>'privacyConsent' IS DISTINCT FROM 'true'
     OR jsonb_typeof(p_order->'items') IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_order->'items') NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'Invalid public Marketplace order request or missing contact consent' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Tenant unavailable' USING ERRCODE = '42501'; END IF;

  v_name := btrim(COALESCE(p_order->>'customerName', ''));
  v_phone_input := btrim(COALESCE(p_order->>'customerPhone', ''));
  IF length(v_name) NOT BETWEEN 1 AND 160 OR length(v_phone_input) NOT BETWEEN 8 AND 30
     OR v_phone_input !~ '^[+0-9 ()-]+$' THEN
    RAISE EXCEPTION 'Invalid public Marketplace customer fields' USING ERRCODE = '22023';
  END IF;
  v_phone := regexp_replace(v_phone_input, '[ ()-]', '', 'g');
  IF v_phone !~ '^\+?[0-9]{8,20}$' THEN
    RAISE EXCEPTION 'Invalid public Marketplace phone number' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_order->'items') AS x(product_id UUID, quantity INTEGER)
    WHERE x.product_id IS NULL OR x.quantity IS NULL OR x.quantity NOT BETWEEN 1 AND 100
  ) OR EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_order->'items') AS x(product_id UUID, quantity INTEGER)
    GROUP BY x.product_id HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Invalid or duplicated public Marketplace order items' USING ERRCODE = '22023';
  END IF;
  SELECT jsonb_agg(jsonb_build_object('product_id', x.product_id, 'quantity', x.quantity) ORDER BY x.product_id)
  INTO v_items FROM jsonb_to_recordset(p_order->'items') AS x(product_id UUID, quantity INTEGER);
  v_request_id := NULLIF(p_order->>'clientRequestId', '')::UUID;
  IF v_request_id IS NULL THEN RAISE EXCEPTION 'Marketplace request ID required' USING ERRCODE = '22023'; END IF;
  v_fingerprint := md5(jsonb_build_object('customerName', v_name, 'customerPhone', v_phone, 'items', v_items)::TEXT);
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::TEXT || ':marketplace-public-request:' || v_request_id::TEXT, 0));
  SELECT id, payload_fingerprint INTO v_existing_id, v_existing_fingerprint
  FROM public.marketplace_public_order_requests
  WHERE tenant_id = p_tenant_id AND client_request_id = v_request_id;
  IF v_existing_id IS NOT NULL THEN
    IF v_existing_fingerprint <> v_fingerprint THEN
      RAISE EXCEPTION 'Marketplace public request ID was reused with different data' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('requestId', v_existing_id, 'replayed', true);
  END IF;

  PERFORM public.record_marketplace_public_store_visit(p_tenant_id, p_session_id);
  INSERT INTO public.marketplace_public_order_requests(
    tenant_id, customer_name, customer_phone, consent_at, consent_version, client_request_id, payload_fingerprint
  ) VALUES (p_tenant_id, v_name, v_phone, now(), 'marketplace-public-v1', v_request_id, v_fingerprint)
  RETURNING * INTO v_request;

  FOR v_item IN SELECT x.product_id, x.quantity FROM jsonb_to_recordset(v_items) AS x(product_id UUID, quantity INTEGER) ORDER BY x.product_id LOOP
    SELECT * INTO v_product FROM public.marketplace_products
    WHERE tenant_id = p_tenant_id AND id = v_item.product_id AND status = 'active' FOR SHARE;
    IF NOT FOUND OR v_product.stock_quantity < v_item.quantity THEN
      RAISE EXCEPTION 'Product is not currently available in the requested quantity' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.marketplace_public_order_request_items(
      tenant_id, request_id, product_id, product_sku_snapshot, product_name_snapshot,
      quantity, unit_price_snapshot, line_total_snapshot
    ) VALUES (
      p_tenant_id, v_request.id, v_product.id, v_product.sku, v_product.name,
      v_item.quantity, v_product.unit_price, v_product.unit_price * v_item.quantity
    );
  END LOOP;

  v_day := NULL;
  UPDATE public.marketplace_public_store_sessions SET converted_at = now(), last_seen_at = now()
  WHERE tenant_id = p_tenant_id AND session_id = p_session_id AND converted_at IS NULL
  RETURNING business_date INTO v_day;
  IF FOUND THEN
    INSERT INTO public.marketplace_public_store_daily_metrics(
      tenant_id, business_date, visits, converted_sessions
    ) VALUES (p_tenant_id, v_day, 1, 1)
    ON CONFLICT (tenant_id, business_date) DO UPDATE
      SET visits = GREATEST(
            public.marketplace_public_store_daily_metrics.visits,
            public.marketplace_public_store_daily_metrics.converted_sessions + 1
          ),
          converted_sessions = public.marketplace_public_store_daily_metrics.converted_sessions + 1,
          updated_at = now();
  END IF;
  RETURN jsonb_build_object('requestId', v_request.id, 'replayed', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_marketplace_public_order_request(
  p_tenant_id UUID, p_actor_user_id UUID, p_request_id UUID, p_client_request_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_role TEXT;
  v_request public.marketplace_public_order_requests%ROWTYPE;
  v_item RECORD;
  v_product public.marketplace_products%ROWTYPE;
  v_items JSONB := '[]'::JSONB;
  v_result JSONB;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_request_id IS NULL OR p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'Invalid Marketplace request acceptance' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tenant unavailable' USING ERRCODE = '42501'; END IF;
  SELECT role INTO v_role FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active'
    AND role IN ('admin', 'super_admin')
    AND (NOT COALESCE(module_permissions ? 'marketplace', false) OR COALESCE(module_permissions->>'marketplace', 'false') = 'true')
  FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Marketplace permission required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_request FROM public.marketplace_public_order_requests
  WHERE tenant_id = p_tenant_id AND id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Marketplace public request not found' USING ERRCODE = 'P0002'; END IF;
  IF v_request.status = 'accepted' THEN
    RETURN jsonb_build_object('requestId', v_request.id, 'orderId', v_request.accepted_order_id, 'replayed', true);
  END IF;
  IF v_request.status <> 'pending' THEN RAISE EXCEPTION 'Marketplace public request is no longer pending' USING ERRCODE = '23514'; END IF;

  FOR v_item IN SELECT * FROM public.marketplace_public_order_request_items
    WHERE tenant_id = p_tenant_id AND request_id = v_request.id ORDER BY product_id LOOP
    SELECT * INTO v_product FROM public.marketplace_products
    WHERE tenant_id = p_tenant_id AND id = v_item.product_id AND status = 'active' FOR SHARE;
    IF NOT FOUND OR v_product.stock_quantity < v_item.quantity THEN
      RAISE EXCEPTION 'Product availability changed; review the request before acceptance' USING ERRCODE = '23514';
    END IF;
    IF v_product.unit_price <> v_item.unit_price_snapshot THEN
      RAISE EXCEPTION 'Product price changed; contact the customer before acceptance' USING ERRCODE = 'P0001';
    END IF;
    v_items := v_items || jsonb_build_array(jsonb_build_object('product_id', v_item.product_id, 'quantity', v_item.quantity));
  END LOOP;
  v_result := public.create_marketplace_order(
    p_tenant_id,
    p_actor_user_id,
    jsonb_build_object(
      'customerName', v_request.customer_name,
      'customerType', 'Public',
      'items', v_items,
      'clientRequestId', p_client_request_id
    )
  );
  UPDATE public.marketplace_public_order_requests
  SET status = 'accepted', accepted_order_id = (v_result->>'id')::UUID,
      accepted_by = p_actor_user_id, accepted_at = now(), updated_at = now()
  WHERE tenant_id = p_tenant_id AND id = v_request.id;
  RETURN jsonb_build_object('requestId', v_request.id, 'orderId', v_result->>'id', 'replayed', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.decline_marketplace_public_order_request(
  p_tenant_id UUID, p_actor_user_id UUID, p_request_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_role TEXT; v_status TEXT; v_replayed BOOLEAN := false;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'Invalid Marketplace request decision' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tenant unavailable' USING ERRCODE = '42501'; END IF;
  SELECT role INTO v_role FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active'
    AND role IN ('admin', 'super_admin')
    AND (NOT COALESCE(module_permissions ? 'marketplace', false) OR COALESCE(module_permissions->>'marketplace', 'false') = 'true')
  FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Marketplace permission required' USING ERRCODE = '42501'; END IF;
  UPDATE public.marketplace_public_order_requests
  SET status = 'declined', declined_by = p_actor_user_id, declined_at = now(), updated_at = now()
  WHERE tenant_id = p_tenant_id AND id = p_request_id AND status = 'pending'
  RETURNING status INTO v_status;
  IF NOT FOUND THEN
    SELECT status INTO v_status FROM public.marketplace_public_order_requests WHERE tenant_id = p_tenant_id AND id = p_request_id;
    IF v_status IS NULL THEN RAISE EXCEPTION 'Marketplace public request not found' USING ERRCODE = 'P0002'; END IF;
    IF v_status <> 'declined' THEN RAISE EXCEPTION 'Marketplace public request is no longer pending' USING ERRCODE = '23514'; END IF;
    v_replayed := true;
  END IF;
  RETURN jsonb_build_object('requestId', p_request_id, 'status', v_status, 'replayed', v_replayed);
END;
$$;

CREATE OR REPLACE FUNCTION public.marketplace_public_store_metrics(p_tenant_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_tz TEXT; v_day DATE; v_visits BIGINT; v_converted BIGINT;
BEGIN
  SELECT COALESCE(NULLIF(time_zone, ''), 'UTC') INTO v_tz FROM public.tenants WHERE id = p_tenant_id AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Tenant unavailable' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = v_tz) THEN v_tz := 'UTC'; END IF;
  v_day := (now() AT TIME ZONE v_tz)::DATE;
  SELECT COALESCE(sum(visits), 0), COALESCE(sum(converted_sessions), 0)
  INTO v_visits, v_converted FROM public.marketplace_public_store_daily_metrics
  WHERE tenant_id = p_tenant_id AND business_date BETWEEN v_day - 29 AND v_day;
  RETURN jsonb_build_object(
    'startDate', v_day - 29, 'endDate', v_day, 'sessions', v_visits,
    'convertedSessions', v_converted,
    'conversionRate', CASE WHEN v_visits = 0 THEN 0 ELSE round((v_converted::NUMERIC / v_visits) * 100, 2) END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_marketplace_public_store_visit(UUID, UUID) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.create_marketplace_public_order_request(UUID, UUID, JSONB) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.accept_marketplace_public_order_request(UUID, UUID, UUID, UUID) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.decline_marketplace_public_order_request(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.marketplace_public_store_metrics(UUID) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_marketplace_public_store_visit(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_marketplace_public_order_request(UUID, UUID, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.accept_marketplace_public_order_request(UUID, UUID, UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.decline_marketplace_public_order_request(UUID, UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.marketplace_public_store_metrics(UUID) TO service_role;

COMMENT ON TABLE public.marketplace_public_order_requests IS
  'Public non-binding Marketplace purchase requests. Contact is held for staff follow-up; no automatic deletion occurs until the institution sets a retention policy.';
COMMENT ON TABLE public.marketplace_public_store_sessions IS
  'Anonymous random browser-session deduplication keys, not IP addresses or personal identifiers; expired keys are removed after 31 days.';
COMMENT ON TABLE public.marketplace_public_store_daily_metrics IS
  'Aggregate public storefront visits and converted sessions; no personal data is stored in this table.';
COMMENT ON FUNCTION public.create_marketplace_public_order_request(UUID, UUID, JSONB) IS
  'Creates a non-binding public order request using current product/price snapshots; it does not reserve stock or accept payment.';
COMMENT ON FUNCTION public.accept_marketplace_public_order_request(UUID, UUID, UUID, UUID) IS
  'Admin-only, tenant-scoped acceptance that rechecks price and availability, then uses the existing transactional Marketplace order RPC.';

COMMIT;
