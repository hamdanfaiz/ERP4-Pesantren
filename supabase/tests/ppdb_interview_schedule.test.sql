-- Interview appointments are tenant-scoped, server-only, conflict-safe, and auditable.
-- All fixtures are synthetic and rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(39);

INSERT INTO public.tenants(id, slug, name, status) VALUES
  ('c7300000-0000-4000-8000-000000000001', 'ppdb-interview-a-test', 'PPDB Interview A', 'active'),
  ('c7300000-0000-4000-8000-000000000002', 'ppdb-interview-b-test', 'PPDB Interview B', 'active');
INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES
  ('c7300000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ppdb-interview-admin@test.invalid','',now(),'{}','{}',now(),now()),
  ('c7300000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ppdb-interview-disabled@test.invalid','',now(),'{}','{}',now(),now()),
  ('c7300000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ppdb-interview-wali@test.invalid','',now(),'{}','{}',now(),now()),
  ('c7300000-0000-4000-8000-000000000014','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ppdb-interview-admin-b@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id, tenant_id, email, display_name, role, status, module_permissions) VALUES
  ('c7300000-0000-4000-8000-000000000011','c7300000-0000-4000-8000-000000000001','ppdb-interview-admin@test.invalid','Admin Wawancara','admin','active','{"ppdb":true}'),
  ('c7300000-0000-4000-8000-000000000012','c7300000-0000-4000-8000-000000000001','ppdb-interview-disabled@test.invalid','Admin PPDB Nonaktif','admin','active','{"ppdb":false}'),
  ('c7300000-0000-4000-8000-000000000013','c7300000-0000-4000-8000-000000000001','ppdb-interview-wali@test.invalid','Wali Wawancara','wali_santri','active','{"ppdb":true}'),
  ('c7300000-0000-4000-8000-000000000014','c7300000-0000-4000-8000-000000000002','ppdb-interview-admin-b@test.invalid','Admin Tenant B','admin','active','{"ppdb":true}');

\ir test_support/seed_tenant_reference_catalogs.psql

INSERT INTO public.tenant_reference_items (
  tenant_id, domain, code, name, description, status, created_by_user_id, updated_by_user_id
) VALUES
  ('c7300000-0000-4000-8000-000000000001','hris_job_title','UAT_PPDB_INTERVIEWER','Ustadz','Jabatan pewawancara sintetis untuk pengujian.','active','c7300000-0000-4000-8000-000000000011','c7300000-0000-4000-8000-000000000011'),
  ('c7300000-0000-4000-8000-000000000002','hris_job_title','UAT_PPDB_INTERVIEWER','Ustadz','Jabatan pewawancara sintetis untuk pengujian.','active','c7300000-0000-4000-8000-000000000014','c7300000-0000-4000-8000-000000000014');

INSERT INTO public.organization_units (
  id, tenant_id, code, name, unit_type, status, created_by_user_id, updated_by_user_id
) VALUES
  ('c7300000-0000-4000-8000-000000000501','c7300000-0000-4000-8000-000000000001','PPDB','PPDB','lainnya','active','c7300000-0000-4000-8000-000000000011','c7300000-0000-4000-8000-000000000011'),
  ('c7300000-0000-4000-8000-000000000502','c7300000-0000-4000-8000-000000000002','PPDB','PPDB','lainnya','active','c7300000-0000-4000-8000-000000000014','c7300000-0000-4000-8000-000000000014');

INSERT INTO public.candidates(id, tenant_id, registration_id, name, grade, stage) VALUES
  ('c7300000-0000-4000-8000-000000000101','c7300000-0000-4000-8000-000000000001','INT-001','Calon Wawancara Satu','VII','Interview'),
  ('c7300000-0000-4000-8000-000000000102','c7300000-0000-4000-8000-000000000001','INT-002','Calon Wawancara Dua','VII','Interview'),
  ('c7300000-0000-4000-8000-000000000103','c7300000-0000-4000-8000-000000000001','INT-003','Calon Tahap Awal','VII','Registered'),
  ('c7300000-0000-4000-8000-000000000201','c7300000-0000-4000-8000-000000000002','INT-201','Calon Tenant B','VII','Interview');

INSERT INTO public.hris_employees(
  id, tenant_id, employee_number, full_name, job_title, department, employment_status,
  created_by_user_id, updated_by_user_id
) VALUES
  ('c7300000-0000-4000-8000-000000000301','c7300000-0000-4000-8000-000000000001','INT-EMP-001','Pewawancara Aktif','Ustadz','PPDB','active','c7300000-0000-4000-8000-000000000011','c7300000-0000-4000-8000-000000000011'),
  ('c7300000-0000-4000-8000-000000000302','c7300000-0000-4000-8000-000000000001','INT-EMP-002','Pewawancara Nonaktif','Ustadz','PPDB','inactive','c7300000-0000-4000-8000-000000000011','c7300000-0000-4000-8000-000000000011'),
  ('c7300000-0000-4000-8000-000000000303','c7300000-0000-4000-8000-000000000002','INT-EMP-003','Pewawancara Tenant B','Ustadz','PPDB','active','c7300000-0000-4000-8000-000000000014','c7300000-0000-4000-8000-000000000014');

SELECT ok(NOT has_function_privilege('anon','public.manage_admin_ppdb_interview_appointment(uuid,uuid,text,uuid,uuid,timestamp with time zone,timestamp with time zone,text,uuid)','EXECUTE'), 'anonymous clients cannot invoke the interview RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.manage_admin_ppdb_interview_appointment(uuid,uuid,text,uuid,uuid,timestamp with time zone,timestamp with time zone,text,uuid)','EXECUTE'), 'browser sessions cannot invoke the interview RPC');
SELECT ok(has_function_privilege('service_role','public.manage_admin_ppdb_interview_appointment(uuid,uuid,text,uuid,uuid,timestamp with time zone,timestamp with time zone,text,uuid)','EXECUTE'), 'trusted server can invoke the interview RPC');
SELECT ok(NOT has_table_privilege('anon','public.ppdb_interview_appointments','SELECT'), 'anonymous clients cannot read appointments');
SELECT ok(NOT has_table_privilege('authenticated','public.ppdb_interview_appointments','SELECT'), 'browser sessions cannot read appointments');
SELECT ok(NOT has_table_privilege('authenticated','public.ppdb_interview_appointment_events','INSERT'), 'browser sessions cannot forge audit events');
SELECT ok(has_table_privilege('service_role','public.ppdb_interview_appointments','SELECT,INSERT,UPDATE'), 'trusted server can read and manage appointments');
SELECT ok(NOT has_table_privilege('service_role','public.ppdb_interview_appointments','DELETE'), 'appointments cannot be deleted through the API role');
SELECT ok(has_table_privilege('service_role','public.ppdb_interview_appointment_events','SELECT,INSERT'), 'trusted server can read and append audit events');
SELECT ok(NOT has_table_privilege('service_role','public.ppdb_interview_appointment_events','UPDATE'), 'audit events cannot be rewritten');
SELECT ok(NOT has_table_privilege('service_role','public.ppdb_interview_appointment_events','DELETE'), 'audit events cannot be deleted');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.ppdb_interview_appointments'::regclass), 'appointments enforce RLS');
SELECT ok((SELECT relforcerowsecurity FROM pg_class WHERE oid='public.ppdb_interview_appointments'::regclass), 'appointments force RLS');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.ppdb_interview_appointment_events'::regclass), 'audit events enforce RLS');
SELECT ok((SELECT relforcerowsecurity FROM pg_class WHERE oid='public.ppdb_interview_appointment_events'::regclass), 'audit events force RLS');

