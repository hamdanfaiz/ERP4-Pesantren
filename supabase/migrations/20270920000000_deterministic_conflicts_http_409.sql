-- PostgreSQL's serialization SQLSTATE 40001 can be retried by PostgREST even
-- when the conflict is deterministic. Preserve the existing functions and
-- replace only their stale-version SQLSTATE with PostgREST's HTTP 409 code.
-- The guard accepts either the original definitions or an already-corrected
-- staging definition, and refuses unexpected function drift.
DO $migration$
DECLARE
  v_signature regprocedure;
  v_definition text;
  v_old_count integer;
  v_conflict_count integer;
BEGIN
  v_signature := pg_catalog.to_regprocedure(
    'public.respond_boarding_counseling_consent_request(uuid,uuid,uuid,text,text,text,uuid)'
  );
  IF v_signature IS NULL THEN
    RAISE EXCEPTION 'Expected counseling consent RPC was not found' USING ERRCODE = 'P0001';
  END IF;
  SELECT pg_catalog.pg_get_functiondef(v_signature) INTO v_definition;
  SELECT count(*) INTO v_old_count
  FROM pg_catalog.regexp_matches(v_definition, 'ERRCODE[[:space:]]*=[[:space:]]*''40001''', 'g');
  SELECT count(*) INTO v_conflict_count
  FROM pg_catalog.regexp_matches(v_definition, 'ERRCODE[[:space:]]*=[[:space:]]*''PT409''', 'g');
  IF v_old_count = 1 AND v_conflict_count = 0 THEN
    v_definition := pg_catalog.regexp_replace(
      v_definition, 'ERRCODE[[:space:]]*=[[:space:]]*''40001''', 'ERRCODE = ''PT409''', 'g'
    );
    EXECUTE v_definition;
  ELSIF v_old_count <> 0 OR v_conflict_count <> 1 THEN
    RAISE EXCEPTION 'Unexpected counseling consent RPC conflict guards: 40001 %, PT409 %',
      v_old_count, v_conflict_count USING ERRCODE = 'P0001';
  END IF;

  v_signature := pg_catalog.to_regprocedure(
    'public.save_tenant_library_fine_policy(uuid,uuid,text,boolean,uuid,numeric,integer,numeric,bigint)'
  );
  IF v_signature IS NULL THEN
    RAISE EXCEPTION 'Expected library fine policy RPC was not found' USING ERRCODE = 'P0001';
  END IF;
  SELECT pg_catalog.pg_get_functiondef(v_signature) INTO v_definition;
  SELECT count(*) INTO v_old_count
  FROM pg_catalog.regexp_matches(v_definition, 'ERRCODE[[:space:]]*=[[:space:]]*''40001''', 'g');
  SELECT count(*) INTO v_conflict_count
  FROM pg_catalog.regexp_matches(v_definition, 'ERRCODE[[:space:]]*=[[:space:]]*''PT409''', 'g');
  IF v_old_count = 2 AND v_conflict_count = 0 THEN
    v_definition := pg_catalog.regexp_replace(
      v_definition, 'ERRCODE[[:space:]]*=[[:space:]]*''40001''', 'ERRCODE = ''PT409''', 'g'
    );
    EXECUTE v_definition;
  ELSIF v_old_count <> 0 OR v_conflict_count <> 2 THEN
    RAISE EXCEPTION 'Unexpected library fine policy RPC conflict guards: 40001 %, PT409 %',
      v_old_count, v_conflict_count USING ERRCODE = 'P0001';
  END IF;
END;
$migration$;
