BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('e4900000-0000-4000-8000-000000000001','attendance-test-a','Uji Kehadiran A','active'),
 ('e4900000-0000-4000-8000-000000000002','attendance-test-b','Uji Kehadiran B','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e4900000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','attendance-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('e4900000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','attendance-teacher@test.invalid','',now(),'{}','{}',now(),now()),
 ('e4900000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','attendance-other@test.invalid','',now(),'{}','{}',now(),now()),
 ('e4900000-0000-4000-8000-000000000014','00000000-0000-0000-0000-000000000000','authenticated','authenticated','attendance-other-tenant@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e4900000-0000-4000-8000-000000000011','e4900000-0000-4000-8000-000000000001','attendance-admin@test.invalid','Admin Uji','admin','active','{"academic":true}'),
 ('e4900000-0000-4000-8000-000000000012','e4900000-0000-4000-8000-000000000001','attendance-teacher@test.invalid','Wali Uji','ustadz','active','{"academic":true}'),
 ('e4900000-0000-4000-8000-000000000013','e4900000-0000-4000-8000-000000000001','attendance-other@test.invalid','Ustadz Lain','ustadz','active','{"academic":true}'),
 ('e4900000-0000-4000-8000-000000000014','e4900000-0000-4000-8000-000000000002','attendance-other-tenant@test.invalid','Admin Lain','admin','active','{"academic":true}');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id)
VALUES ('e4900000-0000-4000-8000-000000000001','academic_grade_level','ATT_VII','VII','Jenjang kelas tujuh untuk skenario pengujian.','active','07',
  'e4900000-0000-4000-8000-000000000011','e4900000-0000-4000-8000-000000000011');
INSERT INTO public.master_data_records(tenant_id,category,id,name,status,grade) VALUES
 ('e4900000-0000-4000-8000-000000000001','Kelas','ATT-A','Kelas A','Active','VII'),
 ('e4900000-0000-4000-8000-000000000001','Kelas','ATT-B','Kelas B','Active','VII');
INSERT INTO public.students(id,tenant_id,source_system,source_record_id,name,class_id,status) VALUES
 ('e4900000-0000-4000-8000-000000000031','e4900000-0000-4000-8000-000000000001','legacy_import','attendance-31','Santri A','ATT-A','active'),
 ('e4900000-0000-4000-8000-000000000032','e4900000-0000-4000-8000-000000000001','legacy_import','attendance-32','Santri B','ATT-A','active'),
 ('e4900000-0000-4000-8000-000000000033','e4900000-0000-4000-8000-000000000001','legacy_import','attendance-33','Santri Kelas Lain','ATT-B','active');
INSERT INTO public.academic_terms(id,tenant_id,name,starts_on,ends_on,status,created_by,updated_by) VALUES
 ('e4900000-0000-4000-8000-000000000021','e4900000-0000-4000-8000-000000000001','Semester Uji','2026-01-01','2026-12-31','open','e4900000-0000-4000-8000-000000000011','e4900000-0000-4000-8000-000000000011');
INSERT INTO public.academic_homeroom_assignments(tenant_id,term_id,class_id,teacher_user_id,assigned_by) VALUES
 ('e4900000-0000-4000-8000-000000000001','e4900000-0000-4000-8000-000000000021','ATT-A','e4900000-0000-4000-8000-000000000012','e4900000-0000-4000-8000-000000000011');
