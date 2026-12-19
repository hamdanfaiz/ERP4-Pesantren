-- Preserve existing customized academic access until attendance is explicitly granted.
BEGIN;
CREATE OR REPLACE FUNCTION public.check_academic_class_attendance_scope(t uuid, a uuid, r text, c text, d date)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE p public.profiles%ROWTYPE; class_unit uuid;
BEGIN
  IF t IS NULL OR a IS NULL OR r IS NULL OR r NOT IN ('admin','super_admin','ustadz')
     OR c IS NULL OR length(btrim(c)) NOT BETWEEN 1 AND 160 OR d IS NULL THEN
    RAISE EXCEPTION 'Permintaan kehadiran tidak valid' USING ERRCODE='22023';
  END IF;
  SELECT * INTO p FROM public.profiles WHERE tenant_id=t AND user_id=a AND status='active' FOR SHARE;
  IF NOT FOUND OR lower(btrim(p.role::text)) IS DISTINCT FROM r
     OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=t AND status='active')
     OR (r<>'super_admin' AND (
       (p.module_permissions ? 'academic' AND p.module_permissions->'academic' IS DISTINCT FROM 'true'::jsonb)
       OR (NOT coalesce(p.module_permissions ? 'academic.tab.attendance',false) AND EXISTS (
         SELECT 1 FROM jsonb_object_keys(coalesce(p.module_permissions,'{}'::jsonb)) AS key WHERE key LIKE 'academic.%'))
       OR (p.module_permissions ? 'academic.tab.attendance' AND p.module_permissions->'academic.tab.attendance' IS DISTINCT FROM 'true'::jsonb)
       OR (p.module_permissions ? 'academic.field.attendance-roster' AND p.module_permissions->'academic.field.attendance-roster' IS DISTINCT FROM 'true'::jsonb))) THEN
    RAISE EXCEPTION 'Akses kehadiran ditolak' USING ERRCODE='42501';
  END IF;
  SELECT organization_unit_id INTO class_unit FROM public.master_data_records
    WHERE tenant_id=t AND category='Kelas' AND id=c
      AND lower(btrim(status)) NOT IN ('inactive','nonaktif','disabled','arsip') FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kelas tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF r='ustadz' AND (
    p.organization_unit_id IS DISTINCT FROM class_unit
    OR NOT EXISTS (
      SELECT 1 FROM public.academic_homeroom_assignments h
      JOIN public.academic_terms term ON term.tenant_id=h.tenant_id AND term.id=h.term_id
      WHERE h.tenant_id=t AND h.class_id=c AND h.teacher_user_id=a AND term.status='open'
        AND d BETWEEN term.starts_on AND term.ends_on
    )) THEN RAISE EXCEPTION 'Kelas di luar penugasan wali kelas' USING ERRCODE='42501'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.list_academic_attendance_classes(t uuid, a uuid, r text, d date)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE p public.profiles%ROWTYPE; result jsonb;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE tenant_id=t AND user_id=a AND status='active';
  IF NOT FOUND OR r NOT IN ('admin','super_admin','ustadz') OR lower(btrim(p.role::text)) IS DISTINCT FROM r
    OR d IS NULL OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=t AND status='active')
    OR (r<>'super_admin' AND (
      (p.module_permissions ? 'academic' AND p.module_permissions->'academic' IS DISTINCT FROM 'true'::jsonb)
      OR (NOT coalesce(p.module_permissions ? 'academic.tab.attendance',false) AND EXISTS (
         SELECT 1 FROM jsonb_object_keys(coalesce(p.module_permissions,'{}'::jsonb)) AS key WHERE key LIKE 'academic.%'))
       OR (p.module_permissions ? 'academic.tab.attendance' AND p.module_permissions->'academic.tab.attendance' IS DISTINCT FROM 'true'::jsonb)
      OR (p.module_permissions ? 'academic.field.attendance-roster' AND p.module_permissions->'academic.field.attendance-roster' IS DISTINCT FROM 'true'::jsonb))) THEN
    RAISE EXCEPTION 'Akses kelas ditolak' USING ERRCODE='42501';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'unitName',c.unit_name)
    ORDER BY c.name,c.id),'[]'::jsonb) INTO result
  FROM (SELECT c.id,c.name,u.name AS unit_name FROM public.master_data_records c
    LEFT JOIN public.organization_units u ON u.tenant_id=c.tenant_id AND u.id=c.organization_unit_id
    WHERE c.tenant_id=t AND c.category='Kelas'
    AND lower(btrim(c.status)) NOT IN ('inactive','nonaktif','disabled','arsip')
    AND (r<>'ustadz' OR (c.organization_unit_id IS NOT DISTINCT FROM p.organization_unit_id AND EXISTS (
      SELECT 1 FROM public.academic_homeroom_assignments h JOIN public.academic_terms term
        ON term.tenant_id=h.tenant_id AND term.id=h.term_id
      WHERE h.tenant_id=t AND h.class_id=c.id AND h.teacher_user_id=a AND term.status='open' AND d BETWEEN term.starts_on AND term.ends_on)))
    ORDER BY c.name,c.id LIMIT 501) c;
  IF jsonb_array_length(result)>500 THEN RAISE EXCEPTION 'Daftar kelas melebihi batas aman' USING ERRCODE='54000'; END IF;
  RETURN result;
END $$;

COMMIT;
