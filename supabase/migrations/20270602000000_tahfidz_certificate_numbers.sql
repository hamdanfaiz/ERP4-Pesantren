-- Explicit, tenant-scoped certificate issuance. Existing results and print references are preserved.
BEGIN;
ALTER TABLE public.tenant_naming_series
  DROP CONSTRAINT tenant_naming_series_series_key_check,
  DROP CONSTRAINT tenant_naming_series_module_id_check,
  DROP CONSTRAINT tenant_naming_series_key_module_check;
ALTER TABLE public.tenant_naming_series
  ADD CONSTRAINT tenant_naming_series_series_key_check CHECK (series_key IN (
    'nis','ppdb_registration','employee_number','building_code','room_code','class_code',
    'document_number','finance_receipt','asset_code','inventory_item_code','donation_receipt',
    'waqf_asset_code','laundry_order_number','cooperative_product_sku','marketplace_product_sku','tahfidz_certificate')),
  ADD CONSTRAINT tenant_naming_series_module_id_check CHECK (module_id IN (
    'master-data','ppdb','hris','document','finance','ga','donation','laundry','cooperative','marketplace','tahfidz')),
  ADD CONSTRAINT tenant_naming_series_key_module_check CHECK (
    (series_key='nis' AND module_id='master-data') OR (series_key='ppdb_registration' AND module_id='ppdb')
    OR (series_key='employee_number' AND module_id='hris')
    OR (series_key IN ('building_code','room_code','class_code') AND module_id='master-data')
    OR (series_key='document_number' AND module_id='document')
    OR (series_key='finance_receipt' AND module_id='finance')
    OR (series_key IN ('asset_code','inventory_item_code') AND module_id='ga')
    OR (series_key IN ('donation_receipt','waqf_asset_code') AND module_id='donation')
    OR (series_key='laundry_order_number' AND module_id='laundry')
    OR (series_key='cooperative_product_sku' AND module_id='cooperative')
    OR (series_key='marketplace_product_sku' AND module_id='marketplace')
    OR (series_key='tahfidz_certificate' AND module_id='tahfidz'));
CREATE FUNCTION public.seed_tahfidz_certificate_series() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.status='active' THEN
    INSERT INTO public.tenant_naming_series(tenant_id,series_key,module_id,display_name,description,format_template,sequence_width,reset_period,start_number)
    VALUES(NEW.id,'tahfidz_certificate','tahfidz','Nomor Sertifikat Tahfidz','Nomor unik sertifikat hasil ujian Tahfidz yang diterbitkan.',
      'THF/{{YEAR}}/{{SEQ}}',6,'yearly',1) ON CONFLICT (tenant_id,series_key) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tenants_seed_tahfidz_certificate_series AFTER INSERT OR UPDATE OF status ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.seed_tahfidz_certificate_series();
INSERT INTO public.tenant_naming_series(tenant_id,series_key,module_id,display_name,description,format_template,sequence_width,reset_period,start_number)
SELECT id,'tahfidz_certificate','tahfidz','Nomor Sertifikat Tahfidz','Nomor unik sertifikat hasil ujian Tahfidz yang diterbitkan.',
 'THF/{{YEAR}}/{{SEQ}}',6,'yearly',1 FROM public.tenants WHERE status='active'
