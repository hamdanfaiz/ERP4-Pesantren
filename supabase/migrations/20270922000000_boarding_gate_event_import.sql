-- Tenant-scoped device registry and append-only gate scan imports.
-- Raw scans remain separate from nightly boarding attendance; importing a scan
-- never changes an attendance status.
BEGIN;

CREATE TABLE public.boarding_gate_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 120 AND name !~ '[[:cntrl:]]'),
  location_label TEXT NOT NULL CHECK (length(btrim(location_label)) BETWEEN 2 AND 180 AND location_label !~ '[[:cntrl:]]'),
  time_zone TEXT NOT NULL DEFAULT 'Asia/Jakarta' CHECK (length(time_zone) BETWEEN 1 AND 80),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  creation_request_id UUID NOT NULL,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, creation_request_id),
  UNIQUE (tenant_id, name),
  FOREIGN KEY (tenant_id, created_by_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT
);

CREATE TABLE public.boarding_gate_device_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  device_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  client_request_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('registered', 'activated', 'deactivated')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, device_id)
    REFERENCES public.boarding_gate_devices (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, actor_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT
);

CREATE TABLE public.boarding_gate_import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  device_id UUID NOT NULL,
  source_fingerprint TEXT NOT NULL CHECK (source_fingerprint ~ '^[0-9a-f]{64}$'),
  imported_by_user_id UUID NOT NULL,
  source_count INTEGER NOT NULL CHECK (source_count BETWEEN 1 AND 1000),
  imported_count INTEGER NOT NULL CHECK (imported_count BETWEEN 0 AND source_count),
  duplicate_count INTEGER NOT NULL CHECK (duplicate_count BETWEEN 0 AND source_count),
  event_from TIMESTAMPTZ NOT NULL,
  event_to TIMESTAMPTZ NOT NULL CHECK (event_to >= event_from),
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, source_fingerprint),
  FOREIGN KEY (tenant_id, device_id)
    REFERENCES public.boarding_gate_devices (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, imported_by_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT
);

