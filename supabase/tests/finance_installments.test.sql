BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('e5220000-0000-4000-8000-000000000009','installment-test','Cicilan Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e5220000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','installment@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('e5220000-0000-4000-8000-000000000009','e5220000-0000-4000-8000-000000000011','installment@test.invalid','Admin Uji','admin','active');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id) VALUES
 ('e5220000-0000-4000-8000-000000000009','academic_grade_level','INSTALLMENT_TEST','VII','Jenjang uji','active','07',
 'e5220000-0000-4000-8000-000000000011','e5220000-0000-4000-8000-000000000011');
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('e5220000-0000-4000-8000-000000000101','e5220000-0000-4000-8000-000000000009','INS-001','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('e5220000-0000-4000-8000-000000000201','e5220000-0000-4000-8000-000000000009','e5220000-0000-4000-8000-000000000101','9190000002','Santri Uji','L','VII',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'active');
CREATE FUNCTION pg_temp.expect_error(expected text, statement text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected error %',expected;
END $$;
DO $$
DECLARE t uuid:='e5220000-0000-4000-8000-000000000009'; a uuid:='e5220000-0000-4000-8000-000000000011';
 s uuid:='e5220000-0000-4000-8000-000000000201'; req uuid:=gen_random_uuid(); payload jsonb; changed jsonb; result jsonb;
BEGIN
 payload:=jsonb_build_array(
   jsonb_build_object('studentId',s,'feeType','SPP Bulanan','period','Semester · Cicilan 1/2','amount',500,'dueDate',current_date+10),
   jsonb_build_object('studentId',s,'feeType','SPP Bulanan','period','Semester · Cicilan 2/2','amount',501,'dueDate',current_date+20));
 result:=public.create_tenant_finance_installment_bills(t,a,'admin',payload,req);
 IF (result->>'created')::int<>2 OR (SELECT count(*) FROM public.finance_bills WHERE tenant_id=t)<>2 THEN RAISE EXCEPTION 'Creation failed'; END IF;
 IF public.create_tenant_finance_installment_bills(t,a,'admin',payload,req) IS DISTINCT FROM result THEN RAISE EXCEPTION 'Retry failed'; END IF;
 changed:=jsonb_build_array(
   jsonb_build_object('studentId',s,'feeType','SPP Bulanan','period','Baru','amount',100,'dueDate',current_date+5),
   jsonb_build_object('studentId',s,'feeType','SPP Bulanan','period','Semester · Cicilan 1/2','amount',999,'dueDate',current_date+10));
 PERFORM pg_temp.expect_error('23505',format('SELECT public.create_tenant_finance_installment_bills(%L,%L,%L,%L::jsonb,gen_random_uuid())',t,a,'admin',changed));
 IF EXISTS(SELECT 1 FROM public.finance_bills WHERE tenant_id=t AND period='Baru') THEN RAISE EXCEPTION 'Partial write'; END IF;
 PERFORM pg_temp.expect_error('23514',format('SELECT public.create_tenant_finance_installment_bills(%L,%L,%L,%L::jsonb,gen_random_uuid())',
   t,a,'admin',jsonb_build_array((payload->0)||'{"paymentType":"tuition","period":"SPP tanpa unit 1"}'::jsonb,
   (payload->1)||'{"paymentType":"tuition","period":"SPP tanpa unit 2"}'::jsonb)));
 PERFORM pg_temp.expect_error('42501',format('SELECT public.create_tenant_finance_installment_bills(%L,gen_random_uuid(),%L,%L::jsonb,gen_random_uuid())',t,'admin',payload));
 PERFORM pg_temp.expect_error('22023',format('SELECT public.create_tenant_finance_installment_bills(%L,%L,%L,%L::jsonb,gen_random_uuid())',t,a,'admin',jsonb_build_array(payload->0,payload->0)));
END $$;
SELECT ok(true,'Penerbitan cicilan atomik, idempoten, dan terbatas pada Admin tenant');
SELECT * FROM finish(true);
ROLLBACK;
