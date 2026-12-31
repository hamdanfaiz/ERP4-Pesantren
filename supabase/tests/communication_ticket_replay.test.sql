BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('f3100000-0000-4000-8000-000000000001','ticket-replay-test','Uji tiket','active'),
 ('f3100000-0000-4000-8000-000000000002','ticket-replay-other-tenant','Tenant lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('f3100000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ticket-one@test.invalid','',now(),'{}','{}',now(),now()),
 ('f3100000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ticket-two@test.invalid','',now(),'{}','{}',now(),now()),
 ('f3100000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ticket-student@test.invalid','',now(),'{}','{}',now(),now()),
 ('f3100000-0000-4000-8000-000000000014','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ticket-other-tenant@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('f3100000-0000-4000-8000-000000000011','f3100000-0000-4000-8000-000000000001','ticket-one@test.invalid','Admin Satu','admin','active'),
 ('f3100000-0000-4000-8000-000000000012','f3100000-0000-4000-8000-000000000001','ticket-two@test.invalid','Admin Dua','admin','active'),
 ('f3100000-0000-4000-8000-000000000013','f3100000-0000-4000-8000-000000000001','ticket-student@test.invalid','Santri Uji','santri','active'),
 ('f3100000-0000-4000-8000-000000000014','f3100000-0000-4000-8000-000000000002','ticket-other-tenant@test.invalid','Admin Tenant Lain','admin','active');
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
CREATE TEMP TABLE ticket_transition_result AS SELECT public.transition_communication_ticket(
 'f3100000-0000-4000-8000-000000000001','f3100000-0000-4000-8000-000000000011',
 (SELECT (result->>'id')::uuid FROM ticket_replay_result),'in_progress','f3100000-0000-4000-8000-000000000022') AS result;
SELECT is((SELECT result->>'status' FROM ticket_transition_result),'in_progress','first transition updates ticket');
SELECT is((SELECT result->>'alreadyApplied' FROM ticket_transition_result),'false','first transition is applied once');
SELECT is(public.transition_communication_ticket(
 'f3100000-0000-4000-8000-000000000001','f3100000-0000-4000-8000-000000000011',
 (SELECT (result->>'id')::uuid FROM ticket_replay_result),'in_progress','f3100000-0000-4000-8000-000000000022')->>'alreadyApplied',
 'true','identical transition replay is idempotent');
SELECT throws_ok($$SELECT public.transition_communication_ticket(
 'f3100000-0000-4000-8000-000000000001','f3100000-0000-4000-8000-000000000011',
 (SELECT (result->>'id')::uuid FROM ticket_replay_result),'resolved','f3100000-0000-4000-8000-000000000022')$$,
 '23505',NULL,'reused transition request with a different target is rejected');
SELECT throws_ok($$SELECT public.transition_communication_ticket(
 'f3100000-0000-4000-8000-000000000001','f3100000-0000-4000-8000-000000000012',
 (SELECT (result->>'id')::uuid FROM ticket_replay_result),'in_progress','f3100000-0000-4000-8000-000000000022')$$,
 '23505',NULL,'transition replay from a different actor is rejected');
SELECT throws_ok($$SELECT public.transition_communication_ticket(
 'f3100000-0000-4000-8000-000000000001','f3100000-0000-4000-8000-000000000013',
 (SELECT (result->>'id')::uuid FROM ticket_replay_result),'resolved','f3100000-0000-4000-8000-000000000023')$$,
 '42501',NULL,'non-admin cannot transition a ticket');
SELECT throws_ok($$SELECT public.transition_communication_ticket(
 'f3100000-0000-4000-8000-000000000002','f3100000-0000-4000-8000-000000000014',
 (SELECT (result->>'id')::uuid FROM ticket_replay_result),'resolved','f3100000-0000-4000-8000-000000000024')$$,
 'P0002',NULL,'ticket cannot be transitioned through another tenant');
SELECT is(public.transition_communication_ticket(
 'f3100000-0000-4000-8000-000000000001','f3100000-0000-4000-8000-000000000011',
 (SELECT (result->>'id')::uuid FROM ticket_replay_result),'resolved','f3100000-0000-4000-8000-000000000025')->>'status',
 'resolved','ticket can be resolved');
SELECT is(public.transition_communication_ticket(
 'f3100000-0000-4000-8000-000000000001','f3100000-0000-4000-8000-000000000011',
 (SELECT (result->>'id')::uuid FROM ticket_replay_result),'closed','f3100000-0000-4000-8000-000000000026')->>'status',
 'closed','ticket can be closed');
SELECT throws_ok($$SELECT public.transition_communication_ticket(
 'f3100000-0000-4000-8000-000000000001','f3100000-0000-4000-8000-000000000011',
 (SELECT (result->>'id')::uuid FROM ticket_replay_result),'in_progress','f3100000-0000-4000-8000-000000000027')$$,
 '22023',NULL,'closed ticket cannot move backwards');
SELECT is((SELECT status FROM public.communication_tickets WHERE id=(SELECT (result->>'id')::uuid FROM ticket_replay_result)),'closed','final ticket status persisted');
SELECT ok((SELECT resolved_at IS NOT NULL FROM public.communication_tickets WHERE id=(SELECT (result->>'id')::uuid FROM ticket_replay_result)),'resolved timestamp retained after close');
SELECT is((SELECT count(*)::int FROM public.communication_tickets WHERE tenant_id='f3100000-0000-4000-8000-000000000001'),1,'one ticket');
SELECT is((SELECT count(*)::int FROM public.communication_ticket_events WHERE tenant_id='f3100000-0000-4000-8000-000000000001'),4,'only successful requests create events');
SELECT * FROM finish();
ROLLBACK;