CREATE TABLE public.boarding_gate_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  device_id UUID NOT NULL,
  batch_id UUID NOT NULL,
  external_event_id TEXT NOT NULL CHECK (length(btrim(external_event_id)) BETWEEN 1 AND 180 AND external_event_id !~ '[[:cntrl:]]'),
  student_id UUID NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('entry', 'exit')),
  occurred_at TIMESTAMPTZ NOT NULL,
  imported_by_user_id UUID NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, device_id, external_event_id),
  FOREIGN KEY (tenant_id, device_id)
    REFERENCES public.boarding_gate_devices (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, batch_id)
    REFERENCES public.boarding_gate_import_batches (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, student_id)
    REFERENCES public.students (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, imported_by_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX boarding_gate_events_tenant_time_idx
  ON public.boarding_gate_events (tenant_id, occurred_at DESC, id DESC);
CREATE INDEX boarding_gate_events_device_time_idx
  ON public.boarding_gate_events (tenant_id, device_id, occurred_at DESC, id DESC);
CREATE INDEX boarding_gate_events_student_time_idx
  ON public.boarding_gate_events (tenant_id, student_id, occurred_at DESC, id DESC);

ALTER TABLE public.boarding_gate_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_gate_devices FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_gate_device_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_gate_device_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_gate_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_gate_import_batches FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_gate_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_gate_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_gate_devices, public.boarding_gate_device_events,
  public.boarding_gate_import_batches, public.boarding_gate_events
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.boarding_gate_devices TO service_role;
GRANT SELECT, INSERT ON TABLE public.boarding_gate_device_events,
  public.boarding_gate_import_batches, public.boarding_gate_events TO service_role;

CREATE OR REPLACE FUNCTION public.reject_boarding_gate_append_only_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'Log gerbang dan riwayat impor bersifat append-only' USING ERRCODE = '42501';
END;
$$;
CREATE TRIGGER boarding_gate_device_events_append_only
  BEFORE UPDATE OR DELETE ON public.boarding_gate_device_events
  FOR EACH ROW EXECUTE FUNCTION public.reject_boarding_gate_append_only_mutation();
CREATE TRIGGER boarding_gate_import_batches_append_only
  BEFORE UPDATE OR DELETE ON public.boarding_gate_import_batches
  FOR EACH ROW EXECUTE FUNCTION public.reject_boarding_gate_append_only_mutation();
CREATE TRIGGER boarding_gate_events_append_only
  BEFORE UPDATE OR DELETE ON public.boarding_gate_events
  FOR EACH ROW EXECUTE FUNCTION public.reject_boarding_gate_append_only_mutation();

CREATE OR REPLACE FUNCTION public.assert_tenant_boarding_gate_admin(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE v_role TEXT;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_expected_role IS NULL
    OR p_expected_role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Aktor log gerbang tidak valid' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501'; END IF;
  SELECT lower(btrim(profile.role)) INTO v_role
  FROM public.profiles AS profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id
    AND profile.status = 'active'
    AND lower(btrim(profile.role)) = p_expected_role
    AND (
      lower(btrim(profile.role)) = 'super_admin'
      OR NOT (profile.module_permissions ? 'boarding')
      OR profile.module_permissions ->> 'boarding' = 'true'
    )
  FOR SHARE;
  IF v_role IS NULL THEN RAISE EXCEPTION 'Akses Admin Asrama diperlukan' USING ERRCODE = '42501'; END IF;
  RETURN v_role;
END;
$$;

CREATE FUNCTION public.create_tenant_boarding_gate_device(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT,
  p_client_request_id UUID,
  p_name TEXT,
  p_location_label TEXT,
  p_time_zone TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_name TEXT := btrim(COALESCE(p_name, ''));
  v_location TEXT := btrim(COALESCE(p_location_label, ''));
  v_time_zone TEXT := btrim(COALESCE(p_time_zone, ''));
  v_existing public.boarding_gate_devices%ROWTYPE;
  v_id UUID;
BEGIN
  v_role := public.assert_tenant_boarding_gate_admin(p_tenant_id, p_actor_user_id, p_expected_role);
  IF p_client_request_id IS NULL OR length(v_name) NOT BETWEEN 2 AND 120 OR v_name ~ '[[:cntrl:]]'
    OR length(v_location) NOT BETWEEN 2 AND 180 OR v_location ~ '[[:cntrl:]]'
    OR length(v_time_zone) NOT BETWEEN 1 AND 80
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = v_time_zone) THEN
    RAISE EXCEPTION 'Data perangkat gerbang tidak valid' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-gate-device:' || p_tenant_id::TEXT || ':' || p_client_request_id::TEXT, 0
  ));
  SELECT * INTO v_existing FROM public.boarding_gate_devices
  WHERE tenant_id = p_tenant_id AND creation_request_id = p_client_request_id FOR UPDATE;
  IF FOUND THEN
    IF v_existing.created_by_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.name IS DISTINCT FROM v_name
      OR v_existing.location_label IS DISTINCT FROM v_location
      OR v_existing.time_zone IS DISTINCT FROM v_time_zone THEN
      RAISE EXCEPTION 'ID permintaan perangkat sudah dipakai untuk data berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'deviceId', v_existing.id, 'alreadyApplied', true);
  END IF;
  INSERT INTO public.boarding_gate_devices (
    tenant_id, name, location_label, time_zone, status, created_by_user_id, creation_request_id
  ) VALUES (
    p_tenant_id, v_name, v_location, v_time_zone, 'active', p_actor_user_id, p_client_request_id
  ) RETURNING id INTO v_id;
  INSERT INTO public.boarding_gate_device_events (
    tenant_id, device_id, actor_user_id, client_request_id, event_type
  ) VALUES (p_tenant_id, v_id, p_actor_user_id, p_client_request_id, 'registered');
  RETURN jsonb_build_object('success', true, 'deviceId', v_id, 'alreadyApplied', false);
END;
$$;

