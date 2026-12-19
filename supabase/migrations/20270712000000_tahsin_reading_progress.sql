-- Tahsin reading progress is independent of Quran memorization and its rankings.
BEGIN;
CREATE TABLE public.tahsin_reading_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  student_id uuid NOT NULL,
  halaqah_id uuid NOT NULL,
  book_code text NOT NULL CHECK (book_code IN ('iqra', 'qiroati', 'tilawati', 'ummi')),
  volume integer NOT NULL CHECK (volume BETWEEN 1 AND 30),
  page_start integer NOT NULL CHECK (page_start BETWEEN 1 AND 1000),
  page_end integer NOT NULL CHECK (page_end BETWEEN page_start AND 1000),
  result text NOT NULL CHECK (result IN ('lanjut', 'ulang', 'tuntas')),
  performed_at timestamptz NOT NULL,
  recorded_by_user_id uuid NOT NULL,
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, student_id) REFERENCES public.students(tenant_id, id),
  FOREIGN KEY (tenant_id, halaqah_id) REFERENCES public.tahfidz_halaqahs(tenant_id, id),
  FOREIGN KEY (tenant_id, recorded_by_user_id) REFERENCES public.profiles(tenant_id, user_id)
);
CREATE INDEX tahsin_reading_progress_history_idx
  ON public.tahsin_reading_progress (tenant_id, performed_at DESC, id DESC);
ALTER TABLE public.tahsin_reading_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tahsin_reading_progress FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.tahsin_reading_progress FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.tahsin_reading_progress TO service_role;

CREATE FUNCTION public.record_tahsin_progress(
  p_tenant_id uuid, p_student_id uuid, p_halaqah_id uuid, p_book_code text,
  p_volume integer, p_page_start integer, p_page_end integer, p_result text,
  p_performed_at timestamptz, p_actor_id uuid, p_expected_role text, p_client_request_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_role text;
  v_id uuid;
  v_existing public.tahsin_reading_progress%ROWTYPE;
BEGIN
  IF p_tenant_id IS NULL OR p_student_id IS NULL OR p_halaqah_id IS NULL OR p_actor_id IS NULL
    OR p_client_request_id IS NULL OR p_performed_at IS NULL
    OR p_book_code IS NULL OR p_book_code NOT IN ('iqra', 'qiroati', 'tilawati', 'ummi')
    OR p_volume IS NULL OR p_volume NOT BETWEEN 1 AND 30
    OR p_page_start IS NULL OR p_page_start NOT BETWEEN 1 AND 1000
    OR p_page_end IS NULL OR p_page_end NOT BETWEEN p_page_start AND 1000
    OR p_result IS NULL OR p_result NOT IN ('lanjut', 'ulang', 'tuntas') THEN
    RAISE EXCEPTION 'Data tahsin tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role::text)) INTO v_role FROM public.profiles
    WHERE tenant_id = p_tenant_id AND user_id = p_actor_id AND status = 'active';
  IF v_role IS NULL OR v_role NOT IN ('admin', 'super_admin', 'ustadz')
    OR p_expected_role IS NULL OR v_role <> lower(p_expected_role) THEN
    RAISE EXCEPTION 'Aktor tidak memiliki izin mencatat tahsin' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.students WHERE tenant_id = p_tenant_id
    AND id = p_student_id AND lower(status) <> 'archived') THEN
    RAISE EXCEPTION 'Santri tidak ditemukan' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tahfidz_halaqahs WHERE tenant_id = p_tenant_id
    AND id = p_halaqah_id AND status = 'active'
    AND (v_role <> 'ustadz' OR ustadz_user_id = p_actor_id)) THEN
    RAISE EXCEPTION 'Halaqah tidak tersedia untuk aktor ini' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tahfidz_memberships WHERE tenant_id = p_tenant_id
    AND student_id = p_student_id AND halaqah_id = p_halaqah_id AND status = 'active') THEN
    RAISE EXCEPTION 'Santri belum terdaftar pada halaqah ini' USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.tahsin_reading_progress
    (tenant_id, student_id, halaqah_id, book_code, volume, page_start, page_end, result,
     performed_at, recorded_by_user_id, client_request_id)
  VALUES (p_tenant_id, p_student_id, p_halaqah_id, p_book_code, p_volume, p_page_start,
    p_page_end, p_result, p_performed_at, p_actor_id, p_client_request_id)
  ON CONFLICT (tenant_id, client_request_id) DO NOTHING RETURNING id INTO v_id;
  IF v_id IS NOT NULL THEN
    RETURN jsonb_build_object('recordId', v_id, 'alreadyRecorded', false);
  END IF;
  SELECT * INTO v_existing FROM public.tahsin_reading_progress
    WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pencatatan belum dapat dipastikan' USING ERRCODE = '40001';
  END IF;
  IF ROW(v_existing.student_id, v_existing.halaqah_id, v_existing.book_code, v_existing.volume,
    v_existing.page_start, v_existing.page_end, v_existing.result, v_existing.performed_at,
    v_existing.recorded_by_user_id) IS DISTINCT FROM
    ROW(p_student_id, p_halaqah_id, p_book_code, p_volume, p_page_start, p_page_end, p_result,
    p_performed_at, p_actor_id) THEN
    RAISE EXCEPTION 'Kunci permintaan sudah digunakan untuk data berbeda' USING ERRCODE = '23505';
  END IF;
  RETURN jsonb_build_object('recordId', v_existing.id, 'alreadyRecorded', true);
END;
$$;
REVOKE ALL ON FUNCTION public.record_tahsin_progress(uuid,uuid,uuid,text,integer,integer,integer,text,timestamptz,uuid,text,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_tahsin_progress(uuid,uuid,uuid,text,integer,integer,integer,text,timestamptz,uuid,text,uuid)
  TO service_role;
COMMIT;
