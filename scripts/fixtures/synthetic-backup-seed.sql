-- Synthetic fixture for an isolated GitHub Actions Supabase instance only.
\if :{?erp4_synthetic_guard}
\else
  \echo 'Synthetic CI guard required.'
  \set ON_ERROR_STOP on
  SELECT 1 / 0;
\endif
BEGIN;
INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, created_at, updated_at) VALUES
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'backup-uat-a@example.test', now(), now(), now()),
  ('10000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'backup-uat-b@example.test', now(), now(), now());
INSERT INTO public.tenants (id, slug, name, status) VALUES
  ('20000000-0000-4000-8000-000000000001', 'backup-uat-a', 'Pesantren Uji A', 'active'),
  ('20000000-0000-4000-8000-000000000002', 'backup-uat-b', 'Pesantren Uji B', 'active');
INSERT INTO public.profiles (user_id, tenant_id, email, display_name, role, status) VALUES
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'backup-uat-a@example.test', 'Admin Uji A', 'admin', 'active'),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'backup-uat-b@example.test', 'Admin Uji B', 'admin', 'active');
INSERT INTO public.organization_units (id, tenant_id, code, name, unit_type, created_by_user_id, updated_by_user_id) VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'UAT-A', 'Unit Uji A', 'pesantren', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'UAT-B', 'Unit Uji B', 'pesantren', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002');
INSERT INTO public.tenant_reference_items (id, tenant_id, domain, code, name, description, organization_unit_id, created_by_user_id, updated_by_user_id) VALUES
  ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'finance_fee_type', 'UAT-A', 'Biaya Uji A', 'Referensi biaya sintetis untuk pengujian pemulihan A', '30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
  ('40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'finance_fee_type', 'UAT-B', 'Biaya Uji B', 'Referensi biaya sintetis untuk pengujian pemulihan B', '30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002');
COMMIT;
