-- All synthetic records and versions are rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(11);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('d1800000-0000-4000-8000-000000000001','diniyah-test-a','Diniyah Test A','active'),
 ('d1800000-0000-4000-8000-000000000002','diniyah-test-b','Diniyah Test B','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('d1800000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','diniyah-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('d1800000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','diniyah-teacher@test.invalid','',now(),'{}','{}',now(),now()),
 ('d1800000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','diniyah-admin-b@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('d1800000-0000-4000-8000-000000000011','d1800000-0000-4000-8000-000000000001','diniyah-admin@test.invalid','Admin A','admin','active'),
 ('d1800000-0000-4000-8000-000000000012','d1800000-0000-4000-8000-000000000001','diniyah-teacher@test.invalid','Ustadz','ustadz','active'),
 ('d1800000-0000-4000-8000-000000000013','d1800000-0000-4000-8000-000000000002','diniyah-admin-b@test.invalid','Admin B','admin','active');
INSERT INTO public.tenant_reference_items(id,tenant_id,domain,code,name,description,created_by_user_id,updated_by_user_id) VALUES
 ('d1800000-0000-4000-8000-000000000021','d1800000-0000-4000-8000-000000000001','academic_subject','D_FIKIH','Fikih Uji','Mata pelajaran pengujian','d1800000-0000-4000-8000-000000000011','d1800000-0000-4000-8000-000000000011'),
 ('d1800000-0000-4000-8000-000000000022','d1800000-0000-4000-8000-000000000001','academic_curriculum','D_ULA','Ula Uji','Kurikulum pengujian','d1800000-0000-4000-8000-000000000011','d1800000-0000-4000-8000-000000000011'),
 ('d1800000-0000-4000-8000-000000000023','d1800000-0000-4000-8000-000000000002','academic_curriculum','D_ULA_B','Ula B Uji','Kurikulum pengujian B','d1800000-0000-4000-8000-000000000013','d1800000-0000-4000-8000-000000000013');
SELECT ok(NOT has_table_privilege('authenticated','public.academic_diniyah_rules','SELECT'), 'client cannot read rule table directly');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.academic_diniyah_rules'::regclass), 'RLS forced');
SELECT ok(NOT has_function_privilege('authenticated','public.save_academic_diniyah_rule(uuid,uuid,uuid,uuid,uuid,text,numeric,numeric,numeric,numeric)','EXECUTE'), 'client cannot save rules directly');
SELECT is((public.save_academic_diniyah_rule('d1800000-0000-4000-8000-000000000001','d1800000-0000-4000-8000-000000000011','d1800000-0000-4000-8000-000000000031','d1800000-0000-4000-8000-000000000021','d1800000-0000-4000-8000-000000000022','fikih',75,40,40,20)->>'version')::int,1,'first rule version');
SELECT is((public.save_academic_diniyah_rule('d1800000-0000-4000-8000-000000000001','d1800000-0000-4000-8000-000000000011','d1800000-0000-4000-8000-000000000031','d1800000-0000-4000-8000-000000000021','d1800000-0000-4000-8000-000000000022','fikih',75,40,40,20)->>'version')::int,1,'retry is idempotent');
SELECT is((public.save_academic_diniyah_rule('d1800000-0000-4000-8000-000000000001','d1800000-0000-4000-8000-000000000011','d1800000-0000-4000-8000-000000000032','d1800000-0000-4000-8000-000000000021','d1800000-0000-4000-8000-000000000022','fikih',80,30,50,20)->>'version')::int,2,'changes create a new version');
SELECT throws_ok($$SELECT public.save_academic_diniyah_rule('d1800000-0000-4000-8000-000000000001','d1800000-0000-4000-8000-000000000011','d1800000-0000-4000-8000-000000000033','d1800000-0000-4000-8000-000000000021','d1800000-0000-4000-8000-000000000022','fikih',75,40,40,10)$$,'22023',NULL,'reject invalid weight sum');
SELECT throws_ok($$SELECT public.save_academic_diniyah_rule('d1800000-0000-4000-8000-000000000001','d1800000-0000-4000-8000-000000000012','d1800000-0000-4000-8000-000000000034','d1800000-0000-4000-8000-000000000021','d1800000-0000-4000-8000-000000000022','fikih',75,40,40,20)$$,'42501',NULL,'teacher cannot configure rules');
SELECT throws_ok($$SELECT public.save_academic_diniyah_rule('d1800000-0000-4000-8000-000000000001','d1800000-0000-4000-8000-000000000011','d1800000-0000-4000-8000-000000000035','d1800000-0000-4000-8000-000000000021','d1800000-0000-4000-8000-000000000023','fikih',75,40,40,20)$$,'22023',NULL,'foreign curriculum rejected');
SELECT throws_ok($$SELECT public.save_academic_diniyah_rule('d1800000-0000-4000-8000-000000000001','d1800000-0000-4000-8000-000000000011','d1800000-0000-4000-8000-000000000031','d1800000-0000-4000-8000-000000000021','d1800000-0000-4000-8000-000000000022','fikih',76,40,40,20)$$,'23505',NULL,'request reuse with different payload rejected');
SELECT is((SELECT threshold::int FROM public.academic_diniyah_rules WHERE tenant_id='d1800000-0000-4000-8000-000000000001' AND version=1),75,'original rule remains unchanged');
SELECT * FROM finish();
ROLLBACK;