SET LOCAL ROLE service_role;

SELECT is(
  public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','schedule',
    'c7300000-0000-4000-8000-000000000101','c7300000-0000-4000-8000-000000000301',
    now() + INTERVAL '1 day',now() + INTERVAL '1 day 1 hour','Wawancara tahap awal',NULL
  )->>'status', 'scheduled', 'active Admin schedules an interview with an active tenant employee');
SELECT is((SELECT count(*)::int FROM public.ppdb_interview_appointment_events WHERE tenant_id='c7300000-0000-4000-8000-000000000001'), 1, 'initial scheduling appends one audit event');
SELECT is(
  public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','schedule',
    'c7300000-0000-4000-8000-000000000101','c7300000-0000-4000-8000-000000000301',
    now() + INTERVAL '1 day',now() + INTERVAL '1 day 1 hour','Wawancara tahap awal',NULL
  )->>'alreadyApplied', 'true', 'repeating the same schedule is idempotent');
SELECT is(
  public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','schedule',
    'c7300000-0000-4000-8000-000000000101','c7300000-0000-4000-8000-000000000301',
    now() + INTERVAL '2 days',now() + INTERVAL '2 days 1 hour','Wawancara ulang',NULL
  )->>'status', 'scheduled', 'rescheduling updates the existing appointment');