CREATE FUNCTION public.set_tenant_boarding_gate_device_status(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT,
  p_device_id UUID,
  p_client_request_id UUID,
  p_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_device public.boarding_gate_devices%ROWTYPE;
  v_existing public.boarding_gate_device_events%ROWTYPE;
  v_event_type TEXT;
BEGIN
  v_role := public.assert_tenant_boarding_gate_admin(p_tenant_id, p_actor_user_id, p_expected_role);
  IF p_device_id IS NULL OR p_client_request_id IS NULL OR p_status IS NULL
    OR p_status NOT IN ('active', 'inactive') THEN
    RAISE EXCEPTION 'Perubahan status perangkat gerbang tidak valid' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-gate-device-status:' || p_tenant_id::TEXT || ':' || p_client_request_id::TEXT, 0
  ));
  SELECT * INTO v_existing FROM public.boarding_gate_device_events
  WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_existing.device_id IS DISTINCT FROM p_device_id OR v_existing.actor_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.event_type IS DISTINCT FROM (CASE WHEN p_status = 'active' THEN 'activated' ELSE 'deactivated' END) THEN
      RAISE EXCEPTION 'ID permintaan status perangkat dipakai untuk perubahan berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'status', p_status, 'alreadyApplied', true);
  END IF;
  SELECT * INTO v_device FROM public.boarding_gate_devices
  WHERE tenant_id = p_tenant_id AND id = p_device_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Perangkat tidak ditemukan pada tenant ini' USING ERRCODE = 'P0002'; END IF;
  IF v_device.status = p_status THEN
    RETURN jsonb_build_object('success', true, 'status', p_status, 'alreadyApplied', true);
  END IF;
  v_event_type := CASE WHEN p_status = 'active' THEN 'activated' ELSE 'deactivated' END;
  UPDATE public.boarding_gate_devices SET status = p_status, updated_at = now()
  WHERE tenant_id = p_tenant_id AND id = p_device_id;
  INSERT INTO public.boarding_gate_device_events (
    tenant_id, device_id, actor_user_id, client_request_id, event_type
  ) VALUES (p_tenant_id, p_device_id, p_actor_user_id, p_client_request_id, v_event_type);
  RETURN jsonb_build_object('success', true, 'status', p_status, 'alreadyApplied', false);
END;
$$;

