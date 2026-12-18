-- Synthetic selection decisions, rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO tenants(id,slug,name,status) VALUES
 ('e8500000-0000-4000-8000-000000000001','decision-test','Decision Test','active'),
 ('e8500000-0000-4000-8000-000000000002','decision-other','Other Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e8500000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','decision-a@test.invalid','',now(),'{}','{}',now(),now()),
 ('e8500000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','decision-b@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('e8500000-0000-4000-8000-000000000001','e8500000-0000-4000-8000-000000000011','decision-a@test.invalid','Admin A','admin','active'),
 ('e8500000-0000-4000-8000-000000000001','e8500000-0000-4000-8000-000000000012','decision-b@test.invalid','Admin B','admin','active');
CREATE FUNCTION pg_temp.expect_decision_error(expected text, statement text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected error %',expected;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.expect_decision_error(text,text) TO service_role;
SET LOCAL ROLE service_role;
DO $$ DECLARE t uuid:='e8500000-0000-4000-8000-000000000001'; a uuid:='e8500000-0000-4000-8000-000000000011';
  b uuid:='e8500000-0000-4000-8000-000000000012'; g uuid; g2 uuid; k uuid; c uuid; c2 uuid; d uuid; d2 uuid; legacy uuid;
  w jsonb:='{"examScores":{"math":80,"science":80,"english":80,"tpa":80,"quran":80},"interviewScores":{"academicPotential":4,"personality":4,"communication":4}}';
  p jsonb; result jsonb;
BEGIN
  INSERT INTO tenant_reference_items(tenant_id,domain,code,name,description,nis_grade_code,created_by_user_id,updated_by_user_id)
    VALUES(t,'academic_grade_level','DEC','Jenjang Uji','Jenjang uji keputusan','86',a,a) RETURNING id INTO g;
  result:=public.ppdb_selection_track_mutate(t,a,'admin',jsonb_build_object('action','save','gradeId',g,'name','Jalur Uji','quota',1,'active',true));
  k:=(result->>'id')::uuid;
  INSERT INTO candidates(tenant_id,registration_id,name,grade,grade_level_reference_id,selection_track_id,stage,workflow_data)
    VALUES(t,'DEC-A','Calon A','Jenjang Uji',g,k,'Interview',w) RETURNING id INTO c;
  INSERT INTO candidates(tenant_id,registration_id,name,grade,grade_level_reference_id,selection_track_id,stage,workflow_data)
    VALUES(t,'DEC-B','Calon B','Jenjang Uji',g,k,'Interview',w) RETURNING id INTO c2;
  p:=jsonb_build_object('action','request','requestId',gen_random_uuid(),'candidateId',c,'trackId',k,'trackRevision',1,
    'outcome','accepted','reason','Hasil rapat','policy',jsonb_build_object('quota',1,'weights',jsonb_build_object('exam',60,'interview',40,'religious',0)),
    'evidence',public.ppdb_selection_evidence(w),'score',80,'rank',1,
    'cohortHash',public.ppdb_selection_cohort_token(t,a,'admin',k));
  PERFORM pg_temp.expect_decision_error('23514',format('UPDATE public.candidates SET stage=%L WHERE id=%L','Accepted',c));
  d:=(public.ppdb_selection_decision_checked(t,a,'admin',p)->>'id')::uuid;
  IF (public.ppdb_selection_decision_checked(t,a,'admin',p)->>'id')::uuid<>d THEN RAISE EXCEPTION 'Retry failed'; END IF;
  PERFORM pg_temp.expect_decision_error('55000',format('SELECT public.ppdb_selection_decision_mutate(%L,%L,%L,%L::jsonb)',t,a,'admin',
    jsonb_build_object('action','approve','id',d,'reason','Setuju')));
  UPDATE candidates SET workflow_data=jsonb_set(w,'{examScores,math}','81') WHERE id=c2;
  PERFORM pg_temp.expect_decision_error('23514',format('SELECT public.ppdb_selection_decision_checked(%L,%L,%L,%L::jsonb)',t,b,'admin',
    jsonb_build_object('action','approve','id',d,'reason','Kelompok berubah')));
  UPDATE candidates SET workflow_data=w WHERE id=c2;
  PERFORM public.ppdb_selection_decision_checked(t,b,'admin',jsonb_build_object('action','approve','id',d,'reason','Diperiksa'));
  IF NOT EXISTS(SELECT 1 FROM candidates WHERE id=c AND stage='Accepted') THEN RAISE EXCEPTION 'Acceptance missing'; END IF;
  p:=p||jsonb_build_object('requestId',gen_random_uuid(),'candidateId',c2,'rank',2);
  d2:=(public.ppdb_selection_decision_mutate(t,a,'admin',p)->>'id')::uuid;
  PERFORM pg_temp.expect_decision_error('23514',format('SELECT public.ppdb_selection_decision_mutate(%L,%L,%L,%L::jsonb)',t,b,'admin',
    jsonb_build_object('action','approve','id',d2,'reason','Diperiksa')));
  PERFORM public.ppdb_selection_decision_mutate(t,b,'admin',jsonb_build_object('action','decline','id',d2,'reason','Kuota penuh'));
  p:=p||jsonb_build_object('requestId',gen_random_uuid(),'outcome','reserve','reserveOrder',1);
  d2:=(public.ppdb_selection_decision_mutate(t,a,'admin',p)->>'id')::uuid;
  PERFORM public.ppdb_selection_decision_mutate(t,b,'admin',jsonb_build_object('action','approve','id',d2,'reason','Cadangan'));
  IF NOT EXISTS(SELECT 1 FROM ppdb_selection_decisions WHERE id=d2 AND state='approved' AND outcome='reserve') THEN RAISE EXCEPTION 'Reserve missing'; END IF;
  PERFORM pg_temp.expect_decision_error('23514',format('UPDATE public.candidates SET selection_track_id=NULL WHERE id=%L',c2));
  p:=p||jsonb_build_object('requestId',gen_random_uuid(),'outcome','accepted','reserveOrder',null);
  d2:=(public.ppdb_selection_decision_mutate(t,a,'admin',p)->>'id')::uuid;
  UPDATE candidates SET workflow_data=jsonb_set(w,'{examScores,math}','81') WHERE id=c2;
  PERFORM pg_temp.expect_decision_error('23514',format('SELECT public.ppdb_selection_decision_mutate(%L,%L,%L,%L::jsonb)',t,b,'admin',
    jsonb_build_object('action','approve','id',d2,'reason','Nilai berubah')));
  UPDATE candidates SET workflow_data=w WHERE id=c2;
  PERFORM public.ppdb_selection_track_mutate(t,a,'admin',jsonb_build_object('action','save','id',k,'revision',1,
    'gradeId',g,'name','Jalur Uji','quota',2,'active',true));
  PERFORM pg_temp.expect_decision_error('23514',format('SELECT public.ppdb_selection_decision_mutate(%L,%L,%L,%L::jsonb)',t,b,'admin',
    jsonb_build_object('action','approve','id',d2,'reason','Jalur berubah')));
  PERFORM public.ppdb_selection_decision_mutate(t,b,'admin',jsonb_build_object('action','decline','id',d2,'reason','Perbarui jalur'));
  p:=p||jsonb_build_object('requestId',gen_random_uuid(),'trackRevision',2,'policy',
    jsonb_build_object('quota',2,'weights',jsonb_build_object('exam',60,'interview',40,'religious',0)));
  d2:=(public.ppdb_selection_decision_mutate(t,a,'admin',p)->>'id')::uuid;
  PERFORM public.ppdb_selection_decision_mutate(t,b,'admin',jsonb_build_object('action','approve','id',d2,'reason','Promosi cadangan'));
  IF NOT EXISTS(SELECT 1 FROM candidates WHERE id=c2 AND stage='Accepted') OR
    NOT EXISTS(SELECT 1 FROM ppdb_selection_decisions WHERE candidate_id=c2 AND state='superseded' AND outcome='reserve') THEN
    RAISE EXCEPTION 'Reserve promotion missing'; END IF;
  PERFORM pg_temp.expect_decision_error('23514',format('SELECT public.ppdb_selection_track_mutate(%L,%L,%L,%L::jsonb)',t,a,'admin',
    jsonb_build_object('action','save','id',k,'revision',2,'gradeId',g,'name','Jalur Uji','quota',1,'active',true)));
  PERFORM pg_temp.expect_decision_error('42501',format('SELECT public.ppdb_selection_decision_list(%L,%L,%L)',
    'e8500000-0000-4000-8000-000000000002',a,'admin'));
  IF jsonb_array_length(public.ppdb_selection_decision_list(t,a,'admin'))<>5 THEN RAISE EXCEPTION 'History missing'; END IF;
  INSERT INTO tenant_reference_items(tenant_id,domain,code,name,description,nis_grade_code,created_by_user_id,updated_by_user_id)
    VALUES(t,'academic_grade_level','DEC2','Jenjang Kedua','Jenjang uji lama','85',a,a) RETURNING id INTO g2;
  INSERT INTO candidates(tenant_id,registration_id,name,grade,grade_level_reference_id,stage)
    VALUES(t,'DEC-LEGACY','Calon Lama','Jenjang Uji',g,'Rejected') RETURNING id INTO legacy;
  UPDATE candidates SET grade='Jenjang Kedua',grade_level_reference_id=g2 WHERE id=legacy;
  IF NOT EXISTS(SELECT 1 FROM candidates WHERE id=legacy AND grade_level_reference_id=g2) THEN RAISE EXCEPTION 'Legacy grade blocked'; END IF;
END $$;
RESET ROLE;
SELECT ok(NOT has_table_privilege('authenticated','public.ppdb_selection_decisions','SELECT') AND
  NOT has_function_privilege('authenticated','public.ppdb_selection_decision_mutate(uuid,uuid,text,jsonb)','EXECUTE'),
  'Keputusan PPDB dilindungi dan ditinjau terpisah');
SELECT * FROM finish(true);
ROLLBACK;
