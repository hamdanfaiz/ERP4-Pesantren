-- Explicit tenant/grade admission tracks. Existing applications remain unassigned.
BEGIN;
CREATE TABLE public.ppdb_selection_tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  grade_id uuid NOT NULL,
  grade_domain text GENERATED ALWAYS AS ('academic_grade_level') STORED,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  quota integer NOT NULL CHECK (quota BETWEEN 1 AND 5000),
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, grade_id, id),
  FOREIGN KEY (tenant_id, grade_domain, grade_id) REFERENCES public.tenant_reference_items(tenant_id, domain, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, updated_by) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX ppdb_selection_tracks_name_uq ON public.ppdb_selection_tracks(tenant_id,grade_id,lower(btrim(name)));
ALTER TABLE public.ppdb_selection_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ppdb_selection_tracks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.ppdb_selection_tracks FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.ppdb_selection_tracks TO service_role;
ALTER TABLE public.candidates ADD COLUMN selection_track_id uuid,
  ADD CONSTRAINT candidates_selection_track_grade_required CHECK (selection_track_id IS NULL OR grade_level_reference_id IS NOT NULL),
  ADD CONSTRAINT candidates_selection_track_fk FOREIGN KEY (tenant_id,grade_level_reference_id,selection_track_id)
    REFERENCES public.ppdb_selection_tracks(tenant_id,grade_id,id) ON DELETE RESTRICT;
CREATE INDEX candidates_selection_track_idx ON public.candidates(tenant_id,grade_level_reference_id,selection_track_id);

CREATE FUNCTION public.ppdb_selection_track_mutate(t uuid,a uuid,r text,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE g uuid; k uuid; c uuid; previous_track uuid; q integer; rev integer; z public.ppdb_selection_tracks%ROWTYPE; nm text; enabled boolean;
BEGIN
  IF r IS NULL OR r NOT IN ('admin','super_admin') OR NOT EXISTS (
    SELECT 1 FROM public.profiles p1 JOIN public.tenants t1 ON t1.id=p1.tenant_id
    WHERE p1.tenant_id=t AND p1.user_id=a AND p1.status='active'
      AND lower(btrim(p1.role::text))=r AND t1.status='active'
  ) THEN RAISE EXCEPTION 'Akses PPDB ditolak' USING ERRCODE='42501'; END IF;
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  IF p->>'action'='save' THEN
    g:=(p->>'gradeId')::uuid; k:=(p->>'id')::uuid; q:=(p->>'quota')::integer;
    nm:=btrim(p->>'name'); enabled:=(p->>'active')::boolean;
    IF nm IS NULL OR length(nm) NOT BETWEEN 1 AND 120 OR q IS NULL OR q NOT BETWEEN 1 AND 5000 OR enabled IS NULL THEN
      RAISE EXCEPTION 'Data jalur tidak valid' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM public.tenant_reference_items WHERE tenant_id=t AND id=g AND domain='academic_grade_level' AND status='active' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Jenjang tidak aktif' USING ERRCODE='23514'; END IF;
    IF k IS NULL THEN
      INSERT INTO public.ppdb_selection_tracks(tenant_id,grade_id,name,quota,active,updated_by)
        VALUES(t,g,nm,q,enabled,a) RETURNING * INTO z;
    ELSE
      rev:=(p->>'revision')::integer;
      UPDATE public.ppdb_selection_tracks SET name=nm,quota=q,active=enabled,revision=revision+1,updated_by=a,updated_at=now()
        WHERE tenant_id=t AND grade_id=g AND id=k AND revision=rev RETURNING * INTO z;
      IF NOT FOUND THEN RAISE EXCEPTION 'Jalur telah berubah, muat ulang' USING ERRCODE='23505'; END IF;
    END IF;
    RETURN jsonb_build_object('id',z.id,'revision',z.revision);
  ELSIF p->>'action'='assign' THEN
    c:=(p->>'candidateId')::uuid; k:=(p->>'trackId')::uuid;
    SELECT grade_level_reference_id,selection_track_id INTO g,previous_track FROM public.candidates WHERE tenant_id=t AND id=c FOR UPDATE;
    IF NOT FOUND OR g IS NULL THEN RAISE EXCEPTION 'Calon atau jenjang tidak ditemukan' USING ERRCODE='23514'; END IF;
    IF NOT (p ? 'expectedTrackId') OR previous_track IS DISTINCT FROM (p->>'expectedTrackId')::uuid THEN
      RAISE EXCEPTION 'Jalur calon telah berubah, muat ulang' USING ERRCODE='23505'; END IF;
    PERFORM 1 FROM public.tenant_reference_items WHERE tenant_id=t AND id=g AND domain='academic_grade_level' AND status='active' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Jenjang tidak aktif' USING ERRCODE='23514'; END IF;
    IF k IS NOT NULL THEN
      PERFORM 1 FROM public.ppdb_selection_tracks WHERE tenant_id=t AND grade_id=g AND id=k AND active FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Jalur tidak aktif atau berbeda jenjang' USING ERRCODE='23514'; END IF;
    END IF;
    UPDATE public.candidates SET selection_track_id=k WHERE tenant_id=t AND id=c;
    RETURN jsonb_build_object('candidateId',c,'trackId',k);
  END IF;
  RAISE EXCEPTION 'Tindakan tidak valid' USING ERRCODE='22023';
END $$;
REVOKE ALL ON FUNCTION public.ppdb_selection_track_mutate(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ppdb_selection_track_mutate(uuid,uuid,text,jsonb) TO service_role;
COMMIT;