CREATE FUNCTION pg_temp.expect_state(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN others THEN
    IF SQLSTATE=expected THEN RETURN; END IF;
    RAISE;
  END;
  RAISE EXCEPTION 'Expected SQLSTATE %',expected;
END $$;
DO $$
DECLARE t uuid:='e4900000-0000-4000-8000-000000000001';
 a uuid:='e4900000-0000-4000-8000-000000000011'; u uuid:='e4900000-0000-4000-8000-000000000012';
 d date:='2026-09-01'; req uuid:='e4900000-0000-4000-8000-000000000041';
 changes jsonb:='[{"id":"e4900000-0000-4000-8000-000000000031","status":"Hadir"},{"id":"e4900000-0000-4000-8000-000000000032","status":"Sakit"}]';
 result jsonb;
BEGIN
  IF jsonb_array_length(public.list_academic_attendance_classes(t,u,'ustadz',d))<>1 THEN RAISE EXCEPTION 'class scope'; END IF;
  PERFORM pg_temp.expect_state(format('SELECT public.get_academic_class_attendance(%L,%L,%L,%L,%L)',t,'e4900000-0000-4000-8000-000000000013','ustadz','ATT-A',d),'42501');
  PERFORM pg_temp.expect_state(format('SELECT public.get_academic_class_attendance(%L,%L,%L,%L,%L)','e4900000-0000-4000-8000-000000000002',a,'admin','ATT-A',d),'42501');
  IF jsonb_array_length(public.get_academic_class_attendance(t,u,'ustadz','ATT-A',d)->'students')<>2 THEN RAISE EXCEPTION 'roster'; END IF;
  result:=public.save_academic_class_attendance(t,u,'ustadz','ATT-A',d,0,req,changes,'mark',null);
  IF result->>'revision'<>'1' THEN RAISE EXCEPTION 'revision'; END IF;
  result:=public.save_academic_class_attendance(t,u,'ustadz','ATT-A',d,0,req,changes,'mark',null);
  IF result->>'alreadyApplied'<>'true' THEN RAISE EXCEPTION 'idempotency'; END IF;
  PERFORM pg_temp.expect_state(format('SELECT public.save_academic_class_attendance(%L,%L,%L,%L,%L,0,%L,%L::jsonb,%L,null)',t,u,'ustadz','ATT-A',d,req,
    '[{"id":"e4900000-0000-4000-8000-000000000031","status":"Alfa"}]','mark'),'23505');
  PERFORM pg_temp.expect_state(format('SELECT public.save_academic_class_attendance(%L,%L,%L,%L,%L,0,gen_random_uuid(),%L::jsonb,%L,null)',t,u,'ustadz','ATT-A',d,
    '[{"id":"e4900000-0000-4000-8000-000000000033","status":"Hadir"}]','mark'),'40001');
  PERFORM pg_temp.expect_state(format('SELECT public.save_academic_class_attendance(%L,%L,%L,%L,%L,1,gen_random_uuid(),%L::jsonb,%L,null)',t,u,'ustadz','ATT-A',d,
    '[{"id":"e4900000-0000-4000-8000-000000000033","status":"Hadir"}]','mark'),'42501');
  PERFORM pg_temp.expect_state(format('SELECT public.save_academic_class_attendance(%L,%L,%L,%L,%L,0,gen_random_uuid(),%L::jsonb,%L,null)',t,a,'admin','ATT-A','2026-09-02','[]','lock'),'55000');
  PERFORM pg_temp.expect_state(format('SELECT public.save_academic_class_attendance(%L,%L,%L,%L,%L,0,%L,%L::jsonb,%L,null)',t,u,'ustadz','ATT-A',d,req,'[]','mark'),'42501');
  PERFORM pg_temp.expect_state(format('SELECT public.save_academic_class_attendance(%L,%L,%L,%L,%L,0,gen_random_uuid(),%L::jsonb,%L,null)',t,u,'ustadz','ATT-A',d,changes,'mark'),'40001');
  PERFORM pg_temp.expect_state(format('SELECT public.save_academic_class_attendance(%L,%L,%L,%L,%L,1,gen_random_uuid(),%L::jsonb,%L,null)',t,u,'ustadz','ATT-A',d,'[{"id":"e4900000-0000-4000-8000-000000000031","status":"Alfa"}]','mark'),'22023');
  PERFORM pg_temp.expect_state(format('SELECT public.save_academic_class_attendance(%L,%L,%L,%L,%L,1,gen_random_uuid(),%L::jsonb,%L,null)',t,u,'ustadz','ATT-A',d,'[]','lock'),'42501');
  result:=public.save_academic_class_attendance(t,a,'admin','ATT-A',d,1,gen_random_uuid(),'[]','lock',null);
  IF NOT (public.get_academic_class_attendance(t,a,'admin','ATT-A',d)->>'locked')::boolean THEN RAISE EXCEPTION 'lock'; END IF;
  PERFORM pg_temp.expect_state(format('SELECT public.save_academic_class_attendance(%L,%L,%L,%L,%L,2,gen_random_uuid(),%L::jsonb,%L,null)',t,u,'ustadz','ATT-A',d,changes,'mark'),'55000');
  result:=public.save_academic_class_attendance(t,a,'admin','ATT-A',d,2,gen_random_uuid(),'[]','unlock','Koreksi');
  IF (public.get_academic_class_attendance(t,a,'admin','ATT-A',d)->>'locked')::boolean THEN RAISE EXCEPTION 'unlock'; END IF;
  UPDATE public.profiles SET module_permissions='{"academic":true,"academic.field.attendance-roster":false}' WHERE tenant_id=t AND user_id=u;
  PERFORM pg_temp.expect_state(format('SELECT public.get_academic_class_attendance(%L,%L,%L,%L,%L)',t,u,'ustadz','ATT-A',d),'42501');
  UPDATE public.profiles SET module_permissions='{"academic":true,"academic.action.record-attendance":false}' WHERE tenant_id=t AND user_id=u;
  PERFORM pg_temp.expect_state(format('SELECT public.get_academic_class_attendance(%L,%L,%L,%L,%L)',t,u,'ustadz','ATT-A',d),'42501');
  UPDATE public.profiles SET module_permissions='{"academic":true,"academic.tab.attendance":true,"academic.action.record-attendance":false}' WHERE tenant_id=t AND user_id=u;
  IF jsonb_array_length(public.list_academic_attendance_classes(t,u,'ustadz',d))<>1 THEN RAISE EXCEPTION 'explicit opt-in'; END IF;
  PERFORM pg_temp.expect_state(format('SELECT public.save_academic_class_attendance(%L,%L,%L,%L,%L,3,gen_random_uuid(),%L::jsonb,%L,null)',t,u,'ustadz','ATT-A',d,changes,'mark'),'42501');
END $$;
SELECT ok(true,'Kehadiran kelas: isolasi, penugasan, idempotensi, konflik, koreksi, kunci dan izin');
SELECT * FROM finish();
ROLLBACK;
