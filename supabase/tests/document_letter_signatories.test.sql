BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('e3000000-0000-4000-8000-000000000001','letter-signer-a','Lembaga A','active'),
 ('e3000000-0000-4000-8000-000000000002','letter-signer-b','Lembaga B','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('e3000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
 '00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'letter-signer-' || n || '@example.invalid','',now(),'{}','{}',now(),now() FROM generate_series(11,16) n;
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions)
 SELECT ('e3000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
 CASE WHEN n=15 THEN 'e3000000-0000-4000-8000-000000000002'::uuid ELSE 'e3000000-0000-4000-8000-000000000001'::uuid END,
 'letter-signer-' || n || '@example.invalid','Admin ' || n,'admin','active',
 CASE WHEN n=11 OR n=16 THEN '{}'::jsonb ELSE '{"document.action.sign-letter":true}'::jsonb END
 FROM generate_series(11,16) n;
INSERT INTO public.organization_units(id,tenant_id,code,name,unit_type,location,created_by_user_id,updated_by_user_id) VALUES
 ('e3000000-0000-4000-8000-000000000031','e3000000-0000-4000-8000-000000000001','UNIT-A','Unit A','sekolah','Alamat A',
 'e3000000-0000-4000-8000-000000000011','e3000000-0000-4000-8000-000000000011'),
 ('e3000000-0000-4000-8000-000000000032','e3000000-0000-4000-8000-000000000001','UNIT-B','Unit B','sekolah','Alamat B',
 'e3000000-0000-4000-8000-000000000011','e3000000-0000-4000-8000-000000000011');
UPDATE public.profiles SET organization_unit_id = CASE
 WHEN user_id::text LIKE '%000000000014' THEN 'e3000000-0000-4000-8000-000000000032'::uuid
 ELSE 'e3000000-0000-4000-8000-000000000031'::uuid END
 WHERE user_id IN ('e3000000-0000-4000-8000-000000000012','e3000000-0000-4000-8000-000000000013','e3000000-0000-4000-8000-000000000014');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.document_letter_signatories'::regclass),'signatory snapshots force RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.document_letter_signatories','SELECT'),'no direct browser access');
SELECT ok(NOT has_table_privilege('service_role','public.document_letter_signatories','UPDATE'),'snapshots immutable');
SET LOCAL ROLE service_role;
SELECT is(jsonb_array_length(public.list_tenant_letter_signatories('e3000000-0000-4000-8000-000000000001',
 'e3000000-0000-4000-8000-000000000011','admin','e3000000-0000-4000-8000-000000000031')),2,'only designated admins in selected unit');
SELECT public.register_tenant_document('e3000000-0000-4000-8000-000000000001','e3000000-0000-4000-8000-000000000011','admin',
 'e3000000-0000-4000-8000-000000000021','e3000000-0000-4000-8000-000000000022',
 '001/SIGN/UJI','outgoing','Surat uji','Pesantren','Wali','2027-08-09',NULL);
SELECT throws_ok($q$SELECT public.save_tenant_letter_with_signatory('e3000000-0000-4000-8000-000000000001',
 'e3000000-0000-4000-8000-000000000011','admin','e3000000-0000-4000-8000-000000000022',
 'e3000000-0000-4000-8000-000000000023',0,'custom','Isi surat',NULL,NULL,
 'e3000000-0000-4000-8000-000000000031','e3000000-0000-4000-8000-000000000014')$q$,
 '42501','Penandatangan tidak tersedia','other unit denied');
SELECT throws_ok($q$SELECT public.save_tenant_letter_with_signatory('e3000000-0000-4000-8000-000000000001',
 'e3000000-0000-4000-8000-000000000011','admin','e3000000-0000-4000-8000-000000000022',
 'e3000000-0000-4000-8000-000000000023',0,'custom','Isi surat',NULL,NULL,
 NULL,'e3000000-0000-4000-8000-000000000015')$q$,'42501','Penandatangan tidak tersedia','other tenant denied');
SELECT throws_ok($q$SELECT public.save_tenant_letter_with_signatory('e3000000-0000-4000-8000-000000000001',
 'e3000000-0000-4000-8000-000000000011','admin','e3000000-0000-4000-8000-000000000022',
 'e3000000-0000-4000-8000-000000000023',0,'custom','Isi surat',NULL,NULL,
 NULL,'e3000000-0000-4000-8000-000000000016')$q$,'42501','Penandatangan tidak tersedia','undesignated admin denied');
SELECT is((SELECT count(*)::int FROM public.document_letter_versions WHERE document_id='e3000000-0000-4000-8000-000000000022'),0,'denied saves leave no versions');
SELECT is(public.save_tenant_letter_with_signatory('e3000000-0000-4000-8000-000000000001',
 'e3000000-0000-4000-8000-000000000011','admin','e3000000-0000-4000-8000-000000000022',
 'e3000000-0000-4000-8000-000000000023',0,'custom','Isi surat',NULL,NULL,
 'e3000000-0000-4000-8000-000000000031','e3000000-0000-4000-8000-000000000012')->>'version','1','save designated signer');
SELECT is(public.save_tenant_letter_with_signatory('e3000000-0000-4000-8000-000000000001',
 'e3000000-0000-4000-8000-000000000011','admin','e3000000-0000-4000-8000-000000000022',
 'e3000000-0000-4000-8000-000000000023',0,'custom','Isi surat',NULL,NULL,
 'e3000000-0000-4000-8000-000000000031','e3000000-0000-4000-8000-000000000012')->>'alreadyApplied','true','retry is idempotent');
SELECT throws_ok($q$SELECT public.save_tenant_letter_with_signatory('e3000000-0000-4000-8000-000000000001',
 'e3000000-0000-4000-8000-000000000011','admin','e3000000-0000-4000-8000-000000000022',
 'e3000000-0000-4000-8000-000000000023',0,'custom','Isi surat',NULL,NULL,
 'e3000000-0000-4000-8000-000000000031','e3000000-0000-4000-8000-000000000013')$q$,
 '23514','Penandatangan surat bertentangan','retry cannot change signer');
RESET ROLE;
UPDATE public.profiles SET display_name='Nama baru',module_permissions='{}' WHERE user_id='e3000000-0000-4000-8000-000000000012';
SELECT is((SELECT signer_name FROM public.document_letter_signatories WHERE document_id='e3000000-0000-4000-8000-000000000022'),
 'Admin 12','historical name retained');
SELECT * FROM finish();
ROLLBACK;
