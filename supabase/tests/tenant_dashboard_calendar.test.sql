-- Tenant calendar boundaries, including UTC offsets and daylight saving.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(5);
INSERT INTO tenants(id,slug,name,status,time_zone) VALUES
 ('e8410000-0000-4000-8000-000000000001','dashboard-calendar-test','Uji Kalender','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('e8410000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','calendar-test@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status)
 VALUES ('e8410000-0000-4000-8000-000000000011','e8410000-0000-4000-8000-000000000001','calendar-test@example.invalid','Uji','admin','active');
INSERT INTO finance_ledger(tenant_id,source_id,source_type,entry_type,amount,posted_at,description,actor_user_id)
 VALUES ('e8410000-0000-4000-8000-000000000001',gen_random_uuid(),'bill','income',100,'2026-01-31 17:30:00+00','Uji batas bulan','e8410000-0000-4000-8000-000000000011');
CREATE FUNCTION pg_temp.month_income(month_key text) RETURNS numeric LANGUAGE sql AS $$
 SELECT (m->>'income')::numeric FROM jsonb_array_elements(
   get_tenant_dashboard_snapshot('e8410000-0000-4000-8000-000000000001','e8410000-0000-4000-8000-000000000011',
     false,false,true,'2026-02-01 00:00:00+00','2026-02-02 00:00:00+00')->'finance'->'monthlyTrend'
 ) m WHERE m->>'month'=month_key
$$;
SELECT is(pg_temp.month_income('2026-02'),100::numeric,'Jakarta assigns entry to February');
SELECT is(pg_temp.month_income('2026-01'),0::numeric,'Jakarta January excludes February entry');
UPDATE tenants SET time_zone='UTC' WHERE id='e8410000-0000-4000-8000-000000000001';
SELECT is(pg_temp.month_income('2026-01'),100::numeric,'UTC assigns entry to January');
UPDATE tenants SET time_zone='America/New_York' WHERE id='e8410000-0000-4000-8000-000000000001';
SELECT is(pg_temp.month_income('2026-01'),100::numeric,'New York uses local month');
SELECT is(pg_temp.month_income('2026-02'),0::numeric,'New York February excludes January entry');
SELECT * FROM finish();
ROLLBACK;
