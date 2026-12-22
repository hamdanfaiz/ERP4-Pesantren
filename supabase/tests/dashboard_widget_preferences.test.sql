BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(5);
SELECT has_column('public','profiles','dashboard_layout','Profile stores dashboard preferences');
SELECT is(has_table_privilege('authenticated','public.profiles','UPDATE'),false,'Clients cannot update profiles directly');
INSERT INTO tenants(id,slug,name) VALUES ('e8420000-0000-4000-8000-000000000001','dashboard-layout-test','Uji Dashboard');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('e8420000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','layout-test@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status)
 VALUES ('e8420000-0000-4000-8000-000000000011','e8420000-0000-4000-8000-000000000001','layout-test@example.invalid','Uji','admin','active');
SELECT is((SELECT dashboard_layout FROM profiles WHERE user_id='e8420000-0000-4000-8000-000000000011'),NULL::jsonb,'Default preference is null');
SELECT lives_ok($$UPDATE profiles SET dashboard_layout='[{"id":"students","visible":true,"width":1}]' WHERE user_id='e8420000-0000-4000-8000-000000000011'$$,'Array preference accepted');
SELECT throws_ok($$UPDATE profiles SET dashboard_layout='[]' WHERE user_id='e8420000-0000-4000-8000-000000000011'$$,'23514',NULL,'Empty preference rejected');
SELECT * FROM finish();
ROLLBACK;
