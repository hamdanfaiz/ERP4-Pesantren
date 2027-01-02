-- RPL and group/classical counseling services reuse academic terms and the
-- existing confidential case workflow. Group logs contain no private case notes.
BEGIN;

CREATE TABLE public.boarding_counseling_programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  academic_term_id UUID NOT NULL,
  code TEXT NOT NULL CHECK (code ~ '^[A-Z0-9_-]{2,40}$'),
  title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 3 AND 160),
  service_area TEXT NOT NULL CHECK (service_area IN ('personal','social','learning','career')),
  outline TEXT NOT NULL DEFAULT '' CHECK (length(outline) <= 5000),
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','closed')),
  created_by_user_id UUID NOT NULL,
  client_request_id UUID NOT NULL,
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  UNIQUE (tenant_id,academic_term_id,code),
  UNIQUE (tenant_id,client_request_id),
  FOREIGN KEY (tenant_id,academic_term_id) REFERENCES public.academic_terms(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,created_by_user_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT,
  CHECK (ends_on >= starts_on)
);

CREATE TABLE public.boarding_counseling_service_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  program_id UUID NOT NULL,
  service_kind TEXT NOT NULL CHECK (service_kind IN ('classical','group','cross_class')),
  service_area TEXT NOT NULL CHECK (service_area IN ('personal','social','learning','career')),
  title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 3 AND 160),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  material TEXT NOT NULL DEFAULT '' CHECK (length(material) <= 5000),
  facilitator_user_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','completed','cancelled')),
  created_by_user_id UUID NOT NULL,
  client_request_id UUID NOT NULL,
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  UNIQUE (tenant_id,client_request_id),
  FOREIGN KEY (tenant_id,program_id) REFERENCES public.boarding_counseling_programs(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,facilitator_user_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,created_by_user_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT,
  CHECK (ends_at > starts_at)
);

CREATE TABLE public.boarding_counseling_service_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  service_session_id UUID NOT NULL,
  student_id UUID NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present','absent','excused','late')),
  recorded_by_user_id UUID NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  UNIQUE (tenant_id,service_session_id,student_id),
  FOREIGN KEY (tenant_id,service_session_id) REFERENCES public.boarding_counseling_service_sessions(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,student_id) REFERENCES public.students(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,recorded_by_user_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT
);

CREATE TABLE public.boarding_counseling_service_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  program_id UUID NOT NULL,
  service_session_id UUID,
  student_id UUID,
  actor_user_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('program_created','program_status_changed','session_created','attendance_recorded','attendance_changed')),
  from_status TEXT,
  to_status TEXT,
  client_request_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  UNIQUE (tenant_id,client_request_id),
  FOREIGN KEY (tenant_id,program_id) REFERENCES public.boarding_counseling_programs(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,service_session_id) REFERENCES public.boarding_counseling_service_sessions(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,student_id) REFERENCES public.students(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,actor_user_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT,
  CHECK (
    (event_type IN ('program_created','program_status_changed') AND service_session_id IS NULL AND student_id IS NULL)
    OR (event_type='session_created' AND service_session_id IS NOT NULL AND student_id IS NULL)
    OR (event_type IN ('attendance_recorded','attendance_changed') AND service_session_id IS NOT NULL AND student_id IS NOT NULL AND to_status IS NOT NULL)
  )
);

CREATE INDEX boarding_counseling_program_term_idx
  ON public.boarding_counseling_programs(tenant_id,academic_term_id,status,starts_on);
CREATE INDEX boarding_counseling_service_schedule_idx
  ON public.boarding_counseling_service_sessions(tenant_id,starts_at,id);
CREATE INDEX boarding_counseling_service_attendance_student_idx
  ON public.boarding_counseling_service_attendance(tenant_id,student_id,recorded_at DESC);

ALTER TABLE public.boarding_counseling_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_programs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_service_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_service_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_service_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_service_attendance FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_service_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_service_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_counseling_programs,public.boarding_counseling_service_sessions,
  public.boarding_counseling_service_attendance,public.boarding_counseling_service_events
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON TABLE public.boarding_counseling_programs,
  public.boarding_counseling_service_sessions,public.boarding_counseling_service_attendance TO service_role;