ON CONFLICT (tenant_id,series_key) DO NOTHING;
CREATE TABLE public.tahfidz_certificates (
  tenant_id uuid NOT NULL, session_id uuid NOT NULL, certificate_number text NOT NULL,
  issued_by uuid NOT NULL, issued_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(tenant_id,session_id), UNIQUE(tenant_id,certificate_number),
  FOREIGN KEY(tenant_id,session_id) REFERENCES public.tahfidz_sessions(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(tenant_id,issued_by) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX tahfidz_certificate_number_normalized ON public.tahfidz_certificates(tenant_id,lower(btrim(certificate_number)));
ALTER TABLE public.tahfidz_certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tahfidz_certificates FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.tahfidz_certificates FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.tahfidz_certificates TO service_role;
CREATE FUNCTION public.allocate_tenant_tahfidz_certificate_number(
  p_tenant_id UUID, p_series_key TEXT, p_effective_date DATE, p_client_request_id UUID
)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_series public.tenant_naming_series%ROWTYPE;
  v_period_key TEXT;
  v_sequence BIGINT;
  v_code TEXT;
  v_attempt INTEGER;
  v_year TEXT;
  v_month TEXT;
  v_available BOOLEAN;
BEGIN
  IF p_tenant_id IS NULL OR p_client_request_id IS NULL OR p_effective_date IS NULL
    OR p_series_key NOT IN ('tahfidz_certificate') THEN
    RAISE EXCEPTION 'Permintaan alokasi nomor tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_series FROM public.tenant_naming_series
  WHERE tenant_id = p_tenant_id AND series_key = p_series_key FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Seri belum diinisialisasi untuk tenant' USING ERRCODE = 'P0002'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'naming-series-allocation:' || p_tenant_id::TEXT || ':' || p_series_key || ':' || p_client_request_id::TEXT, 0
  ));
  SELECT business_code INTO v_code FROM public.tenant_naming_series_allocations
  WHERE tenant_id = p_tenant_id AND series_key = p_series_key AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN v_code; END IF;
  IF NOT v_series.is_active THEN RAISE EXCEPTION 'Seri penomoran tidak aktif pada tenant ini' USING ERRCODE = '23514'; END IF;

  v_year := to_char(p_effective_date, 'YYYY');
  v_month := to_char(p_effective_date, 'MM');
  v_period_key := CASE v_series.reset_period WHEN 'yearly' THEN v_year WHEN 'monthly' THEN v_year || v_month ELSE 'all' END;
  FOR v_attempt IN 1..100000 LOOP
    INSERT INTO public.tenant_naming_series_counters (tenant_id, series_key, period_key, last_value)
    VALUES (p_tenant_id, p_series_key, v_period_key, v_series.start_number)
    ON CONFLICT (tenant_id, series_key, period_key)
    DO UPDATE SET last_value = public.tenant_naming_series_counters.last_value + 1, updated_at = now()
    RETURNING last_value INTO v_sequence;
    IF v_sequence > power(10::NUMERIC, v_series.sequence_width)::BIGINT - 1 THEN
      RAISE EXCEPTION 'Nomor seri telah mencapai batas digit yang dikonfigurasi' USING ERRCODE = '23505';
    END IF;
    v_code := replace(v_series.format_template, '{{YEAR}}', v_year);
    v_code := replace(v_code, '{{MONTH}}', v_month);
    v_code := replace(v_code, '{{SEQ}}', lpad(v_sequence::TEXT, v_series.sequence_width, '0'));
    v_available := NOT EXISTS (SELECT 1 FROM public.tahfidz_certificates c
      WHERE c.tenant_id=p_tenant_id AND lower(btrim(c.certificate_number))=lower(btrim(v_code)));
    IF v_available AND NOT EXISTS (SELECT 1 FROM public.tenant_naming_series_allocations a
      WHERE a.tenant_id = p_tenant_id AND a.series_key = p_series_key AND lower(btrim(a.business_code)) = lower(btrim(v_code))) THEN
      INSERT INTO public.tenant_naming_series_allocations (
        tenant_id, series_key, period_key, sequence_number, business_code, client_request_id
      ) VALUES (p_tenant_id, p_series_key, v_period_key, v_sequence, v_code, p_client_request_id);
      RETURN v_code;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'Tidak ada nomor unik yang tersedia pada seri tenant ini' USING ERRCODE = '23505';
