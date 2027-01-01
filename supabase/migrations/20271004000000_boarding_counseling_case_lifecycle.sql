-- Case lifecycle and structured counseling referral workflow.
-- Student details remain tenant-scoped; no referral narrative is stored.
BEGIN;

ALTER TABLE public.boarding_counseling_sessions
  ADD COLUMN case_status TEXT NOT NULL DEFAULT 'needs_review'
    CHECK (case_status IN ('needs_review','open','in_progress','monitoring','closed','referred')),
  ADD COLUMN case_status_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN case_status_updated_by UUID,
  ADD CONSTRAINT boarding_counseling_sessions_status_actor_fk
    FOREIGN KEY (tenant_id, case_status_updated_by) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT;
ALTER TABLE public.boarding_counseling_sessions ALTER COLUMN case_status SET DEFAULT 'open';

CREATE TABLE public.boarding_counseling_case_status_events (
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  from_status TEXT NOT NULL CHECK (from_status IN ('needs_review','open','in_progress','monitoring','closed','referred')),
  to_status TEXT NOT NULL CHECK (to_status IN ('open','in_progress','monitoring','closed','referred')),
  reason_code TEXT NOT NULL CHECK (reason_code IN ('case_opened','follow_up_needed','progress_review','goal_met','external_referral','administrative_correction')),
  client_request_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,client_request_id),
  FOREIGN KEY (tenant_id,session_id) REFERENCES public.boarding_counseling_sessions(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,actor_user_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT
);
CREATE INDEX boarding_counseling_case_status_events_session_idx
  ON public.boarding_counseling_case_status_events(tenant_id,session_id,created_at DESC);

CREATE TABLE public.boarding_counseling_referral_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL,
  requester_user_id UUID NOT NULL,
  assigned_counselor_user_id UUID,
  service_area TEXT NOT NULL CHECK (service_area IN ('personal','social','learning','career','health')),
  reason_code TEXT NOT NULL CHECK (reason_code IN ('academic_progress','attendance','peer_relationship','adaptation','family_transition','health_support','career_planning','other')),
  priority TEXT NOT NULL DEFAULT 'routine' CHECK (priority IN ('routine','soon')),
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','assigned','accepted','declined','in_progress','monitoring','referred_external','closed')),
  external_provider_type TEXT CHECK (external_provider_type IS NULL OR external_provider_type IN ('psychologist','psychiatrist','doctor','child_protection','education','other')),
  external_provider_name_ciphertext TEXT CHECK (external_provider_name_ciphertext IS NULL OR (external_provider_name_ciphertext ~ '^v1:[0-9a-f]+$' AND length(external_provider_name_ciphertext) BETWEEN 61 AND 6059)),
  external_follow_up_on DATE,
  client_request_id UUID NOT NULL,
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  UNIQUE (tenant_id,client_request_id),
  FOREIGN KEY (tenant_id,student_id) REFERENCES public.students(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,requester_user_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,assigned_counselor_user_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT,
  CHECK ((external_provider_type IS NULL) = (external_provider_name_ciphertext IS NULL)),
  CHECK (status<>'referred_external' OR (external_provider_type IS NOT NULL AND external_provider_name_ciphertext IS NOT NULL))
);
CREATE INDEX boarding_counseling_referrals_student_status_idx
  ON public.boarding_counseling_referral_requests(tenant_id,student_id,status,created_at DESC);
CREATE INDEX boarding_counseling_referrals_counselor_status_idx
  ON public.boarding_counseling_referral_requests(tenant_id,assigned_counselor_user_id,status,created_at DESC);

CREATE TABLE public.boarding_counseling_referral_events (
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  referral_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('submitted','assigned','accepted','declined','started','monitoring','referred_external','closed')),
  from_status TEXT CHECK (from_status IS NULL OR from_status IN ('submitted','assigned','accepted','declined','in_progress','monitoring','referred_external','closed')),
  to_status TEXT NOT NULL CHECK (to_status IN ('submitted','assigned','accepted','declined','in_progress','monitoring','referred_external','closed')),
  client_request_id UUID NOT NULL,
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,client_request_id),
  FOREIGN KEY (tenant_id,referral_id) REFERENCES public.boarding_counseling_referral_requests(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,actor_user_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT
);
CREATE INDEX boarding_counseling_referral_events_referral_idx
  ON public.boarding_counseling_referral_events(tenant_id,referral_id,created_at DESC);