SELECT is((SELECT count(*)::int FROM public.ppdb_interview_appointment_events WHERE tenant_id='c7300000-0000-4000-8000-000000000001' AND event_type='rescheduled'), 1, 'rescheduling appends an audit event');
SELECT is(
  public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','schedule',
    'c7300000-0000-4000-8000-000000000101','c7300000-0000-4000-8000-000000000301',
    now() + INTERVAL '2 days 2 hours',now() + INTERVAL '2 days 3 hours',NULL,NULL
  )->>'status', 'scheduled', 'a schedule update can omit notes when the actor lacks note-field access');
SELECT is(
  (SELECT notes FROM public.ppdb_interview_appointments WHERE candidate_id='c7300000-0000-4000-8000-000000000101' AND status='scheduled'),
  'Wawancara ulang', 'an omitted notes field preserves the existing private notes');
SELECT is((SELECT count(*)::int FROM public.ppdb_interview_appointment_events WHERE tenant_id='c7300000-0000-4000-8000-000000000001' AND event_type='rescheduled'), 2, 'each meaningful reschedule appends an audit event');
SELECT throws_ok(
  $$SELECT public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','schedule',
    'c7300000-0000-4000-8000-000000000102','c7300000-0000-4000-8000-000000000301',
    now() + INTERVAL '2 days 2 hours 30 minutes',now() + INTERVAL '2 days 3 hours 30 minutes','Bentrok',NULL)$$,
  '23505','Jadwal pewawancara bertabrakan dengan jadwal lain','overlapping schedules for one interviewer are rejected');
SELECT throws_ok(
  $$SELECT public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','schedule',
    'c7300000-0000-4000-8000-000000000103','c7300000-0000-4000-8000-000000000301',
    now() + INTERVAL '3 days',now() + INTERVAL '3 days 1 hour','Tahap belum wawancara',NULL)$$,
  '23514','Jadwal hanya dapat dibuat untuk calon pada tahap wawancara','candidates outside the interview stage are rejected');
SELECT throws_ok(
  $$SELECT public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','schedule',
    'c7300000-0000-4000-8000-000000000102','c7300000-0000-4000-8000-000000000302',
    now() + INTERVAL '3 days',now() + INTERVAL '3 days 1 hour','Pegawai nonaktif',NULL)$$,
  'P0002','Pewawancara aktif tidak ditemukan pada tenant ini','inactive employees cannot be assigned');
SELECT throws_ok(
  $$SELECT public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','schedule',
    'c7300000-0000-4000-8000-000000000201','c7300000-0000-4000-8000-000000000301',
    now() + INTERVAL '3 days',now() + INTERVAL '3 days 1 hour','Lintas tenant',NULL)$$,
  'P0002','Calon santri tidak ditemukan pada tenant ini','candidates from another tenant cannot be scheduled');
SELECT throws_ok(
  $$SELECT public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','schedule',
    'c7300000-0000-4000-8000-000000000102','c7300000-0000-4000-8000-000000000303',
    now() + INTERVAL '3 days',now() + INTERVAL '3 days 1 hour','Pewawancara tenant lain',NULL)$$,
  'P0002','Pewawancara aktif tidak ditemukan pada tenant ini','employees from another tenant cannot be assigned');
