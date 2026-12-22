BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('e1900000-0000-4000-8000-000000000001','imprint-test-a','Imprint Uji','active'),
 ('e1900000-0000-4000-8000-000000000002','imprint-test-b','Imprint Uji B','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('e1900000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'imprint-admin@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e1900000-0000-4000-8000-000000000011','e1900000-0000-4000-8000-000000000001',
 'imprint-admin@example.invalid','Admin Persetujuan','admin','active','{}');
INSERT INTO public.tenant_settings(tenant_id,settings) VALUES
 ('e1900000-0000-4000-8000-000000000001',
  '{"orgInfo":{"schoolName":"Kop Lembaga Awal","address":"Alamat Awal","phone":"021123","email":"uji@example.invalid","logoUrl":"/logo-uji.png"}}');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.document_letter_approval_imprints'::regclass),'imprints force RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.document_letter_approval_imprints','SELECT'),'browser cannot read imprints directly');
SELECT ok(NOT has_table_privilege('service_role','public.document_letter_approval_imprints','UPDATE'),'imprints are immutable');
SET LOCAL ROLE service_role;
SELECT public.register_tenant_document('e1900000-0000-4000-8000-000000000001','e1900000-0000-4000-8000-000000000011','admin',
 'e1900000-0000-4000-8000-000000000021','e1900000-0000-4000-8000-000000000022',
 '001/IMPRINT/UJI','outgoing','Surat uji','Pesantren','Wali','2027-08-05',NULL);
SELECT public.save_tenant_document_letter('e1900000-0000-4000-8000-000000000001','e1900000-0000-4000-8000-000000000011','admin',
 'e1900000-0000-4000-8000-000000000022','e1900000-0000-4000-8000-000000000023',0,'custom','Isi surat');
SELECT public.transition_tenant_document('e1900000-0000-4000-8000-000000000001','e1900000-0000-4000-8000-000000000011','admin',
 'e1900000-0000-4000-8000-000000000022','in_review',NULL);
SELECT public.transition_tenant_document('e1900000-0000-4000-8000-000000000001','e1900000-0000-4000-8000-000000000011','admin',
 'e1900000-0000-4000-8000-000000000022','approved',NULL);
SELECT is((SELECT approver_name FROM public.document_letter_approval_imprints WHERE tenant_id='e1900000-0000-4000-8000-000000000001'
 AND document_id='e1900000-0000-4000-8000-000000000022' AND letter_version=1),'Admin Persetujuan','approval captures name and exact version');
SELECT is((SELECT letterhead->>'name' FROM public.document_letter_approval_imprints WHERE document_id='e1900000-0000-4000-8000-000000000022'),
 'Kop Lembaga Awal','approval captures institution letterhead');
SELECT is((SELECT letterhead->>'logoUrl' FROM public.document_letter_approval_imprints WHERE document_id='e1900000-0000-4000-8000-000000000022'),
 '/logo-uji.png','approval captures logo reference');
SELECT public.transition_tenant_document('e1900000-0000-4000-8000-000000000001','e1900000-0000-4000-8000-000000000011','admin',
 'e1900000-0000-4000-8000-000000000022','approved',NULL);
SELECT is((SELECT count(*)::integer FROM public.document_letter_approval_imprints WHERE document_id='e1900000-0000-4000-8000-000000000022'),1,'approval retry does not duplicate');
RESET ROLE;
UPDATE public.profiles SET display_name='Nama Baru' WHERE user_id='e1900000-0000-4000-8000-000000000011';
UPDATE public.tenant_settings SET settings='{"orgInfo":{"schoolName":"Kop Baru"}}'
 WHERE tenant_id='e1900000-0000-4000-8000-000000000001';
SELECT is((SELECT letterhead->>'name' FROM public.document_letter_approval_imprints WHERE document_id='e1900000-0000-4000-8000-000000000022'),
 'Kop Lembaga Awal','published letter retains original institution letterhead');
SELECT is((SELECT approver_name FROM public.document_letter_approval_imprints WHERE document_id='e1900000-0000-4000-8000-000000000022'),
 'Admin Persetujuan','historical name remains unchanged');
SELECT is((SELECT count(*)::integer FROM public.document_letter_approval_imprints WHERE tenant_id='e1900000-0000-4000-8000-000000000002'),0,'no cross tenant imprint');
SELECT * FROM finish();
ROLLBACK;
