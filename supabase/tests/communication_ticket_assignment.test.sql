BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
SELECT has_column('public','communication_tickets','assigned_to_user_id','tickets have a tenant-scoped assignee column');
SELECT has_index('public','communication_tickets','communication_tickets_tenant_assignee_idx','assigned ticket reads have an index');
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('f3200000-0000-4000-8000-000000000001','ticket-assignment-test','Uji penugasan tiket','active'),
 ('f3200000-0000-4000-8000-000000000002','ticket-assignment-other','Tenant lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('f3200000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ticket-assignment-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('f3200000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ticket-assignment-ustadz@test.invalid','',now(),'{}','{}',now(),now()),
 ('f3200000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ticket-assignment-other-staff@test.invalid','',now(),'{}','{}',now(),now()),
 ('f3200000-0000-4000-8000-000000000014','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ticket-assignment-foreign@test.invalid','',now(),'{}','{}',now(),now()),
 ('f3200000-0000-4000-8000-000000000015','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ticket-assignment-employee@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('f3200000-0000-4000-8000-000000000011','f3200000-0000-4000-8000-000000000001','ticket-assignment-admin@test.invalid','Admin Uji','admin','active'),
 ('f3200000-0000-4000-8000-000000000012','f3200000-0000-4000-8000-000000000001','ticket-assignment-ustadz@test.invalid','Ustadz Uji','ustadz','active'),
 ('f3200000-0000-4000-8000-000000000013','f3200000-0000-4000-8000-000000000001','ticket-assignment-other-staff@test.invalid','Ustadz Lain','ustadz','active'),
 ('f3200000-0000-4000-8000-000000000014','f3200000-0000-4000-8000-000000000002','ticket-assignment-foreign@test.invalid','Ustadz Tenant Lain','ustadz','active'),
 ('f3200000-0000-4000-8000-000000000015','f3200000-0000-4000-8000-000000000001','ticket-assignment-employee@test.invalid','Pegawai Uji','pegawai','active');
UPDATE public.profiles SET module_permissions='{"communication":true}'::jsonb
WHERE user_id='f3200000-0000-4000-8000-000000000015';
SELECT set_config('request.jwt.claim.sub','f3200000-0000-4000-8000-000000000015',true);
SELECT ok(private.has_module_access('communication'),'explicit Pegawai module grant includes Helpdesk in the database role ceiling');
SELECT set_config('request.jwt.claim.sub','',true);
SELECT ok(NOT has_table_privilege('authenticated','public.communication_tickets','SELECT'),
 'Helpdesk table remains unavailable to direct authenticated database reads');

CREATE TEMP TABLE assignment_ticket AS
SELECT (public.create_communication_ticket(
 'f3200000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000011',
 'Permintaan bantuan','Teknis','Uraian uji','Admin Uji','f3200000-0000-4000-8000-000000000021')->>'id')::uuid AS id;
SELECT is((SELECT assigned_to_user_id FROM public.communication_tickets WHERE id=(SELECT id FROM assignment_ticket)),NULL::uuid,'new tickets start unassigned');
SELECT throws_ok($$SELECT public.transition_communication_ticket(
 'f3200000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000013',
 (SELECT id FROM assignment_ticket),'in_progress','f3200000-0000-4000-8000-000000000022')$$,
 '42501',NULL,'unassigned staff cannot transition a ticket');

SELECT is(public.assign_communication_ticket(
 'f3200000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000011',
 (SELECT id FROM assignment_ticket),'f3200000-0000-4000-8000-000000000012','f3200000-0000-4000-8000-000000000023')->>'alreadyApplied',
 'false','admin assigns a same-tenant active responder');
SELECT is(public.assign_communication_ticket(
 'f3200000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000011',
 (SELECT id FROM assignment_ticket),'f3200000-0000-4000-8000-000000000012','f3200000-0000-4000-8000-000000000023')->>'alreadyApplied',
 'true','assignment replay is idempotent');
SELECT is((SELECT assigned_to_user_id FROM public.communication_tickets WHERE id=(SELECT id FROM assignment_ticket)),
 'f3200000-0000-4000-8000-000000000012'::uuid,'assignee is stored on the ticket');
SELECT throws_ok($$SELECT public.assign_communication_ticket(
 'f3200000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000011',
 (SELECT id FROM assignment_ticket),'f3200000-0000-4000-8000-000000000014','f3200000-0000-4000-8000-000000000024')$$,
 '42501',NULL,'cross-tenant assignee is rejected');
SELECT throws_ok($$SELECT public.assign_communication_ticket(
 'f3200000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000012',
 (SELECT id FROM assignment_ticket),NULL,'f3200000-0000-4000-8000-000000000025')$$,
 '42501',NULL,'non-admin cannot change assignment');
SELECT throws_ok($$SELECT public.assign_communication_ticket(
 'f3200000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000011',
 (SELECT id FROM assignment_ticket),'f3200000-0000-4000-8000-000000000013','f3200000-0000-4000-8000-000000000023')$$,
 '23505',NULL,'assignment request key cannot be reused for a different assignee');

SELECT is(public.transition_communication_ticket(
 'f3200000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000012',
 (SELECT id FROM assignment_ticket),'in_progress','f3200000-0000-4000-8000-000000000026')->>'status',
 'in_progress','assigned responder can begin ticket work');
SELECT is(public.transition_communication_ticket(
 'f3200000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000012',
 (SELECT id FROM assignment_ticket),'in_progress','f3200000-0000-4000-8000-000000000026')->>'alreadyApplied',
 'true','assigned responder replay is idempotent');
SELECT is(public.transition_communication_ticket(
 'f3200000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000011',
 (SELECT id FROM assignment_ticket),'resolved','f3200000-0000-4000-8000-000000000027')->>'status',
 'resolved','admin can oversee assigned ticket');
SELECT is(public.assign_communication_ticket(
 'f3200000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000011',
 (SELECT id FROM assignment_ticket),NULL,'f3200000-0000-4000-8000-000000000028')->>'assignedToUserId',
  NULL::text,'admin can unassign ticket while preserving history');
SELECT is(public.transition_communication_ticket(
 'f3200000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000011',
 (SELECT id FROM assignment_ticket),'closed','f3200000-0000-4000-8000-000000000029')->>'status',
 'closed','admin can close the ticket after unassignment');
SELECT throws_ok($$SELECT public.assign_communication_ticket(
 'f3200000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000011',
 (SELECT id FROM assignment_ticket),'f3200000-0000-4000-8000-000000000012','f3200000-0000-4000-8000-000000000030')$$,
 '22023',NULL,'closed ticket cannot be reassigned');
SELECT is((SELECT count(*)::int FROM public.communication_ticket_events
 WHERE ticket_id=(SELECT id FROM assignment_ticket) AND event_type='assigned'),2,
 'assignment and unassignment remain in the audit trail');
SELECT ok(NOT has_function_privilege('anon','public.assign_communication_ticket(uuid,uuid,uuid,uuid,uuid)','EXECUTE'),
 'anon cannot assign tickets directly');
SELECT ok(NOT has_function_privilege('authenticated','public.assign_communication_ticket(uuid,uuid,uuid,uuid,uuid)','EXECUTE'),
 'authenticated cannot assign tickets directly');
SELECT * FROM finish();
ROLLBACK;