ALTER TABLE public.boarding_counseling_case_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_case_status_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_referral_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_referral_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_referral_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_referral_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_counseling_case_status_events,
  public.boarding_counseling_referral_requests, public.boarding_counseling_referral_events
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON TABLE public.boarding_counseling_case_status_events,
  public.boarding_counseling_referral_requests,public.boarding_counseling_referral_events TO service_role;
GRANT UPDATE (assigned_counselor_user_id,status,external_provider_type,external_provider_name_ciphertext,
  external_follow_up_on,updated_at) ON public.boarding_counseling_referral_requests TO service_role;
GRANT UPDATE (case_status,case_status_updated_at,case_status_updated_by)
  ON public.boarding_counseling_sessions TO service_role;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_case_statuses(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE(session_id UUID,student_id UUID,student_name TEXT,session_on DATE,topic_code TEXT,case_status TEXT,updated_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(btrim(role)),module_permissions INTO v_role,v_permissions
  FROM public.profiles WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS NULL OR v_role<>lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR coalesce(v_permissions->>'boarding.tab.counseling-cases','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.read-counseling-case-status','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-case-status','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-student-identifiers','false')<>'true'
    OR NOT EXISTS(SELECT 1 FROM public.tenants t WHERE t.id=p_tenant_id AND t.status='active') THEN
    RAISE EXCEPTION 'Counseling case status access denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT c.id,c.student_id,s.name::TEXT,c.session_on,c.topic_code,c.case_status,c.case_status_updated_at
  FROM public.boarding_counseling_sessions c
  JOIN public.students s ON s.tenant_id=c.tenant_id AND s.id=c.student_id
  WHERE c.tenant_id=p_tenant_id AND (v_role IN ('admin','super_admin') OR c.counselor_user_id=p_actor_user_id OR EXISTS(
    SELECT 1 FROM public.boarding_counseling_case_counselors cc
    WHERE cc.tenant_id=c.tenant_id AND cc.session_id=c.id AND cc.counselor_user_id=p_actor_user_id))
  ORDER BY c.case_status_updated_at DESC,c.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_boarding_counseling_case_status(
  p_tenant_id UUID,p_session_id UUID,p_actor_user_id UUID,p_expected_role TEXT,
  p_to_status TEXT,p_reason_code TEXT,p_client_request_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_session public.boarding_counseling_sessions%ROWTYPE;
  v_existing public.boarding_counseling_case_status_events%ROWTYPE; v_allowed BOOLEAN:=FALSE;
BEGIN
  IF p_tenant_id IS NULL OR p_session_id IS NULL OR p_actor_user_id IS NULL OR p_client_request_id IS NULL
    OR p_to_status IS NULL OR p_to_status NOT IN ('open','in_progress','monitoring','closed','referred')
    OR p_reason_code IS NULL OR p_reason_code NOT IN ('case_opened','follow_up_needed','progress_review','goal_met','external_referral','administrative_correction') THEN
    RAISE EXCEPTION 'Invalid counseling case status request' USING ERRCODE='22023';
  END IF;
  SELECT lower(btrim(role)),module_permissions INTO v_role,v_permissions
  FROM public.profiles WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS NULL OR v_role<>lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR coalesce(v_permissions->>'boarding.tab.counseling-cases','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.manage-counseling-case-status','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-case-status','false')<>'true'
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active') THEN
    RAISE EXCEPTION 'Counseling case status change denied' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_session FROM public.boarding_counseling_sessions
  WHERE tenant_id=p_tenant_id AND id=p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Counseling case not found' USING ERRCODE='P0002'; END IF;
  v_allowed := v_role IN ('admin','super_admin') OR v_session.counselor_user_id=p_actor_user_id OR EXISTS(
    SELECT 1 FROM public.boarding_counseling_case_counselors cc
    WHERE cc.tenant_id=p_tenant_id AND cc.session_id=p_session_id AND cc.counselor_user_id=p_actor_user_id);
  IF NOT v_allowed THEN RAISE EXCEPTION 'Counseling case is outside assigned scope' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_existing FROM public.boarding_counseling_case_status_events
  WHERE tenant_id=p_tenant_id AND client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_existing.session_id IS DISTINCT FROM p_session_id OR v_existing.actor_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.to_status IS DISTINCT FROM p_to_status OR v_existing.reason_code IS DISTINCT FROM p_reason_code THEN
      RAISE EXCEPTION 'Case status request ID was used for different data' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('success',true,'alreadyApplied',true,'caseStatus',v_existing.to_status);
  END IF;
  IF v_session.case_status=p_to_status THEN
    RAISE EXCEPTION 'Counseling case already has this status' USING ERRCODE='23505';
  END IF;
  IF NOT ((v_session.case_status='needs_review' AND p_to_status IN ('open','in_progress','closed'))
    OR (v_session.case_status='open' AND p_to_status IN ('in_progress','closed'))
    OR (v_session.case_status='in_progress' AND p_to_status IN ('monitoring','closed','referred'))
    OR (v_session.case_status='monitoring' AND p_to_status IN ('in_progress','closed','referred'))
    OR (v_session.case_status='referred' AND p_to_status IN ('monitoring','closed'))) THEN
    RAISE EXCEPTION 'Counseling case status transition is not allowed' USING ERRCODE='22023';
  END IF;
  UPDATE public.boarding_counseling_sessions SET case_status=p_to_status,
    case_status_updated_at=now(),case_status_updated_by=p_actor_user_id
  WHERE tenant_id=p_tenant_id AND id=p_session_id;
  INSERT INTO public.boarding_counseling_case_status_events(tenant_id,session_id,actor_user_id,from_status,to_status,reason_code,client_request_id)
  VALUES(p_tenant_id,p_session_id,p_actor_user_id,v_session.case_status,p_to_status,p_reason_code,p_client_request_id);
  RETURN jsonb_build_object('success',true,'alreadyApplied',false,'caseStatus',p_to_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_referral_students(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE(student_id UUID,student_name TEXT)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(btrim(p.role)),p.module_permissions INTO v_role,v_permissions FROM public.profiles p
  WHERE p.tenant_id=p_tenant_id AND p.user_id=p_actor_user_id AND p.status='active';
  IF v_role IS NULL OR v_role<>lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR coalesce(v_permissions->>'boarding.tab.counseling-referrals','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.submit-counseling-referral','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-referral-student-identifiers','false')<>'true'
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active') THEN
    RAISE EXCEPTION 'Counseling referral student access denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT s.id,s.name::TEXT FROM public.students s
  WHERE s.tenant_id=p_tenant_id AND lower(coalesce(s.status,''))<>'archived'
    AND (v_role IN ('admin','super_admin') OR public.boarding_user_can_access_student(p_tenant_id,p_actor_user_id,s.id))
  ORDER BY s.name,s.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_referral_counselors(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT,p_student_id UUID
)
RETURNS TABLE(counselor_user_id UUID,counselor_name TEXT)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(btrim(role)),module_permissions INTO v_role,v_permissions FROM public.profiles
  WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS NULL OR v_role<>lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin')
    OR coalesce(v_permissions->>'boarding.tab.counseling-referrals','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.assign-counseling-referrals','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-referral-identifiers','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-referral-student-identifiers','false')<>'true'
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR NOT EXISTS(SELECT 1 FROM public.students WHERE tenant_id=p_tenant_id AND id=p_student_id AND lower(coalesce(status,''))<>'archived') THEN
    RAISE EXCEPTION 'Counseling referral assignment access denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT cp.user_id,cp.display_name::TEXT FROM public.profiles cp
  WHERE cp.tenant_id=p_tenant_id AND cp.status='active' AND lower(btrim(cp.role))='ustadz'
    AND coalesce(cp.module_permissions->>'boarding.tab.counseling','false')='true'
    AND coalesce(cp.module_permissions->>'boarding.action.record-counseling','false')='true'
    AND coalesce(cp.module_permissions->>'boarding.field.counseling-student-identifiers','false')='true'
    AND coalesce(cp.module_permissions->>'boarding.field.counseling-notes','false')='true'
  ORDER BY cp.display_name,cp.user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_referrals(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE(referral_id UUID,student_id UUID,student_name TEXT,requester_user_id UUID,requester_name TEXT,
  assigned_counselor_user_id UUID,assigned_counselor_name TEXT,service_area TEXT,reason_code TEXT,priority TEXT,
  status TEXT,external_provider_type TEXT,external_provider_name_ciphertext TEXT,external_follow_up_on DATE,
  created_at TIMESTAMPTZ,updated_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(btrim(p.role)),p.module_permissions INTO v_role,v_permissions FROM public.profiles p
  WHERE p.tenant_id=p_tenant_id AND p.user_id=p_actor_user_id AND p.status='active';
  IF v_role IS NULL OR v_role<>lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR coalesce(v_permissions->>'boarding.tab.counseling-referrals','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.read-counseling-referrals','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-referral-identifiers','false')<>'true'
    OR NOT EXISTS(SELECT 1 FROM public.tenants t WHERE t.id=p_tenant_id AND t.status='active') THEN
    RAISE EXCEPTION 'Counseling referral access denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT r.id,r.student_id,s.name::TEXT,r.requester_user_id,rp.display_name::TEXT,
    r.assigned_counselor_user_id,cp.display_name::TEXT,r.service_area,r.reason_code,r.priority,r.status,
    r.external_provider_type,
    CASE WHEN (v_role IN ('admin','super_admin') OR r.assigned_counselor_user_id=p_actor_user_id)
      AND coalesce(v_permissions->>'boarding.field.counseling-referral-external-provider','false')='true'
      THEN r.external_provider_name_ciphertext ELSE NULL END,
    r.external_follow_up_on,r.created_at,r.updated_at
  FROM public.boarding_counseling_referral_requests r
  JOIN public.students s ON s.tenant_id=r.tenant_id AND s.id=r.student_id
  JOIN public.profiles rp ON rp.tenant_id=r.tenant_id AND rp.user_id=r.requester_user_id
  LEFT JOIN public.profiles cp ON cp.tenant_id=r.tenant_id AND cp.user_id=r.assigned_counselor_user_id
  WHERE r.tenant_id=p_tenant_id AND (v_role IN ('admin','super_admin')
    OR r.requester_user_id=p_actor_user_id OR r.assigned_counselor_user_id=p_actor_user_id)
  ORDER BY r.created_at DESC,r.id DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_boarding_counseling_referral(
  p_tenant_id UUID,p_student_id UUID,p_service_area TEXT,p_reason_code TEXT,p_priority TEXT,
  p_payload_fingerprint TEXT,p_actor_user_id UUID,p_expected_role TEXT,p_client_request_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_existing public.boarding_counseling_referral_requests%ROWTYPE; v_id UUID;
BEGIN
  IF p_tenant_id IS NULL OR p_student_id IS NULL OR p_actor_user_id IS NULL OR p_client_request_id IS NULL
    OR p_service_area IS NULL OR p_service_area NOT IN ('personal','social','learning','career','health')
    OR p_reason_code IS NULL OR p_reason_code NOT IN ('academic_progress','attendance','peer_relationship','adaptation','family_transition','health_support','career_planning','other')
    OR p_priority IS NULL OR p_priority NOT IN ('routine','soon')
    OR p_payload_fingerprint IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid counseling referral' USING ERRCODE='22023';
  END IF;
  SELECT lower(btrim(role)),module_permissions INTO v_role,v_permissions FROM public.profiles
  WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS NULL OR v_role<>lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR coalesce(v_permissions->>'boarding.tab.counseling-referrals','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.submit-counseling-referral','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-referral-student-identifiers','false')<>'true'
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active') THEN
    RAISE EXCEPTION 'Counseling referral submission denied' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.students WHERE tenant_id=p_tenant_id AND id=p_student_id AND lower(coalesce(status,''))<>'archived')
    OR (v_role='ustadz' AND NOT public.boarding_user_can_access_student(p_tenant_id,p_actor_user_id,p_student_id)) THEN
    RAISE EXCEPTION 'Student is outside counseling referral scope' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('counseling-referral:'||p_tenant_id::TEXT||':'||p_client_request_id::TEXT,0));
  SELECT * INTO v_existing FROM public.boarding_counseling_referral_requests
  WHERE tenant_id=p_tenant_id AND client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_existing.requester_user_id IS DISTINCT FROM p_actor_user_id OR v_existing.student_id IS DISTINCT FROM p_student_id
      OR v_existing.service_area IS DISTINCT FROM p_service_area OR v_existing.reason_code IS DISTINCT FROM p_reason_code
      OR v_existing.priority IS DISTINCT FROM p_priority OR v_existing.payload_fingerprint IS DISTINCT FROM p_payload_fingerprint THEN
      RAISE EXCEPTION 'Referral request ID was used for different data' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('success',true,'alreadyApplied',true,'referralId',v_existing.id);
  END IF;
  INSERT INTO public.boarding_counseling_referral_requests(tenant_id,student_id,requester_user_id,service_area,reason_code,priority,
    client_request_id,payload_fingerprint)
  VALUES(p_tenant_id,p_student_id,p_actor_user_id,p_service_area,p_reason_code,p_priority,p_client_request_id,p_payload_fingerprint)
  RETURNING id INTO v_id;
  INSERT INTO public.boarding_counseling_referral_events(tenant_id,referral_id,actor_user_id,event_type,from_status,to_status,
    client_request_id,payload_fingerprint)
  VALUES(p_tenant_id,v_id,p_actor_user_id,'submitted',NULL,'submitted',p_client_request_id,p_payload_fingerprint);
  RETURN jsonb_build_object('success',true,'alreadyApplied',false,'referralId',v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.transition_boarding_counseling_referral(
  p_tenant_id UUID,p_referral_id UUID,p_actor_user_id UUID,p_expected_role TEXT,p_action TEXT,
  p_assigned_counselor_user_id UUID,p_external_provider_type TEXT,p_external_provider_name_ciphertext TEXT,
  p_external_follow_up_on DATE,p_payload_fingerprint TEXT,p_client_request_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_referral public.boarding_counseling_referral_requests%ROWTYPE;
  v_existing public.boarding_counseling_referral_events%ROWTYPE; v_next_status TEXT; v_event_type TEXT;
BEGIN
  IF p_tenant_id IS NULL OR p_referral_id IS NULL OR p_actor_user_id IS NULL OR p_client_request_id IS NULL
    OR p_action IS NULL OR p_action NOT IN ('assign','accept','decline','start','monitor','refer_external','close')
    OR p_payload_fingerprint IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid counseling referral transition' USING ERRCODE='22023';
  END IF;
  SELECT lower(btrim(role)),module_permissions INTO v_role,v_permissions FROM public.profiles
  WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS NULL OR v_role<>lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR coalesce(v_permissions->>'boarding.tab.counseling-referrals','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.manage-counseling-referrals','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-referral-identifiers','false')<>'true'
    OR (p_action='assign' AND coalesce(v_permissions->>'boarding.action.assign-counseling-referrals','false')<>'true')
    OR (p_action='refer_external' AND coalesce(v_permissions->>'boarding.field.counseling-referral-external-provider','false')<>'true')
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active') THEN
    RAISE EXCEPTION 'Counseling referral transition denied' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_referral FROM public.boarding_counseling_referral_requests
  WHERE tenant_id=p_tenant_id AND id=p_referral_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Counseling referral not found' USING ERRCODE='P0002'; END IF;
  SELECT * INTO v_existing FROM public.boarding_counseling_referral_events
  WHERE tenant_id=p_tenant_id AND client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_existing.referral_id IS DISTINCT FROM p_referral_id OR v_existing.actor_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.event_type IS DISTINCT FROM (CASE p_action
        WHEN 'assign' THEN 'assigned' WHEN 'start' THEN 'started' WHEN 'refer_external' THEN 'referred_external'
        WHEN 'decline' THEN 'declined' ELSE p_action END)
      OR v_existing.payload_fingerprint IS DISTINCT FROM p_payload_fingerprint THEN
      RAISE EXCEPTION 'Referral transition request ID was used for different data' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('success',true,'alreadyApplied',true,'status',v_existing.to_status);
  END IF;
  IF p_action='assign' THEN
    IF v_role NOT IN ('admin','super_admin') OR v_referral.status NOT IN ('submitted','assigned') OR p_assigned_counselor_user_id IS NULL
      OR NOT EXISTS(SELECT 1 FROM public.profiles cp WHERE cp.tenant_id=p_tenant_id AND cp.user_id=p_assigned_counselor_user_id
        AND cp.status='active' AND lower(btrim(cp.role))='ustadz'
        AND coalesce(cp.module_permissions->>'boarding.tab.counseling','false')='true'
        AND coalesce(cp.module_permissions->>'boarding.action.record-counseling','false')='true'
        AND coalesce(cp.module_permissions->>'boarding.field.counseling-student-identifiers','false')='true'
        AND coalesce(cp.module_permissions->>'boarding.field.counseling-notes','false')='true') THEN
      RAISE EXCEPTION 'An eligible counselor must be selected by a tenant administrator' USING ERRCODE='42501';
    END IF;
    v_next_status:='assigned'; v_event_type:='assigned';
  ELSIF p_action='accept' THEN
    IF v_referral.assigned_counselor_user_id IS DISTINCT FROM p_actor_user_id OR v_referral.status<>'assigned' THEN
      RAISE EXCEPTION 'Only the assigned counselor can accept this referral' USING ERRCODE='42501';
    END IF;
    v_next_status:='accepted'; v_event_type:='accepted';
  ELSIF p_action='decline' THEN
    IF (v_role='ustadz' AND v_referral.assigned_counselor_user_id IS DISTINCT FROM p_actor_user_id)
      OR v_referral.status NOT IN ('submitted','assigned') THEN
      RAISE EXCEPTION 'Referral cannot be declined by this actor' USING ERRCODE='42501';
    END IF;
    v_next_status:='declined'; v_event_type:='declined';
  ELSIF p_action='start' THEN
    IF v_referral.assigned_counselor_user_id IS DISTINCT FROM p_actor_user_id OR v_referral.status<>'accepted' THEN
      RAISE EXCEPTION 'Only the assigned counselor can start an accepted referral' USING ERRCODE='42501';
    END IF;
    v_next_status:='in_progress'; v_event_type:='started';
  ELSIF p_action='monitor' THEN
    IF v_referral.assigned_counselor_user_id IS DISTINCT FROM p_actor_user_id OR v_referral.status NOT IN ('in_progress','monitoring','referred_external') THEN
      RAISE EXCEPTION 'Only the assigned counselor can update referral monitoring' USING ERRCODE='42501';
    END IF;
    v_next_status:='monitoring'; v_event_type:='monitoring';
  ELSIF p_action='refer_external' THEN
    IF v_referral.assigned_counselor_user_id IS DISTINCT FROM p_actor_user_id OR v_referral.status NOT IN ('accepted','in_progress','monitoring')
      OR p_external_provider_type IS NULL OR p_external_provider_type NOT IN ('psychologist','psychiatrist','doctor','child_protection','education','other')
      OR p_external_provider_name_ciphertext IS NULL
      OR p_external_provider_name_ciphertext !~ '^v1:[0-9a-f]+$'
      OR length(p_external_provider_name_ciphertext) NOT BETWEEN 61 AND 6059
      OR (p_external_follow_up_on IS NOT NULL AND p_external_follow_up_on<CURRENT_DATE) THEN
      RAISE EXCEPTION 'External referral details are incomplete or outside the assigned case scope' USING ERRCODE='42501';
    END IF;
    v_next_status:='referred_external'; v_event_type:='referred_external';
  ELSE
    IF (v_role='ustadz' AND v_referral.assigned_counselor_user_id IS DISTINCT FROM p_actor_user_id)
      OR v_referral.status NOT IN ('accepted','in_progress','monitoring','referred_external') THEN
      RAISE EXCEPTION 'Referral cannot be closed by this actor' USING ERRCODE='42501';
    END IF;
    v_next_status:='closed'; v_event_type:='closed';
  END IF;
  IF p_action<>'assign' AND p_assigned_counselor_user_id IS NOT NULL THEN
    RAISE EXCEPTION 'Counselor assignment is only accepted for an assignment transition' USING ERRCODE='22023';
  END IF;
  IF p_action<>'refer_external' AND (p_external_provider_type IS NOT NULL OR p_external_provider_name_ciphertext IS NOT NULL OR p_external_follow_up_on IS NOT NULL) THEN
    RAISE EXCEPTION 'External referral details are only accepted for an external referral transition' USING ERRCODE='22023';
  END IF;
  UPDATE public.boarding_counseling_referral_requests SET
    assigned_counselor_user_id=CASE WHEN p_action='assign' THEN p_assigned_counselor_user_id ELSE assigned_counselor_user_id END,
    status=v_next_status,
    external_provider_type=CASE WHEN p_action='refer_external' THEN p_external_provider_type ELSE external_provider_type END,
    external_provider_name_ciphertext=CASE WHEN p_action='refer_external' THEN p_external_provider_name_ciphertext ELSE external_provider_name_ciphertext END,
    external_follow_up_on=CASE WHEN p_action='refer_external' THEN p_external_follow_up_on ELSE external_follow_up_on END,
    updated_at=now()
  WHERE tenant_id=p_tenant_id AND id=p_referral_id;
  INSERT INTO public.boarding_counseling_referral_events(tenant_id,referral_id,actor_user_id,event_type,from_status,to_status,
    client_request_id,payload_fingerprint)
  VALUES(p_tenant_id,p_referral_id,p_actor_user_id,v_event_type,v_referral.status,v_next_status,p_client_request_id,p_payload_fingerprint);
  RETURN jsonb_build_object('success',true,'alreadyApplied',false,'status',v_next_status);
END;
$$;

REVOKE ALL ON FUNCTION public.list_boarding_counseling_case_statuses(UUID,UUID,TEXT),
  public.set_boarding_counseling_case_status(UUID,UUID,UUID,TEXT,TEXT,TEXT,UUID),
  public.list_boarding_counseling_referral_students(UUID,UUID,TEXT),
  public.list_boarding_counseling_referral_counselors(UUID,UUID,TEXT,UUID),
  public.list_boarding_counseling_referrals(UUID,UUID,TEXT),
  public.create_boarding_counseling_referral(UUID,UUID,TEXT,TEXT,TEXT,TEXT,UUID,TEXT,UUID),
  public.transition_boarding_counseling_referral(UUID,UUID,UUID,TEXT,TEXT,UUID,TEXT,TEXT,DATE,TEXT,UUID)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_case_statuses(UUID,UUID,TEXT),
  public.set_boarding_counseling_case_status(UUID,UUID,UUID,TEXT,TEXT,TEXT,UUID),
  public.list_boarding_counseling_referral_students(UUID,UUID,TEXT),
  public.list_boarding_counseling_referral_counselors(UUID,UUID,TEXT,UUID),
  public.list_boarding_counseling_referrals(UUID,UUID,TEXT),
  public.create_boarding_counseling_referral(UUID,UUID,TEXT,TEXT,TEXT,TEXT,UUID,TEXT,UUID),
  public.transition_boarding_counseling_referral(UUID,UUID,UUID,TEXT,TEXT,UUID,TEXT,TEXT,DATE,TEXT,UUID)
  TO service_role;

COMMENT ON TABLE public.boarding_counseling_referral_requests IS
  'Tenant-scoped structured referral intake. It stores no free-text case narrative; external provider names are encrypted by the trusted server.';
COMMENT ON TABLE public.boarding_counseling_referral_events IS
  'Append-only metadata for counseling referral state changes; no case narrative or provider plaintext is stored.';
COMMENT ON TABLE public.boarding_counseling_case_status_events IS
  'Append-only lifecycle events for counseling cases; only structured status and reason codes are recorded.';

COMMIT;
