BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('e5400000-0000-4000-8000-000000000001','track-test-a','Track A','active'),
 ('e5400000-0000-4000-8000-000000000002','track-test-b','Track B','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e5400000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','track-a@test.invalid','',now(),'{}','{}',now(),now()),
 ('e5400000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','track-b@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('e5400000-0000-4000-8000-000000000001','e5400000-0000-4000-8000-000000000011','track-a@test.invalid','Track A','admin','active'),
 ('e5400000-0000-4000-8000-000000000002','e5400000-0000-4000-8000-000000000012','track-b@test.invalid','Track B','admin','active');
CREATE FUNCTION pg_temp.expect_track_error(expected text, statement text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected error %',expected;
END $$;
DO $$ DECLARE t uuid:='e5400000-0000-4000-8000-000000000001'; a uuid:='e5400000-0000-4000-8000-000000000011';
  b uuid:='e5400000-0000-4000-8000-000000000012'; g uuid; k uuid; c uuid; result jsonb;
BEGIN
  INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,nis_grade_code,created_by_user_id,updated_by_user_id)
    VALUES(t,'academic_grade_level','TRK','Jenjang Jalur Uji','Jenjang untuk pengujian jalur PPDB.','87',a,a) RETURNING id INTO g;
  INSERT INTO public.candidates(tenant_id,registration_id,name,grade,grade_level_reference_id)
    VALUES(t,'TRACK-TEST','Calon Uji','Jenjang Jalur Uji',g) RETURNING id INTO c;
  result:=public.ppdb_selection_track_mutate(t,a,'admin',jsonb_build_object('action','save','gradeId',g,'name','Prestasi','quota',2,'active',true));
  k:=(result->>'id')::uuid;
  PERFORM public.ppdb_selection_track_mutate(t,a,'admin',jsonb_build_object('action','assign','candidateId',c,'trackId',k,'expectedTrackId',null));
  IF NOT EXISTS(SELECT 1 FROM public.candidates WHERE id=c AND tenant_id=t AND selection_track_id=k) THEN RAISE EXCEPTION 'Assignment missing'; END IF;
  PERFORM pg_temp.expect_track_error('23505',format('SELECT public.ppdb_selection_track_mutate(%L,%L,%L,%L::jsonb)',t,a,'admin',
    jsonb_build_object('action','assign','candidateId',c,'trackId',null,'expectedTrackId',null)));
  PERFORM pg_temp.expect_track_error('42501',format('SELECT public.ppdb_selection_track_mutate(%L,%L,%L,%L::jsonb)',t,b,'admin','{}'));
  PERFORM public.ppdb_selection_track_mutate(t,a,'admin',jsonb_build_object('action','save','id',k,'revision',1,'gradeId',g,'name','Prestasi','quota',3,'active',false));
  PERFORM pg_temp.expect_track_error('23505',format('SELECT public.ppdb_selection_track_mutate(%L,%L,%L,%L::jsonb)',t,a,'admin',
    jsonb_build_object('action','save','id',k,'revision',1,'gradeId',g,'name','Prestasi','quota',4,'active',true)));
  PERFORM pg_temp.expect_track_error('23514',format('SELECT public.ppdb_selection_track_mutate(%L,%L,%L,%L::jsonb)',t,a,'admin',
    jsonb_build_object('action','assign','candidateId',c,'trackId',k,'expectedTrackId',k)));
  IF has_table_privilege('authenticated','public.ppdb_selection_tracks','SELECT') OR
    has_function_privilege('authenticated','public.ppdb_selection_track_mutate(uuid,uuid,text,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Direct access'; END IF;
END $$;
SELECT ok(true,'Jalur PPDB terikat tenant, jenjang dan revisi');
SELECT * FROM finish(true);
ROLLBACK;