GRANT SELECT,INSERT ON TABLE public.boarding_counseling_service_events TO service_role;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_program_terms(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE(term_id UUID,term_name TEXT,starts_on DATE,ends_on DATE)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-programs','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling program term access denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT t.id,t.name,t.starts_on,t.ends_on FROM public.academic_terms t
    WHERE t.tenant_id=p_tenant_id AND t.status='open' ORDER BY t.starts_on DESC,t.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_programs(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE(program_id UUID,term_id UUID,term_name TEXT,program_code TEXT,program_title TEXT,
  service_area TEXT,program_outline TEXT,starts_on DATE,ends_on DATE,program_status TEXT,
  service_session_count BIGINT,attendance_count BIGINT,created_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-programs','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling program access denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT p.id,p.academic_term_id,t.name,p.code,p.title,p.service_area,p.outline,p.starts_on,p.ends_on,p.status,
    (SELECT count(*) FROM public.boarding_counseling_service_sessions s WHERE s.tenant_id=p.tenant_id AND s.program_id=p.id),
    (SELECT count(*) FROM public.boarding_counseling_service_attendance a JOIN public.boarding_counseling_service_sessions s
      ON s.tenant_id=a.tenant_id AND s.id=a.service_session_id WHERE s.tenant_id=p.tenant_id AND s.program_id=p.id),p.created_at
  FROM public.boarding_counseling_programs p JOIN public.academic_terms t
    ON t.tenant_id=p.tenant_id AND t.id=p.academic_term_id
  WHERE p.tenant_id=p_tenant_id AND (v_role IN ('admin','super_admin') OR p.created_by_user_id=p_actor_user_id OR EXISTS(
    SELECT 1 FROM public.boarding_counseling_service_sessions s WHERE s.tenant_id=p.tenant_id
      AND s.program_id=p.id AND s.facilitator_user_id=p_actor_user_id))
  ORDER BY p.starts_on DESC,p.created_at DESC,p.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_boarding_counseling_program(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT,p_term_id UUID,p_code TEXT,p_title TEXT,
  p_service_area TEXT,p_outline TEXT,p_starts_on DATE,p_ends_on DATE,p_client_request_id UUID,p_payload_fingerprint TEXT
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_existing public.boarding_counseling_programs%ROWTYPE; v_id UUID;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.manage-counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-programs','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling program write access denied' USING ERRCODE='42501';
  END IF;
  IF p_term_id IS NULL OR p_starts_on IS NULL OR p_ends_on IS NULL OR p_ends_on<p_starts_on
    OR p_code !~ '^[A-Z0-9_-]{2,40}$' OR p_title IS NULL OR length(btrim(p_title)) NOT BETWEEN 3 AND 160
    OR p_service_area IS NULL OR p_service_area NOT IN ('personal','social','learning','career') OR length(coalesce(p_outline,''))>5000
    OR p_client_request_id IS NULL OR p_payload_fingerprint IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Counseling program values invalid' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.academic_terms t WHERE t.tenant_id=p_tenant_id AND t.id=p_term_id
      AND t.status='open' AND p_starts_on>=t.starts_on AND p_ends_on<=t.ends_on) THEN
    RAISE EXCEPTION 'Counseling program must fit an open academic term' USING ERRCODE='23503';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('counseling-program:'||p_tenant_id::text||':'||p_client_request_id::text,0));
  SELECT * INTO v_existing FROM public.boarding_counseling_programs WHERE tenant_id=p_tenant_id AND client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_existing.created_by_user_id IS DISTINCT FROM p_actor_user_id OR v_existing.payload_fingerprint IS DISTINCT FROM p_payload_fingerprint THEN
      RAISE EXCEPTION 'Counseling program request ID reused for another payload' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('programId',v_existing.id,'alreadyApplied',true);
  END IF;
  INSERT INTO public.boarding_counseling_programs(tenant_id,academic_term_id,code,title,service_area,outline,starts_on,ends_on,
    created_by_user_id,client_request_id,payload_fingerprint)
  VALUES(p_tenant_id,p_term_id,btrim(p_code),btrim(p_title),p_service_area,btrim(coalesce(p_outline,'')),p_starts_on,p_ends_on,
    p_actor_user_id,p_client_request_id,p_payload_fingerprint) RETURNING id INTO v_id;
  INSERT INTO public.boarding_counseling_service_events(tenant_id,program_id,actor_user_id,event_type,client_request_id)
  VALUES(p_tenant_id,v_id,p_actor_user_id,'program_created',p_client_request_id);
  RETURN jsonb_build_object('programId',v_id,'alreadyApplied',false);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_boarding_counseling_program_status(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT,p_program_id UUID,p_action TEXT,p_client_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_program public.boarding_counseling_programs%ROWTYPE;
        v_event public.boarding_counseling_service_events%ROWTYPE; v_next_status TEXT;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.manage-counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-programs','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling program status access denied' USING ERRCODE='42501';
  END IF;
  IF p_program_id IS NULL OR p_client_request_id IS NULL OR p_action IS NULL OR p_action NOT IN ('publish','close') THEN
    RAISE EXCEPTION 'Counseling program status values invalid' USING ERRCODE='22023';
  END IF;
  v_next_status := CASE WHEN p_action='publish' THEN 'published' ELSE 'closed' END;
  PERFORM pg_advisory_xact_lock(hashtextextended('counseling-program-status:'||p_tenant_id::text||':'||p_client_request_id::text,0));
  SELECT * INTO v_event FROM public.boarding_counseling_service_events
    WHERE tenant_id=p_tenant_id AND client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_event.program_id IS DISTINCT FROM p_program_id OR v_event.event_type<>'program_status_changed'
      OR v_event.to_status IS DISTINCT FROM v_next_status OR v_event.actor_user_id IS DISTINCT FROM p_actor_user_id THEN
      RAISE EXCEPTION 'Counseling program status request ID reused for another payload' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('success',true,'alreadyApplied',true);
  END IF;
  SELECT * INTO v_program FROM public.boarding_counseling_programs
    WHERE tenant_id=p_tenant_id AND id=p_program_id FOR UPDATE;
  IF NOT FOUND OR (v_role='ustadz' AND v_program.created_by_user_id<>p_actor_user_id AND NOT EXISTS(
    SELECT 1 FROM public.boarding_counseling_service_sessions s
      WHERE s.tenant_id=p_tenant_id AND s.program_id=p_program_id AND s.facilitator_user_id=p_actor_user_id
  )) THEN
    RAISE EXCEPTION 'Counseling program is unavailable' USING ERRCODE='42501';
  END IF;
  IF p_action='publish' AND NOT EXISTS(SELECT 1 FROM public.academic_terms t
      WHERE t.tenant_id=p_tenant_id AND t.id=v_program.academic_term_id AND t.status='open') THEN
    RAISE EXCEPTION 'Counseling program term is not open' USING ERRCODE='23503';
  END IF;
  IF (p_action='publish' AND v_program.status<>'draft') OR (p_action='close' AND v_program.status<>'published') THEN
    RAISE EXCEPTION 'Counseling program status transition is invalid' USING ERRCODE='22023';
  END IF;
  UPDATE public.boarding_counseling_programs SET status=v_next_status,updated_at=now()
    WHERE tenant_id=p_tenant_id AND id=p_program_id;
  INSERT INTO public.boarding_counseling_service_events(tenant_id,program_id,actor_user_id,event_type,from_status,to_status,client_request_id)
  VALUES(p_tenant_id,p_program_id,p_actor_user_id,'program_status_changed',v_program.status,v_next_status,p_client_request_id);
  RETURN jsonb_build_object('success',true,'alreadyApplied',false);
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_service_sessions(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE(session_id UUID,program_id UUID,program_title TEXT,service_kind TEXT,service_area TEXT,session_title TEXT,
  starts_at TIMESTAMPTZ,ends_at TIMESTAMPTZ,material TEXT,facilitator_user_id UUID,facilitator_name TEXT,
  session_status TEXT,attendance_count BIGINT,created_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-programs','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling service session access denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT s.id,s.program_id,p.title,s.service_kind,s.service_area,s.title,s.starts_at,s.ends_at,s.material,
    s.facilitator_user_id,profile.display_name::text,s.status,
    (SELECT count(*) FROM public.boarding_counseling_service_attendance a WHERE a.tenant_id=s.tenant_id AND a.service_session_id=s.id),s.created_at
  FROM public.boarding_counseling_service_sessions s
  JOIN public.boarding_counseling_programs p ON p.tenant_id=s.tenant_id AND p.id=s.program_id
  JOIN public.profiles profile ON profile.tenant_id=s.tenant_id AND profile.user_id=s.facilitator_user_id
  WHERE s.tenant_id=p_tenant_id AND (v_role IN ('admin','super_admin') OR s.facilitator_user_id=p_actor_user_id)
  ORDER BY s.starts_at DESC,s.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_service_students(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE(student_id UUID,student_name TEXT,grade TEXT,class_id TEXT)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.record-counseling-service-attendance','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-service-student-identifiers','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling service student access denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT s.id,s.name::TEXT,coalesce(s.grade,''),s.class_id
    FROM public.students s
    WHERE s.tenant_id=p_tenant_id AND lower(coalesce(s.status,'')) NOT IN ('archived','inactive','graduated')
      AND (v_role<>'ustadz' OR public.boarding_user_can_access_student(p_tenant_id,p_actor_user_id,s.id))
    ORDER BY s.name,s.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_service_facilitators(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE(facilitator_user_id UUID,facilitator_name TEXT)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.manage-counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-programs','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling facilitator access denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT p.user_id,p.display_name::TEXT FROM public.profiles p
    WHERE p.tenant_id=p_tenant_id AND p.role='ustadz' AND p.status='active'
      AND coalesce(p.module_permissions->>'boarding','false')='true'
      AND coalesce(p.module_permissions->>'boarding.tab.counseling-programs','false')='true'
      AND (v_role IN ('admin','super_admin') OR p.user_id=p_actor_user_id)
    ORDER BY p.display_name,p.user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_boarding_counseling_service_session(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT,p_program_id UUID,p_service_kind TEXT,p_service_area TEXT,
  p_title TEXT,p_starts_at TIMESTAMPTZ,p_ends_at TIMESTAMPTZ,p_material TEXT,p_facilitator_user_id UUID,
  p_client_request_id UUID,p_payload_fingerprint TEXT
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_existing public.boarding_counseling_service_sessions%ROWTYPE; v_id UUID;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.manage-counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-programs','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling service session write access denied' USING ERRCODE='42501';
  END IF;
  IF p_program_id IS NULL OR p_service_kind IS NULL OR p_service_kind NOT IN ('classical','group','cross_class')
    OR p_service_area IS NULL OR p_service_area NOT IN ('personal','social','learning','career') OR p_title IS NULL
    OR length(btrim(p_title)) NOT BETWEEN 3 AND 160 OR p_starts_at IS NULL OR p_ends_at<=p_starts_at
    OR length(coalesce(p_material,''))>5000 OR p_facilitator_user_id IS NULL OR p_client_request_id IS NULL
    OR p_payload_fingerprint IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Counseling service session values invalid' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.boarding_counseling_programs p WHERE p.tenant_id=p_tenant_id AND p.id=p_program_id
      AND p.status='published' AND p.service_area=p_service_area AND p.starts_on<=p_starts_at::date AND p.ends_on>=p_ends_at::date)
    OR NOT EXISTS(SELECT 1 FROM public.profiles f WHERE f.tenant_id=p_tenant_id AND f.user_id=p_facilitator_user_id
      AND f.role='ustadz' AND f.status='active' AND coalesce(f.module_permissions->>'boarding','false')='true'
      AND coalesce(f.module_permissions->>'boarding.tab.counseling-programs','false')='true') THEN
    RAISE EXCEPTION 'Counseling program or facilitator is unavailable' USING ERRCODE='23503';
  END IF;
  IF v_role='ustadz' AND p_facilitator_user_id<>p_actor_user_id THEN
    RAISE EXCEPTION 'Ustadz may schedule only their own counseling service' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('counseling-service:'||p_tenant_id::text||':'||p_client_request_id::text,0));
  SELECT * INTO v_existing FROM public.boarding_counseling_service_sessions WHERE tenant_id=p_tenant_id AND client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_existing.created_by_user_id IS DISTINCT FROM p_actor_user_id OR v_existing.payload_fingerprint IS DISTINCT FROM p_payload_fingerprint THEN
      RAISE EXCEPTION 'Counseling service request ID reused for another payload' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('sessionId',v_existing.id,'alreadyApplied',true);
  END IF;
  INSERT INTO public.boarding_counseling_service_sessions(tenant_id,program_id,service_kind,service_area,title,starts_at,ends_at,
    material,facilitator_user_id,created_by_user_id,client_request_id,payload_fingerprint)
  VALUES(p_tenant_id,p_program_id,p_service_kind,p_service_area,btrim(p_title),p_starts_at,p_ends_at,btrim(coalesce(p_material,'')),
    p_facilitator_user_id,p_actor_user_id,p_client_request_id,p_payload_fingerprint) RETURNING id INTO v_id;
  INSERT INTO public.boarding_counseling_service_events(tenant_id,program_id,service_session_id,actor_user_id,event_type,client_request_id)
  VALUES(p_tenant_id,p_program_id,v_id,p_actor_user_id,'session_created',p_client_request_id);
  RETURN jsonb_build_object('sessionId',v_id,'alreadyApplied',false);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_boarding_counseling_service_attendance(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT,p_session_id UUID,p_student_id UUID,p_status TEXT,p_client_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_session public.boarding_counseling_service_sessions%ROWTYPE;
        v_current public.boarding_counseling_service_attendance%ROWTYPE; v_event public.boarding_counseling_service_events%ROWTYPE; v_id UUID;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.record-counseling-service-attendance','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-service-student-identifiers','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling attendance access denied' USING ERRCODE='42501';
  END IF;
  IF p_session_id IS NULL OR p_student_id IS NULL OR p_status IS NULL OR p_status NOT IN ('present','absent','excused','late') OR p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'Counseling attendance values invalid' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_session FROM public.boarding_counseling_service_sessions
    WHERE tenant_id=p_tenant_id AND id=p_session_id AND status<>'cancelled' FOR SHARE;
  IF NOT FOUND OR (v_role='ustadz' AND v_session.facilitator_user_id<>p_actor_user_id)
    OR NOT EXISTS(SELECT 1 FROM public.students s WHERE s.tenant_id=p_tenant_id AND s.id=p_student_id AND lower(coalesce(s.status,''))<>'archived')
    OR (v_role='ustadz' AND NOT public.boarding_user_can_access_student(p_tenant_id,p_actor_user_id,p_student_id)) THEN
    RAISE EXCEPTION 'Counseling attendance subject is unavailable' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('counseling-attendance:'||p_tenant_id::text||':'||p_client_request_id::text,0));
  SELECT * INTO v_event FROM public.boarding_counseling_service_events WHERE tenant_id=p_tenant_id AND client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_event.service_session_id IS DISTINCT FROM p_session_id OR v_event.student_id IS DISTINCT FROM p_student_id
      OR v_event.to_status IS DISTINCT FROM p_status OR v_event.actor_user_id IS DISTINCT FROM p_actor_user_id THEN
      RAISE EXCEPTION 'Counseling attendance request ID reused for another payload' USING ERRCODE='23505';
    END IF;
    SELECT id INTO v_id FROM public.boarding_counseling_service_attendance
      WHERE tenant_id=p_tenant_id AND service_session_id=p_session_id AND student_id=p_student_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Counseling attendance retry has no matching row' USING ERRCODE='P0002'; END IF;
    RETURN jsonb_build_object('attendanceId',v_id,'alreadyApplied',true);
  END IF;
  SELECT * INTO v_current FROM public.boarding_counseling_service_attendance
    WHERE tenant_id=p_tenant_id AND service_session_id=p_session_id AND student_id=p_student_id FOR UPDATE;
  INSERT INTO public.boarding_counseling_service_attendance(tenant_id,service_session_id,student_id,status,recorded_by_user_id)
  VALUES(p_tenant_id,p_session_id,p_student_id,p_status,p_actor_user_id)
  ON CONFLICT(tenant_id,service_session_id,student_id) DO UPDATE SET status=excluded.status,recorded_by_user_id=excluded.recorded_by_user_id,recorded_at=now()
  RETURNING id INTO v_id;
  INSERT INTO public.boarding_counseling_service_events(tenant_id,program_id,service_session_id,student_id,actor_user_id,event_type,from_status,to_status,client_request_id)
  VALUES(p_tenant_id,v_session.program_id,p_session_id,p_student_id,p_actor_user_id,
    CASE WHEN v_current.id IS NULL THEN 'attendance_recorded' ELSE 'attendance_changed' END,v_current.status,p_status,p_client_request_id);
  RETURN jsonb_build_object('attendanceId',v_id,'alreadyApplied',false);
END;
$$;

REVOKE ALL ON FUNCTION public.list_boarding_counseling_program_terms(UUID,UUID,TEXT),
  public.list_boarding_counseling_programs(UUID,UUID,TEXT),
  public.create_boarding_counseling_program(UUID,UUID,TEXT,UUID,TEXT,TEXT,TEXT,TEXT,DATE,DATE,UUID,TEXT),
  public.set_boarding_counseling_program_status(UUID,UUID,TEXT,UUID,TEXT,UUID),
  public.list_boarding_counseling_service_sessions(UUID,UUID,TEXT),
  public.list_boarding_counseling_service_students(UUID,UUID,TEXT),
  public.list_boarding_counseling_service_facilitators(UUID,UUID,TEXT),
  public.create_boarding_counseling_service_session(UUID,UUID,TEXT,UUID,TEXT,TEXT,TEXT,TIMESTAMPTZ,TIMESTAMPTZ,TEXT,UUID,UUID,TEXT),
  public.record_boarding_counseling_service_attendance(UUID,UUID,TEXT,UUID,UUID,TEXT,UUID)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_program_terms(UUID,UUID,TEXT),
  public.list_boarding_counseling_programs(UUID,UUID,TEXT),
  public.create_boarding_counseling_program(UUID,UUID,TEXT,UUID,TEXT,TEXT,TEXT,TEXT,DATE,DATE,UUID,TEXT),
  public.set_boarding_counseling_program_status(UUID,UUID,TEXT,UUID,TEXT,UUID),
  public.list_boarding_counseling_service_sessions(UUID,UUID,TEXT),
  public.list_boarding_counseling_service_students(UUID,UUID,TEXT),
  public.list_boarding_counseling_service_facilitators(UUID,UUID,TEXT),
  public.create_boarding_counseling_service_session(UUID,UUID,TEXT,UUID,TEXT,TEXT,TEXT,TIMESTAMPTZ,TIMESTAMPTZ,TEXT,UUID,UUID,TEXT),
  public.record_boarding_counseling_service_attendance(UUID,UUID,TEXT,UUID,UUID,TEXT,UUID)
  TO service_role;

COMMENT ON TABLE public.boarding_counseling_programs IS
  'RPL plans for counseling services linked to an open academic term; no student case notes are stored here.';
COMMENT ON TABLE public.boarding_counseling_service_sessions IS
  'Classical, group, and cross-class counseling service logs. Material is program-level, not confidential individual case content.';
COMMENT ON TABLE public.boarding_counseling_service_events IS
  'Append-only audit metadata for program service attendance; never stores private counseling notes.';
COMMIT;
