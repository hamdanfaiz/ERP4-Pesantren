BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(12);
INSERT INTO public.tenants(id,slug,name,status,time_zone) VALUES
 ('d2990000-0000-4000-8000-000000000001','email-test','Uji email','active','Asia/Jakarta'),
 ('d2990000-0000-4000-8000-000000000002','email-other','Uji lain','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('d2990000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','email-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('d2990000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','email-teacher@test.invalid','',now(),'{}','{}',now(),now()),
 ('d2990000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','email-other@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('d2990000-0000-4000-8000-000000000011','d2990000-0000-4000-8000-000000000001','email-admin@test.invalid','Admin','admin','active'),
 ('d2990000-0000-4000-8000-000000000012','d2990000-0000-4000-8000-000000000001','email-teacher@test.invalid','Ustadz','ustadz','active'),
 ('d2990000-0000-4000-8000-000000000013','d2990000-0000-4000-8000-000000000002','email-other@test.invalid','Ustadz lain','ustadz','active');
INSERT INTO public.communication_announcements(id,tenant_id,title,body,target_audience,status,created_by_user_id,email_notify)
 VALUES ('d2990000-0000-4000-8000-000000000021','d2990000-0000-4000-8000-000000000001','Uji','Isi','Guru & Musyrif','sent','d2990000-0000-4000-8000-000000000011',true),
 ('d2990000-0000-4000-8000-000000000022','d2990000-0000-4000-8000-000000000001','Tanpa email','Isi','Guru & Musyrif','sent','d2990000-0000-4000-8000-000000000011',false);
SELECT is((SELECT count(*)::int FROM public.communication_email_jobs WHERE announcement_id='d2990000-0000-4000-8000-000000000021'),1,'only tenant audience queued');
SELECT is((SELECT count(*)::int FROM public.communication_email_jobs WHERE announcement_id='d2990000-0000-4000-8000-000000000022'),0,'no email without opt in');
SELECT is(public.claim_communication_email(ARRAY['d2990000-0000-4000-8000-000000000002'::uuid]),NULL::jsonb,'allowlist isolates tenants');
CREATE TEMP TABLE email_claim AS SELECT public.claim_communication_email(ARRAY['d2990000-0000-4000-8000-000000000001'::uuid]) AS job;
SELECT is((SELECT job->>'email' FROM email_claim),'email-teacher@test.invalid','confirmed recipient resolved');
SELECT is(public.claim_communication_email(ARRAY['d2990000-0000-4000-8000-000000000001'::uuid]),NULL::jsonb,'lease prevents concurrent claim');
SELECT ok((SELECT public.finish_communication_email((job->>'id')::uuid,(job->>'lease')::uuid,'sent','test-provider') FROM email_claim),'finish matching lease');
SELECT ok(NOT has_function_privilege('authenticated','public.claim_communication_email(uuid[])','EXECUTE'),'client cannot claim');
SELECT ok(NOT has_table_privilege('authenticated','public.communication_email_jobs','SELECT'),'client cannot read queue');
INSERT INTO public.communication_announcements(id,tenant_id,title,body,target_audience,status,scheduled_at,created_by_user_id,
  delivery_managed,recurrence_interval,recurrence_remaining,email_notify) VALUES
 ('d2990000-0000-4000-8000-000000000023','d2990000-0000-4000-8000-000000000001','Terjadwal','Isi','Guru & Musyrif',
  'scheduled',now()-interval '1 minute','d2990000-0000-4000-8000-000000000011',true,'daily',1,true);
SELECT is((SELECT count(*)::int FROM public.communication_email_jobs WHERE announcement_id='d2990000-0000-4000-8000-000000000023'),0,'scheduled does not queue early');
UPDATE public.communication_announcements SET status='sent',delivery_managed=false WHERE id='d2990000-0000-4000-8000-000000000023';
SELECT ok((SELECT email_notify FROM public.communication_announcements WHERE recurrence_root_id='d2990000-0000-4000-8000-000000000023'),'recurrence inherits opt in');
SELECT is((SELECT count(*)::int FROM public.communication_email_jobs WHERE announcement_id='d2990000-0000-4000-8000-000000000023'),1,'publication queues once');
UPDATE public.profiles SET status='suspended' WHERE user_id='d2990000-0000-4000-8000-000000000012';
SELECT is(public.claim_communication_email(ARRAY['d2990000-0000-4000-8000-000000000001'::uuid]),NULL::jsonb,'removed recipient not delivered');
-- Also assert critical checks when this script is executed inside a rollback-only rehearsal.
DO $$ BEGIN
 IF (SELECT count(*) FROM public.communication_email_jobs WHERE status='sent' AND provider_id='test-provider')<>1 THEN
   RAISE EXCEPTION 'Hasil antrean tidak sesuai';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM public.communication_email_jobs WHERE announcement_id='d2990000-0000-4000-8000-000000000023' AND status='cancelled') THEN
   RAISE EXCEPTION 'Penerima yang tidak aktif masih dapat dikirim';
 END IF;
END $$;
SELECT * FROM finish();
ROLLBACK;