SELECT throws_ok(
  $$SELECT public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000012','schedule',
    'c7300000-0000-4000-8000-000000000102','c7300000-0000-4000-8000-000000000301',
    now() + INTERVAL '3 days',now() + INTERVAL '3 days 1 hour','Akses PPDB nonaktif',NULL)$$,
  '42501','Admin PPDB aktif pada tenant diperlukan','Admin without PPDB access is rejected');
SELECT throws_ok(
  $$SELECT public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000013','schedule',
    'c7300000-0000-4000-8000-000000000102','c7300000-0000-4000-8000-000000000301',
    now() + INTERVAL '3 days',now() + INTERVAL '3 days 1 hour','Role wali',NULL)$$,
  '42501','Admin PPDB aktif pada tenant diperlukan','non-Admin roles cannot use the management RPC');
SELECT throws_ok(
  $$SELECT public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','schedule',
    'c7300000-0000-4000-8000-000000000102','c7300000-0000-4000-8000-000000000301',
    now() + INTERVAL '3 days',now() + INTERVAL '3 days 9 hours 1 second','Terlalu lama',NULL)$$,
  '22023','Waktu, calon santri, pewawancara, atau catatan jadwal tidak valid','appointment duration is capped at eight hours');

SELECT is(
  public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','cancel',
    NULL,NULL,NULL,NULL,'',
    (SELECT id FROM public.ppdb_interview_appointments WHERE candidate_id='c7300000-0000-4000-8000-000000000101')
  )->>'status', 'cancelled', 'cancellation closes the scheduled appointment');
SELECT is((SELECT count(*)::int FROM public.ppdb_interview_appointment_events WHERE candidate_id='c7300000-0000-4000-8000-000000000101' AND event_type='cancelled'), 1, 'cancellation appends an audit event');
SELECT is(
  public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','cancel',
    NULL,NULL,NULL,NULL,'',
    (SELECT id FROM public.ppdb_interview_appointments WHERE candidate_id='c7300000-0000-4000-8000-000000000101')
  )->>'alreadyApplied', 'true', 'repeating cancellation is idempotent');
SELECT is(
  public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','schedule',
    'c7300000-0000-4000-8000-000000000101','c7300000-0000-4000-8000-000000000301',
    now() + INTERVAL '3 days',now() + INTERVAL '3 days 1 hour','Jadwal lanjutan',NULL
  )->>'status', 'scheduled', 'a cancelled appointment can be replaced by a new scheduled appointment');
SELECT throws_ok(
  $$SELECT public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','complete',
    NULL,NULL,NULL,NULL,'',
    (SELECT id FROM public.ppdb_interview_appointments WHERE candidate_id='c7300000-0000-4000-8000-000000000101' AND status='scheduled')
  )$$,
  '23514','Jadwal yang belum dimulai belum dapat ditandai selesai','future appointments cannot be marked complete');
UPDATE public.ppdb_interview_appointments
SET starts_at = now() - INTERVAL '1 minute', ends_at = now() + INTERVAL '1 hour'
WHERE candidate_id='c7300000-0000-4000-8000-000000000101' AND status='scheduled';
SELECT is(
  public.manage_admin_ppdb_interview_appointment(
    'c7300000-0000-4000-8000-000000000001','c7300000-0000-4000-8000-000000000011','complete',
    NULL,NULL,NULL,NULL,'',
    (SELECT id FROM public.ppdb_interview_appointments WHERE candidate_id='c7300000-0000-4000-8000-000000000101' AND status='scheduled')
  )->>'status', 'completed', 'past appointments can be completed');
SELECT is((SELECT count(*)::int FROM public.ppdb_interview_appointment_events WHERE candidate_id='c7300000-0000-4000-8000-000000000101'), 6, 'schedule, reschedules, cancel, replacement, and completion remain in audit history');
SELECT is((SELECT status FROM public.ppdb_interview_appointments WHERE candidate_id='c7300000-0000-4000-8000-000000000101' AND status='completed'), 'completed', 'completed appointment status is persisted');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
