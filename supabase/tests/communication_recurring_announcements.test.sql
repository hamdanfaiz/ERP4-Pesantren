BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(8);
INSERT INTO public.tenants(id,slug,name,status,time_zone) VALUES
 ('d2900000-0000-4000-8000-000000000001','recurrence-test','Uji pengulangan','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('d2900000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','recurrence@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('d2900000-0000-4000-8000-000000000011','d2900000-0000-4000-8000-000000000001','recurrence@test.invalid','Admin Uji','admin','active');
INSERT INTO public.communication_announcements(id,tenant_id,title,body,target_audience,status,scheduled_at,created_by_user_id,
 delivery_managed,recurrence_interval,recurrence_remaining) VALUES
 ('d2900000-0000-4000-8000-000000000021','d2900000-0000-4000-8000-000000000001','Jadwal berulang','Isi','Semua Santri',
  'scheduled',now()-interval '1 minute','d2900000-0000-4000-8000-000000000011',true,'daily',2);
UPDATE public.communication_announcements SET status='sent',delivery_managed=false
 WHERE id='d2900000-0000-4000-8000-000000000021';
SELECT is((SELECT count(*)::int FROM public.communication_announcements WHERE recurrence_root_id='d2900000-0000-4000-8000-000000000021'),1,'one next occurrence');
SELECT is((SELECT recurrence_remaining::int FROM public.communication_announcements WHERE recurrence_root_id='d2900000-0000-4000-8000-000000000021'),1,'remaining decremented');
SELECT ok((SELECT scheduled_at>now() AND recurrence_index=1 AND delivery_managed FROM public.communication_announcements
 WHERE recurrence_root_id='d2900000-0000-4000-8000-000000000021'),'next occurrence scheduled');
UPDATE public.communication_announcements SET status='sent' WHERE id='d2900000-0000-4000-8000-000000000021';
SELECT is((SELECT count(*)::int FROM public.communication_announcements WHERE recurrence_root_id='d2900000-0000-4000-8000-000000000021'),1,'repeated update does not duplicate');
UPDATE public.communication_announcements SET status='draft',delivery_managed=false WHERE recurrence_root_id='d2900000-0000-4000-8000-000000000021';
SELECT is((SELECT count(*)::int FROM public.communication_announcements WHERE recurrence_root_id='d2900000-0000-4000-8000-000000000021'),1,'cancellation stops recurrence');
INSERT INTO public.communication_announcements(id,tenant_id,title,body,target_audience,status,scheduled_at,created_by_user_id,
 delivery_managed,recurrence_interval,recurrence_remaining) VALUES
 ('d2900000-0000-4000-8000-000000000022','d2900000-0000-4000-8000-000000000001','Jadwal tertunda','Isi','Semua Santri',
  'scheduled',now()-interval '36 hours','d2900000-0000-4000-8000-000000000011',true,'daily',2);
UPDATE public.communication_announcements SET status='sent',delivery_managed=false WHERE id='d2900000-0000-4000-8000-000000000022';
SELECT is((SELECT recurrence_index::int FROM public.communication_announcements WHERE recurrence_root_id='d2900000-0000-4000-8000-000000000022'),2,'missed slot skipped');
SELECT is((SELECT recurrence_remaining::int FROM public.communication_announcements WHERE recurrence_root_id='d2900000-0000-4000-8000-000000000022'),0,'last slot has no remaining occurrences');
SELECT ok(NOT has_table_privilege('authenticated','public.communication_announcements','UPDATE'),'client cannot publish directly');
SELECT * FROM finish();
ROLLBACK;
