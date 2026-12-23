BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(4);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('b8700000-0000-4000-8000-000000000001','donation-page-test','Uji','active'),
 ('b8700000-0000-4000-8000-000000000002','donation-page-other','Lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('b8700000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000',
 'authenticated','authenticated','page-'||n||'@example.invalid','',now(),'{}','{}',now(),now()
 FROM unnest(ARRAY['000000000011','000000000021']) n;
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('b8700000-0000-4000-8000-000000000001','b8700000-0000-4000-8000-000000000011','page-000000000011@example.invalid','Uji','admin','active'),
 ('b8700000-0000-4000-8000-000000000002','b8700000-0000-4000-8000-000000000021','page-000000000021@example.invalid','Lain','admin','active');
DO $$
DECLARE t uuid:='b8700000-0000-4000-8000-000000000001'; a uuid:='b8700000-0000-4000-8000-000000000011';
 e uuid; c uuid; first_page jsonb; second_page jsonb; cursor_at timestamptz; cursor_id uuid; unique_count integer;
BEGIN
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"DP","name":"Uji"}')->>'id')::uuid;
 PERFORM set_config('test.donation_page_entity',e::text,true);
 INSERT INTO public.donation_campaigns(tenant_id,title,fund_type,target_amount,client_request_id,created_by,updated_by)
  VALUES(t,'Kampanye Uji','zakat',10000,gen_random_uuid(),a,a) RETURNING id INTO c;
 INSERT INTO public.donations(tenant_id,campaign_id,donor_name_snapshot,amount,fund_type,payment_method,received_at,
   receipt_number,client_request_id,created_by)
  SELECT t,c,'Donatur Uji',1000,'zakat','cash','2027-02-01T05:00:00Z','UJI-'||n,gen_random_uuid(),a
  FROM generate_series(1,205) n;
 first_page:=accounting_donation_page(t,a,'admin',e,NULL,NULL);
 cursor_at:=(first_page->'nextCursor'->>'at')::timestamptz;
 cursor_id:=(first_page->'nextCursor'->>'id')::uuid;
 second_page:=accounting_donation_page(t,a,'admin',e,cursor_at,cursor_id);
 IF jsonb_array_length(first_page->'receipts')<>200 OR jsonb_array_length(second_page->'receipts')<>5
   OR second_page->'nextCursor' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'Invalid pages'; END IF;
 SELECT count(DISTINCT x->>'id') INTO unique_count FROM jsonb_array_elements((first_page->'receipts')||(second_page->'receipts')) x;
 IF unique_count<>205 THEN RAISE EXCEPTION 'Duplicate or missing receipts'; END IF;
END $$;
SELECT ok(true,'All 205 receipts reachable with equal timestamps and no duplicates');
SELECT throws_ok($q$SELECT accounting_donation_page('b8700000-0000-4000-8000-000000000001',
 'b8700000-0000-4000-8000-000000000021','admin',current_setting('test.donation_page_entity')::uuid,NULL,NULL)$q$,
 '42501',NULL,'Foreign actor denied');
SELECT throws_ok($q$SELECT accounting_donation_page('b8700000-0000-4000-8000-000000000001',
 'b8700000-0000-4000-8000-000000000011','admin',current_setting('test.donation_page_entity')::uuid,now(),NULL)$q$,
 '22023',NULL,'Incomplete cursor denied');
SELECT ok(has_function_privilege('service_role','public.accounting_donation_page(uuid,uuid,text,uuid,timestamptz,uuid)','EXECUTE')
 AND NOT has_function_privilege('authenticated','public.accounting_donation_page(uuid,uuid,text,uuid,timestamptz,uuid)','EXECUTE')
 AND NOT has_function_privilege('anon','public.accounting_donation_page(uuid,uuid,text,uuid,timestamptz,uuid)','EXECUTE'),
 'Only server role may execute');
SELECT * FROM finish(true);
ROLLBACK;
