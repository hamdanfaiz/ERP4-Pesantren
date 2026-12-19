BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('f3100000-0000-4000-8000-000000000001','ticket-replay-test','Uji tiket','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('f3100000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ticket-one@test.invalid','',now(),'{}','{}',now(),now()),
 ('f3100000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ticket-two@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('f3100000-0000-4000-8000-000000000011','f3100000-0000-4000-8000-000000000001','ticket-one@test.invalid','Admin Satu','admin','active'),
 ('f3100000-0000-4000-8000-000000000012','f3100000-0000-4000-8000-000000000001','ticket-two@test.invalid','Admin Dua','admin','active');
CREATE TEMP TABLE ticket_replay_result AS SELECT public.create_communication_ticket(
 'f3100000-0000-4000-8000-000000000001','f3100000-0000-4000-8000-000000000011',
 'Koneksi','Teknis','Uraian','Admin Satu','f3100000-0000-4000-8000-000000000021') AS result;
SELECT is((SELECT result->>'alreadyApplied' FROM ticket_replay_result),'false','first request creates ticket');
SELECT is(public.create_communication_ticket(
 'f3100000-0000-4000-8000-000000000001','f3100000-0000-4000-8000-000000000011',
 'Koneksi','Teknis','Uraian','Admin Satu','f3100000-0000-4000-8000-000000000021')->>'id',
 (SELECT result->>'id' FROM ticket_replay_result),'replay returns same ticket');
SELECT throws_ok($$SELECT public.create_communication_ticket(
 'f3100000-0000-4000-8000-000000000001','f3100000-0000-4000-8000-000000000011',
 'Koneksi','Teknis','Berubah','Admin Satu','f3100000-0000-4000-8000-000000000021')$$,'23505',NULL,'changed payload rejected');
SELECT throws_ok($$SELECT public.create_communication_ticket(
 'f3100000-0000-4000-8000-000000000001','f3100000-0000-4000-8000-000000000012',
 'Koneksi','Teknis','Uraian','Admin Dua','f3100000-0000-4000-8000-000000000021')$$,'23505',NULL,'different actor rejected');
SELECT is((SELECT count(*)::int FROM public.communication_tickets WHERE tenant_id='f3100000-0000-4000-8000-000000000001'),1,'one ticket');
SELECT is((SELECT count(*)::int FROM public.communication_ticket_events WHERE tenant_id='f3100000-0000-4000-8000-000000000001'),1,'one event');
SELECT * FROM finish();
ROLLBACK;
