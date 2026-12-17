-- Synthetic scheduling checks. All writes roll back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(7);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('d1900000-0000-4000-8000-000000000001','schedule-test','Schedule Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('d1900000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','schedule-test@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('d1900000-0000-4000-8000-000000000011','d1900000-0000-4000-8000-000000000001','schedule-test@test.invalid','Admin Uji','admin','active');
INSERT INTO public.communication_announcements(tenant_id,title,body,target_audience,status,scheduled_at,created_by_user_id)
 VALUES ('d1900000-0000-4000-8000-000000000001','Jadwal lama','Isi','Semua Santri','scheduled',now()-interval '1 minute','d1900000-0000-4000-8000-000000000011');
SELECT is((SELECT delivery_managed FROM public.communication_announcements WHERE title='Jadwal lama' AND tenant_id='d1900000-0000-4000-8000-000000000001'),false,'historical schedules are unmanaged');
INSERT INTO public.communication_announcements(tenant_id,title,body,target_audience,status,scheduled_at,created_by_user_id,delivery_managed,client_request_id)
 VALUES ('d1900000-0000-4000-8000-000000000001','Jadwal baru','Isi','Semua Santri','scheduled',now()-interval '1 minute','d1900000-0000-4000-8000-000000000011',true,'d1900000-0000-4000-8000-000000000021');
SELECT is((SELECT count(*)::int FROM public.communication_announcements WHERE tenant_id='d1900000-0000-4000-8000-000000000001' AND status='scheduled' AND delivery_managed AND scheduled_at<=now()),1,'only managed due schedules selected');
SELECT throws_ok($$INSERT INTO public.communication_announcements(tenant_id,title,body,target_audience,status,created_by_user_id,client_request_id)
 VALUES ('d1900000-0000-4000-8000-000000000001','Duplikat','Isi','Semua Santri','sent','d1900000-0000-4000-8000-000000000011','d1900000-0000-4000-8000-000000000021')$$,'23505',NULL,'request id unique within tenant');
SELECT throws_ok($$INSERT INTO public.communication_announcements(tenant_id,title,body,target_audience,status,created_by_user_id)
 VALUES ('d1900000-0000-4000-8000-000000000001','Tanpa waktu','Isi','Semua Santri','scheduled','d1900000-0000-4000-8000-000000000011')$$,'23514',NULL,'scheduled time required');
SELECT ok(EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='communication_announcement_due_managed'),'due index exists');
SELECT ok(NOT has_table_privilege('authenticated','public.communication_announcements','UPDATE'),'client cannot dispatch directly');
UPDATE public.communication_announcements SET status='sent',delivery_managed=false
 WHERE tenant_id='d1900000-0000-4000-8000-000000000001' AND title='Jadwal baru' AND status='scheduled' AND delivery_managed;
SELECT is((SELECT count(*)::int FROM public.communication_announcements WHERE tenant_id='d1900000-0000-4000-8000-000000000001' AND status='scheduled' AND delivery_managed),0,'dispatched schedule is no longer due');
SELECT * FROM finish();
ROLLBACK;
