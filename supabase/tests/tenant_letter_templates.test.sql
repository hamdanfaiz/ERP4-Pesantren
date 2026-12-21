BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('e1800000-0000-4000-8000-000000000001','template-test-a','Templat Uji A','active'),
 ('e1800000-0000-4000-8000-000000000002','template-test-b','Templat Uji B','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('e1800000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'template-admin@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e1800000-0000-4000-8000-000000000011','e1800000-0000-4000-8000-000000000001',
 'template-admin@example.invalid','Admin Uji','admin','active','{}');
SELECT ok((SELECT bool_and(relrowsecurity AND relforcerowsecurity) FROM pg_class WHERE oid IN
 ('public.document_letter_template_versions'::regclass,'public.document_letter_template_links'::regclass)), 'template tables force RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.document_letter_template_versions','SELECT'), 'browser cannot read templates directly');
SELECT ok(NOT has_table_privilege('service_role','public.document_letter_template_versions','UPDATE'), 'versions are immutable');
SELECT ok(NOT has_function_privilege('authenticated','public.save_tenant_letter_template(uuid,uuid,text,uuid,uuid,integer,text,text,boolean)','EXECUTE'), 'browser cannot save templates');
SET LOCAL ROLE service_role;
SELECT is(public.save_tenant_letter_template('e1800000-0000-4000-8000-000000000001','e1800000-0000-4000-8000-000000000011','admin',
 'e1800000-0000-4000-8000-000000000021','e1800000-0000-4000-8000-000000000031',0,'Undangan','Isi undangan',true)->>'version','1','create version');
SELECT is(public.save_tenant_letter_template('e1800000-0000-4000-8000-000000000001','e1800000-0000-4000-8000-000000000011','admin',
 'e1800000-0000-4000-8000-000000000021','e1800000-0000-4000-8000-000000000031',0,'Undangan','Isi undangan',true)->>'alreadyApplied','true','retry template');
SELECT throws_ok($q$SELECT public.save_tenant_letter_template('e1800000-0000-4000-8000-000000000001','e1800000-0000-4000-8000-000000000011','admin',
 'e1800000-0000-4000-8000-000000000021','e1800000-0000-4000-8000-000000000032',0,'Undangan','Perubahan',true)$q$,
 '23514','Versi templat telah berubah','stale template rejected');
SELECT throws_ok($q$SELECT public.list_tenant_letter_templates('e1800000-0000-4000-8000-000000000002','e1800000-0000-4000-8000-000000000011','admin')$q$,
 '42501','Akses aktif Admin ke Dokumen Digital diperlukan','cross tenant denied');
SELECT is(public.register_tenant_document('e1800000-0000-4000-8000-000000000001','e1800000-0000-4000-8000-000000000011','admin',
 'e1800000-0000-4000-8000-000000000041','e1800000-0000-4000-8000-000000000042',
 '001/TEMPLATE/UJI','outgoing','Undangan','Pesantren','Wali','2027-08-04',NULL)->>'documentId',
 'e1800000-0000-4000-8000-000000000042','register letter');
SELECT is(public.save_tenant_letter_from_template('e1800000-0000-4000-8000-000000000001','e1800000-0000-4000-8000-000000000011','admin',
 'e1800000-0000-4000-8000-000000000042','e1800000-0000-4000-8000-000000000043',0,'Isi disesuaikan',
 'e1800000-0000-4000-8000-000000000021',1)->>'version','1','save letter with template');
SELECT is(public.save_tenant_letter_from_template('e1800000-0000-4000-8000-000000000001','e1800000-0000-4000-8000-000000000011','admin',
 'e1800000-0000-4000-8000-000000000042','e1800000-0000-4000-8000-000000000043',0,'Isi disesuaikan',
 'e1800000-0000-4000-8000-000000000021',1)->>'alreadyApplied','true','retry linked letter');
SELECT is((SELECT template_version FROM public.document_letter_template_links WHERE document_id='e1800000-0000-4000-8000-000000000042'),1,'link retains template version');
SELECT is(public.save_tenant_letter_template('e1800000-0000-4000-8000-000000000001','e1800000-0000-4000-8000-000000000011','admin',
 'e1800000-0000-4000-8000-000000000021','e1800000-0000-4000-8000-000000000033',1,'Undangan','Isi baru',false)->>'version','2','deactivate with new version');
SELECT is(public.save_tenant_letter_from_template('e1800000-0000-4000-8000-000000000001','e1800000-0000-4000-8000-000000000011','admin',
 'e1800000-0000-4000-8000-000000000042','e1800000-0000-4000-8000-000000000043',0,'Isi disesuaikan',
 'e1800000-0000-4000-8000-000000000021',1)->>'alreadyApplied','true','retry succeeds after deactivation');
SELECT throws_ok($q$SELECT public.save_tenant_letter_from_template('e1800000-0000-4000-8000-000000000001','e1800000-0000-4000-8000-000000000011','admin',
 'e1800000-0000-4000-8000-000000000042','e1800000-0000-4000-8000-000000000044',1,'Isi',
 'e1800000-0000-4000-8000-000000000021',1)$q$,'23514','Templat sudah nonaktif','inactive template cannot be reused');
SELECT is(public.list_tenant_letter_templates('e1800000-0000-4000-8000-000000000001','e1800000-0000-4000-8000-000000000011','admin')->0->>'version','2','list latest version');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
