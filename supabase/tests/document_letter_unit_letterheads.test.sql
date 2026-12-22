BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('e2000000-0000-4000-8000-000000000001','letter-unit-a','Lembaga Uji A','active'),
 ('e2000000-0000-4000-8000-000000000002','letter-unit-b','Lembaga Uji B','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('e2000000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'letter-unit-admin@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e2000000-0000-4000-8000-000000000011','e2000000-0000-4000-8000-000000000001',
 'letter-unit-admin@example.invalid','Admin Uji','admin','active','{}');
INSERT INTO public.organization_units(id,tenant_id,code,name,unit_type,location,created_by_user_id,updated_by_user_id) VALUES
 ('e2000000-0000-4000-8000-000000000031','e2000000-0000-4000-8000-000000000001','UNIT-A','Unit A','sekolah','Alamat A',
 'e2000000-0000-4000-8000-000000000011','e2000000-0000-4000-8000-000000000011'),
 ('e2000000-0000-4000-8000-000000000032','e2000000-0000-4000-8000-000000000001','UNIT-B','Unit B','sekolah','Alamat B',
 'e2000000-0000-4000-8000-000000000011','e2000000-0000-4000-8000-000000000011');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.document_letter_unit_letterheads'::regclass),'unit headers force RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.document_letter_unit_letterheads','SELECT'),'browser cannot read snapshots directly');
SELECT ok(NOT has_table_privilege('service_role','public.document_letter_unit_letterheads','UPDATE'),'snapshots immutable');
SET LOCAL ROLE service_role;
SELECT is(jsonb_array_length(public.list_tenant_letterhead_units('e2000000-0000-4000-8000-000000000001',
 'e2000000-0000-4000-8000-000000000011','admin')),2,'unscoped admin sees tenant units');
SELECT public.register_tenant_document('e2000000-0000-4000-8000-000000000001','e2000000-0000-4000-8000-000000000011','admin',
 'e2000000-0000-4000-8000-000000000021','e2000000-0000-4000-8000-000000000022',
 '001/UNIT/UJI','outgoing','Surat uji','Pesantren','Wali','2027-08-06',NULL);
RESET ROLE;
UPDATE public.profiles SET organization_unit_id='e2000000-0000-4000-8000-000000000031'
 WHERE user_id='e2000000-0000-4000-8000-000000000011';
SET LOCAL ROLE service_role;
SELECT is(jsonb_array_length(public.list_tenant_letterhead_units('e2000000-0000-4000-8000-000000000001',
 'e2000000-0000-4000-8000-000000000011','admin')),1,'scoped admin sees own unit');
SELECT throws_ok($q$SELECT public.save_tenant_letter_with_letterhead('e2000000-0000-4000-8000-000000000001',
 'e2000000-0000-4000-8000-000000000011','admin','e2000000-0000-4000-8000-000000000022',
 'e2000000-0000-4000-8000-000000000023',0,'custom','Isi surat',NULL,NULL,'e2000000-0000-4000-8000-000000000032')$q$,
 '42501','Kop unit tidak tersedia untuk akun ini','other unit denied');
SELECT is((SELECT count(*)::integer FROM public.document_letter_versions WHERE document_id='e2000000-0000-4000-8000-000000000022'),0,'denied save rolls back version');
SELECT is(public.save_tenant_letter_with_letterhead('e2000000-0000-4000-8000-000000000001',
 'e2000000-0000-4000-8000-000000000011','admin','e2000000-0000-4000-8000-000000000022',
 'e2000000-0000-4000-8000-000000000023',0,'custom','Isi surat',NULL,NULL,'e2000000-0000-4000-8000-000000000031')->>'version','1','save unit header');
SELECT is(public.save_tenant_letter_with_letterhead('e2000000-0000-4000-8000-000000000001',
 'e2000000-0000-4000-8000-000000000011','admin','e2000000-0000-4000-8000-000000000022',
 'e2000000-0000-4000-8000-000000000023',0,'custom','Isi surat',NULL,NULL,'e2000000-0000-4000-8000-000000000031')->>'alreadyApplied','true','retry same header');
SELECT throws_ok($q$SELECT public.save_tenant_letter_with_letterhead('e2000000-0000-4000-8000-000000000001',
 'e2000000-0000-4000-8000-000000000011','admin','e2000000-0000-4000-8000-000000000022',
 'e2000000-0000-4000-8000-000000000023',0,'custom','Isi surat',NULL,NULL,NULL)$q$,
 '23514','Kop surat bertentangan','retry cannot change header');
SELECT public.transition_tenant_document('e2000000-0000-4000-8000-000000000001',
 'e2000000-0000-4000-8000-000000000011','admin','e2000000-0000-4000-8000-000000000022','in_review',NULL);
SELECT public.transition_tenant_document('e2000000-0000-4000-8000-000000000001',
 'e2000000-0000-4000-8000-000000000011','admin','e2000000-0000-4000-8000-000000000022','approved',NULL);
SELECT is((SELECT letterhead->>'name' FROM public.document_letter_approval_imprints
 WHERE document_id='e2000000-0000-4000-8000-000000000022'),'Unit A','approval retains selected unit letterhead');
SELECT is((SELECT letterhead->>'address' FROM public.document_letter_approval_imprints
 WHERE document_id='e2000000-0000-4000-8000-000000000022'),'Alamat A','unit address retained');
RESET ROLE;
UPDATE public.organization_units SET name='Nama Baru' WHERE id='e2000000-0000-4000-8000-000000000031';
SELECT is((SELECT unit_name FROM public.document_letter_unit_letterheads WHERE document_id='e2000000-0000-4000-8000-000000000022'),
 'Unit A','historical header retained');
SELECT * FROM finish();
ROLLBACK;
