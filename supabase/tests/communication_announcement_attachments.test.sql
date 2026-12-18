BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(7);
SELECT ok((SELECT NOT public FROM storage.buckets WHERE id='erp4-private-announcement-attachments'),'bucket private');
SELECT ok((SELECT file_size_limit=3145728 FROM storage.buckets WHERE id='erp4-private-announcement-attachments'),'size limit');
INSERT INTO public.tenants(id,slug,name,status,time_zone) VALUES
 ('d2910000-0000-4000-8000-000000000001','attachment-test','Uji lampiran','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('d2910000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','attachment@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('d2910000-0000-4000-8000-000000000011','d2910000-0000-4000-8000-000000000001','attachment@test.invalid','Admin Uji','admin','active');
INSERT INTO public.communication_announcements(id,tenant_id,title,body,target_audience,status,scheduled_at,created_by_user_id,
 delivery_managed,recurrence_interval,recurrence_remaining,attachment_path,attachment_name,attachment_sha256,attachment_size) VALUES
 ('d2910000-0000-4000-8000-000000000021','d2910000-0000-4000-8000-000000000001','Uji','Isi','Semua Santri','scheduled',now()-interval '1 minute',
  'd2910000-0000-4000-8000-000000000011',true,'daily',1,
  'd2910000-0000-4000-8000-000000000001/d2910000-0000-4000-8000-000000000031/'||repeat('a',64)||'.pdf','uji.pdf',repeat('a',64),100);
SELECT is((SELECT attachment_size FROM public.communication_announcements WHERE id='d2910000-0000-4000-8000-000000000021'),100,'attachment recorded');
UPDATE public.communication_announcements SET status='sent',delivery_managed=false WHERE id='d2910000-0000-4000-8000-000000000021';
SELECT ok((SELECT attachment_path IS NOT NULL AND attachment_name='uji.pdf' FROM public.communication_announcements WHERE recurrence_root_id='d2910000-0000-4000-8000-000000000021'),'recurrence inherits attachment');
SELECT throws_ok($$UPDATE public.communication_announcements SET attachment_path='another-tenant/file.pdf' WHERE id='d2910000-0000-4000-8000-000000000021'$$,'23514',NULL,'reject foreign path');
SELECT throws_ok($$UPDATE public.communication_announcements SET attachment_size=3145729 WHERE id='d2910000-0000-4000-8000-000000000021'$$,'23514',NULL,'reject oversized metadata');
SELECT ok(NOT has_table_privilege('authenticated','public.communication_announcements','UPDATE'),'clients cannot change attachments');
SELECT * FROM finish();
ROLLBACK;