END;
$$;
CREATE FUNCTION public.save_tenant_tahfidz_naming_series(
  p_tenant_id UUID, p_actor_user_id UUID, p_series_key TEXT, p_format_template TEXT,
  p_sequence_width SMALLINT, p_reset_period TEXT, p_start_number BIGINT,
  p_is_active BOOLEAN, p_client_request_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_module TEXT;
  v_role TEXT;
  v_permissions JSONB;
  v_series public.tenant_naming_series%ROWTYPE;
  v_existing public.tenant_naming_series_events%ROWTYPE;
  v_payload JSONB;
  v_sample TEXT;
  v_pattern TEXT;
  v_max_length INTEGER;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_client_request_id IS NULL
    OR p_series_key NOT IN ('tahfidz_certificate')
    OR p_format_template IS NULL OR length(btrim(p_format_template)) NOT BETWEEN 1 AND 120
    OR p_sequence_width IS NULL OR p_sequence_width NOT BETWEEN 1 AND 12
    OR p_reset_period NOT IN ('never', 'yearly', 'monthly') OR p_start_number IS NULL OR p_start_number < 1
    OR p_start_number > 999999999999 OR p_start_number > power(10::NUMERIC, p_sequence_width)::BIGINT - 1
    OR p_is_active IS NULL
    OR length(p_format_template) - length(replace(p_format_template, '{{SEQ}}', '')) <> 7
    OR length(p_format_template) - length(replace(p_format_template, '{{YEAR}}', '')) > 8
    OR length(p_format_template) - length(replace(p_format_template, '{{MONTH}}', '')) > 9
    OR p_format_template ~ '[[:cntrl:]]'
    OR replace(replace(replace(p_format_template, '{{YEAR}}', ''), '{{MONTH}}', ''), '{{SEQ}}', '') ~ '[{}]'
    OR (p_reset_period IN ('yearly', 'monthly') AND position('{{YEAR}}' IN p_format_template) = 0)
    OR (p_reset_period = 'monthly' AND position('{{MONTH}}' IN p_format_template) = 0) THEN
    RAISE EXCEPTION 'Konfigurasi seri penomoran tidak valid' USING ERRCODE = '22023';
  END IF;
  v_module := 'tahfidz';
  v_max_length := 50;
  v_pattern := '^[A-Za-z0-9][A-Za-z0-9./_-]{0,49}$';
  v_sample := replace(replace(p_format_template, '{{YEAR}}', '2026'), '{{MONTH}}', '11');
  v_sample := replace(v_sample, '{{SEQ}}', lpad('1', p_sequence_width, '0'));
  IF position('{{GRADE}}' IN p_format_template) > 0 OR length(v_sample) > v_max_length OR v_sample !~ v_pattern THEN
    RAISE EXCEPTION 'Pola nomor tidak sesuai panjang atau karakter yang didukung' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active' FOR SHARE) THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT role::TEXT, module_permissions INTO v_role, v_permissions FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active' FOR SHARE;
  IF v_role IS NULL OR v_role NOT IN ('admin', 'super_admin') OR (v_role <> 'super_admin' AND CASE
    WHEN v_permissions ? v_module THEN jsonb_typeof(v_permissions -> v_module) = 'boolean' AND v_permissions ->> v_module = 'true'
    ELSE v_role = 'admin' END IS NOT TRUE) THEN
    RAISE EXCEPTION 'Admin tenant dengan akses modul terkait diperlukan' USING ERRCODE = '42501';
  END IF;
  v_payload := jsonb_build_object('formatTemplate', p_format_template, 'sequenceWidth', p_sequence_width,
    'resetPeriod', p_reset_period, 'startNumber', p_start_number, 'isActive', p_is_active);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'naming-series-config:' || p_tenant_id::TEXT || ':' || p_client_request_id::TEXT, 0));
  SELECT * INTO v_existing FROM public.tenant_naming_series_events
  WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_existing.actor_user_id IS DISTINCT FROM p_actor_user_id OR v_existing.series_key IS DISTINCT FROM p_series_key
      OR v_existing.payload IS DISTINCT FROM v_payload THEN
      RAISE EXCEPTION 'ID permintaan konfigurasi telah digunakan untuk perubahan lain' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('alreadyApplied', true, 'seriesKey', p_series_key);
  END IF;
  SELECT * INTO v_series FROM public.tenant_naming_series
  WHERE tenant_id = p_tenant_id AND series_key = p_series_key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Seri belum diinisialisasi untuk tenant' USING ERRCODE = 'P0002'; END IF;
  UPDATE public.tenant_naming_series SET format_template = p_format_template, sequence_width = p_sequence_width,
    reset_period = p_reset_period, start_number = p_start_number, is_active = p_is_active,
    updated_by_user_id = p_actor_user_id, updated_at = now()
  WHERE tenant_id = p_tenant_id AND series_key = p_series_key;
  INSERT INTO public.tenant_naming_series_events (tenant_id, client_request_id, series_key, actor_user_id, operation, payload)
  VALUES (p_tenant_id, p_client_request_id, p_series_key, p_actor_user_id, 'updated', v_payload);
  IF v_series.start_number IS DISTINCT FROM p_start_number THEN
    UPDATE public.tenant_naming_series_counters SET last_value = GREATEST(last_value, p_start_number - 1), updated_at = now()
    WHERE tenant_id = p_tenant_id AND series_key = p_series_key;
  END IF;
  RETURN jsonb_build_object('alreadyApplied', false, 'seriesKey', p_series_key);
