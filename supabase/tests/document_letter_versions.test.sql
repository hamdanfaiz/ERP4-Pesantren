BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(16);

INSERT INTO public.tenants (id, slug, name, status) VALUES
 ('c1700000-0000-4000-8000-000000000001', 'letter-test-a', 'Letter Test A', 'active'),
 ('d2700000-0000-4000-8000-000000000002', 'letter-test-b', 'Letter Test B', 'active');
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
 raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
 ('c1700000-0000-4000-8000-000000000011', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'letter-admin@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now());
INSERT INTO public.profiles (user_id, tenant_id, email, display_name, role, status, module_permissions) VALUES
 ('c1700000-0000-4000-8000-000000000011', 'c1700000-0000-4000-8000-000000000001',
  'letter-admin@test.invalid', 'Letter Admin', 'admin', 'active', '{}');

SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.document_letter_versions'::regclass), 'letter versions force RLS');
SELECT ok(NOT has_table_privilege('authenticated', 'public.document_letter_versions', 'SELECT'), 'browser cannot read versions directly');
SELECT ok(NOT has_table_privilege('service_role', 'public.document_letter_versions', 'UPDATE'), 'versions cannot be overwritten');
SELECT ok(NOT has_function_privilege('authenticated', 'public.save_tenant_document_letter(uuid,uuid,text,uuid,uuid,integer,text,text)', 'EXECUTE'), 'browser cannot call save RPC');
SELECT ok(has_function_privilege('service_role', 'public.save_tenant_document_letter(uuid,uuid,text,uuid,uuid,integer,text,text)', 'EXECUTE'), 'server can call save RPC');

SET LOCAL ROLE service_role;
SELECT is(public.register_tenant_document(
 'c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000011', 'admin',
 'c1700000-0000-4000-8000-000000000021', 'c1700000-0000-4000-8000-000000000031',
 '001/UJI/2027', 'outgoing', 'Undangan uji', 'Pesantren', 'Wali', '2027-01-17', NULL
)->>'documentId', 'c1700000-0000-4000-8000-000000000031', 'register outgoing document');
SELECT is(public.read_tenant_document_letter('c1700000-0000-4000-8000-000000000001',
 'c1700000-0000-4000-8000-000000000011', 'admin', 'c1700000-0000-4000-8000-000000000031')->>'version', '0', 'new letter has no version');
SELECT is(public.save_tenant_document_letter('c1700000-0000-4000-8000-000000000001',
 'c1700000-0000-4000-8000-000000000011', 'admin', 'c1700000-0000-4000-8000-000000000031',
 'c1700000-0000-4000-8000-000000000041', 0, 'invitation', E'Dengan hormat,\nUndangan uji.')->>'version', '1', 'save first version');
SELECT is(public.save_tenant_document_letter('c1700000-0000-4000-8000-000000000001',
 'c1700000-0000-4000-8000-000000000011', 'admin', 'c1700000-0000-4000-8000-000000000031',
 'c1700000-0000-4000-8000-000000000041', 0, 'invitation', E'Dengan hormat,\nUndangan uji.')->>'alreadyApplied', 'true', 'retry is idempotent');
SELECT is(public.read_tenant_document_letter('c1700000-0000-4000-8000-000000000001',
 'c1700000-0000-4000-8000-000000000011', 'admin', 'c1700000-0000-4000-8000-000000000031')->>'body',
 E'Dengan hormat,\nUndangan uji.', 'read preserves line breaks');
SELECT throws_ok($$SELECT public.save_tenant_document_letter('c1700000-0000-4000-8000-000000000001',
 'c1700000-0000-4000-8000-000000000011', 'admin', 'c1700000-0000-4000-8000-000000000031',
 'c1700000-0000-4000-8000-000000000042', 0, 'custom', 'Versi lama')$$,
 '23514', 'Versi surat telah berubah', 'stale version is rejected');
SELECT throws_ok($$SELECT public.read_tenant_document_letter('d2700000-0000-4000-8000-000000000002',
 'c1700000-0000-4000-8000-000000000011', 'admin', 'c1700000-0000-4000-8000-000000000031')$$,
 '42501', 'Akses aktif Admin ke Dokumen Digital diperlukan', 'cross tenant read rejected');
SELECT throws_ok($$SELECT public.save_tenant_document_letter('c1700000-0000-4000-8000-000000000001',
 'c1700000-0000-4000-8000-000000000011', 'admin', 'c1700000-0000-4000-8000-000000000031',
 'c1700000-0000-4000-8000-000000000043', 1, 'custom', '  ')$$,
 '22023', 'Isi atau templat surat tidak valid', 'blank body rejected');
SELECT is(public.transition_tenant_document('c1700000-0000-4000-8000-000000000001',
 'c1700000-0000-4000-8000-000000000011', 'admin', 'c1700000-0000-4000-8000-000000000031',
 'in_review', NULL)->>'status', 'in_review', 'submit for review');
SELECT throws_ok($$SELECT public.save_tenant_document_letter('c1700000-0000-4000-8000-000000000001',
 'c1700000-0000-4000-8000-000000000011', 'admin', 'c1700000-0000-4000-8000-000000000031',
 'c1700000-0000-4000-8000-000000000044', 1, 'custom', 'Ubah saat telaah')$$,
 '23514', 'Isi surat yang sedang ditelaah atau terbit tidak dapat diubah', 'review locks editing');
RESET ROLE;
SELECT is((SELECT count(*)::integer FROM public.document_letter_versions WHERE tenant_id = 'c1700000-0000-4000-8000-000000000001'),
 1, 'one immutable version retained');
SELECT * FROM finish();
ROLLBACK;