CREATE FUNCTION public.import_tenant_boarding_gate_events(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT,
  p_device_id UUID,
  p_source_fingerprint TEXT,
  p_rows JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_device public.boarding_gate_devices%ROWTYPE;
  v_batch public.boarding_gate_import_batches%ROWTYPE;
  v_row JSONB;
  v_event_id TEXT;
  v_student_id UUID;
  v_direction TEXT;
  v_occurred_at TIMESTAMPTZ;
  v_seen INTEGER := 0;
  v_inserted INTEGER := 0;
  v_duplicate INTEGER := 0;
  v_batch_found BOOLEAN := FALSE;
  v_min TIMESTAMPTZ;
  v_max TIMESTAMPTZ;
  v_existing public.boarding_gate_events%ROWTYPE;
BEGIN
  v_role := public.assert_tenant_boarding_gate_admin(p_tenant_id, p_actor_user_id, p_expected_role);
  IF p_device_id IS NULL OR p_source_fingerprint IS NULL OR p_source_fingerprint !~ '^[0-9a-f]{64}$'
    OR p_rows IS NULL OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Impor log gerbang tidak valid atau melewati batas 1.000 record' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_rows) NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'Impor log gerbang tidak valid atau melewati batas 1.000 record' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_device FROM public.boarding_gate_devices
  WHERE tenant_id = p_tenant_id AND id = p_device_id AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Perangkat gerbang tidak aktif pada tenant ini' USING ERRCODE = '42501'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-gate-import:' || p_tenant_id::TEXT || ':' || p_source_fingerprint, 0
  ));
  SELECT * INTO v_batch FROM public.boarding_gate_import_batches
  WHERE tenant_id = p_tenant_id AND source_fingerprint = p_source_fingerprint;
  IF FOUND THEN
    v_batch_found := TRUE;
    IF v_batch.device_id IS DISTINCT FROM p_device_id OR v_batch.imported_by_user_id IS DISTINCT FROM p_actor_user_id
      OR v_batch.source_count <> jsonb_array_length(p_rows) THEN
      RAISE EXCEPTION 'Fingerprint impor sudah dipakai untuk data berbeda' USING ERRCODE = '23505';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_rows) AS item(value)
    WHERE jsonb_typeof(item.value) <> 'object'
      OR length(btrim(COALESCE(item.value->>'eventId', ''))) NOT BETWEEN 1 AND 180
      OR btrim(COALESCE(item.value->>'eventId', '')) ~ '[[:cntrl:]]'
      OR COALESCE(item.value->>'studentId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      OR COALESCE(item.value->>'direction', '') NOT IN ('entry', 'exit')
      OR COALESCE(item.value->>'occurredAt', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$'
  ) THEN RAISE EXCEPTION 'Ada baris log gerbang dengan format tidak valid' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM jsonb_array_elements(p_rows) AS item(value))
    <> (SELECT count(DISTINCT item.value->>'eventId') FROM jsonb_array_elements(p_rows) AS item(value)) THEN
    RAISE EXCEPTION 'ID peristiwa perangkat ganda dalam satu berkas' USING ERRCODE = '23505';
  END IF;

  FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows)
  LOOP
    v_seen := v_seen + 1;
    v_event_id := btrim(v_row->>'eventId');
    v_student_id := (v_row->>'studentId')::UUID;
    v_direction := v_row->>'direction';
    v_occurred_at := (v_row->>'occurredAt')::TIMESTAMPTZ;
    IF NOT EXISTS (
      SELECT 1 FROM public.students student
      WHERE student.tenant_id = p_tenant_id AND student.id = v_student_id
        AND lower(btrim(COALESCE(student.status, ''))) NOT IN
          ('archived', 'archive', 'arsip', 'inactive', 'nonaktif', 'tidak aktif', 'alumni', 'graduated', 'lulus', 'dikeluarkan')
    ) THEN RAISE EXCEPTION 'Santri tidak aktif atau tidak ditemukan pada tenant ini' USING ERRCODE = '42501'; END IF;
    IF v_min IS NULL OR v_occurred_at < v_min THEN v_min := v_occurred_at; END IF;
    IF v_max IS NULL OR v_occurred_at > v_max THEN v_max := v_occurred_at; END IF;
    SELECT * INTO v_existing FROM public.boarding_gate_events
    WHERE tenant_id = p_tenant_id AND device_id = p_device_id AND external_event_id = v_event_id;
    IF FOUND THEN
      IF v_existing.student_id IS DISTINCT FROM v_student_id OR v_existing.direction IS DISTINCT FROM v_direction
        OR v_existing.occurred_at IS DISTINCT FROM v_occurred_at THEN
        RAISE EXCEPTION 'ID peristiwa perangkat sudah tersimpan dengan isi berbeda' USING ERRCODE = '23505';
      END IF;
      v_duplicate := v_duplicate + 1;
    END IF;
  END LOOP;

  -- A caller cannot reuse an existing fingerprint for a different payload.
  -- Every row in a replayed batch must still match its immutable event record.
  IF v_batch_found THEN
    IF v_duplicate <> v_seen OR v_batch.imported_count + v_batch.duplicate_count <> v_seen THEN
      RAISE EXCEPTION 'Fingerprint impor sudah dipakai untuk data berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'batchId', v_batch.id, 'imported', v_batch.imported_count,
      'duplicates', v_batch.duplicate_count, 'alreadyApplied', true);
  END IF;

  INSERT INTO public.boarding_gate_import_batches (
    tenant_id, device_id, source_fingerprint, imported_by_user_id,
    source_count, imported_count, duplicate_count, event_from, event_to
  ) VALUES (
    p_tenant_id, p_device_id, p_source_fingerprint, p_actor_user_id,
    v_seen, v_seen - v_duplicate, v_duplicate, v_min, v_max
  ) RETURNING * INTO v_batch;
  FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows)
  LOOP
    v_event_id := btrim(v_row->>'eventId');
    v_student_id := (v_row->>'studentId')::UUID;
    v_direction := v_row->>'direction';
    v_occurred_at := (v_row->>'occurredAt')::TIMESTAMPTZ;
    INSERT INTO public.boarding_gate_events (
      tenant_id, device_id, batch_id, external_event_id, student_id,
      direction, occurred_at, imported_by_user_id
    ) VALUES (
      p_tenant_id, p_device_id, v_batch.id, v_event_id, v_student_id,
      v_direction, v_occurred_at, p_actor_user_id
    ) ON CONFLICT (tenant_id, device_id, external_event_id) DO NOTHING;
    IF FOUND THEN v_inserted := v_inserted + 1; END IF;
  END LOOP;
  IF v_inserted <> v_seen - v_duplicate THEN
    RAISE EXCEPTION 'Data log gerbang berubah saat impor; jalankan ulang pratinjau' USING ERRCODE = '40001';
  END IF;
  RETURN jsonb_build_object('success', true, 'batchId', v_batch.id, 'imported', v_inserted,
    'duplicates', v_duplicate, 'alreadyApplied', false);
END;
$$;

REVOKE ALL ON FUNCTION public.assert_tenant_boarding_gate_admin(uuid, uuid, text),
  public.create_tenant_boarding_gate_device(uuid, uuid, text, uuid, text, text, text),
  public.set_tenant_boarding_gate_device_status(uuid, uuid, text, uuid, uuid, text),
  public.import_tenant_boarding_gate_events(uuid, uuid, text, uuid, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assert_tenant_boarding_gate_admin(uuid, uuid, text),
  public.create_tenant_boarding_gate_device(uuid, uuid, text, uuid, text, text, text),
  public.set_tenant_boarding_gate_device_status(uuid, uuid, text, uuid, uuid, text),
  public.import_tenant_boarding_gate_events(uuid, uuid, text, uuid, text, jsonb)
  TO service_role;

COMMIT;