END;
$$;

CREATE FUNCTION public.issue_tahfidz_certificate(p_tenant uuid,p_actor uuid,p_session uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE s public.tahfidz_sessions%ROWTYPE; p public.profiles%ROWTYPE; n text; z text;
BEGIN
  IF p_tenant IS NULL OR p_actor IS NULL OR p_session IS NULL THEN
    RAISE EXCEPTION 'Permintaan sertifikat tidak valid' USING ERRCODE='22023'; END IF;
  SELECT * INTO p FROM public.profiles WHERE tenant_id=p_tenant AND user_id=p_actor AND status='active' FOR SHARE;
  IF NOT FOUND OR p.role NOT IN ('admin','super_admin','ustadz') OR NOT EXISTS
    (SELECT 1 FROM public.tenants WHERE id=p_tenant AND status='active')
    OR (p.role<>'super_admin' AND p.module_permissions ? 'tahfidz'
      AND p.module_permissions->>'tahfidz' IS DISTINCT FROM 'true') THEN
    RAISE EXCEPTION 'Akses sertifikat ditolak' USING ERRCODE='42501'; END IF;
  SELECT * INTO s FROM public.tahfidz_sessions WHERE tenant_id=p_tenant AND id=p_session FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Hasil ujian tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF p.role='ustadz' AND NOT EXISTS (SELECT 1 FROM public.tahfidz_halaqahs h
    WHERE h.tenant_id=p_tenant AND h.id=s.halaqah_id AND h.ustadz_user_id=p_actor AND h.status='active') THEN
    RAISE EXCEPTION 'Akses halaqah ditolak' USING ERRCODE='42501'; END IF;
  IF s.kind<>'exam' OR s.status<>'completed' OR s.outcome IS DISTINCT FROM 'pass' OR s.score IS NULL
    OR s.score NOT BETWEEN 0 AND 100 OR s.juz_start IS NULL OR s.juz_end IS NULL THEN
    RAISE EXCEPTION 'Hanya hasil ujian lulus yang dapat diterbitkan' USING ERRCODE='23514'; END IF;
  SELECT certificate_number INTO n FROM public.tahfidz_certificates WHERE tenant_id=p_tenant AND session_id=p_session;
  IF FOUND THEN RETURN jsonb_build_object('certificateNumber',n); END IF;
  SELECT time_zone INTO z FROM public.tenants WHERE id=p_tenant;
  IF z IS NULL OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name=z) THEN
    RAISE EXCEPTION 'Zona waktu tenant tidak valid' USING ERRCODE='22023'; END IF;
  n:=public.allocate_tenant_tahfidz_certificate_number(p_tenant,'tahfidz_certificate',(now() AT TIME ZONE z)::date,p_session);
  INSERT INTO public.tahfidz_certificates(tenant_id,session_id,certificate_number,issued_by) VALUES(p_tenant,p_session,n,p_actor);
  RETURN jsonb_build_object('certificateNumber',n);
END $$;
REVOKE ALL ON FUNCTION public.seed_tahfidz_certificate_series() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.allocate_tenant_tahfidz_certificate_number(uuid,text,date,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.save_tenant_tahfidz_naming_series(uuid,uuid,text,text,smallint,text,bigint,boolean,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.save_tenant_tahfidz_naming_series(uuid,uuid,text,text,smallint,text,bigint,boolean,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.issue_tahfidz_certificate(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.issue_tahfidz_certificate(uuid,uuid,uuid) TO service_role;
COMMIT;
