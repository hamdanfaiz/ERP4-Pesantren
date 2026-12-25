-- Independent policy versions per legal entity and unit, including posting guards.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status,time_zone) VALUES
 ('a8280000-0000-4000-8000-000000000001','coop-pages-test','Koperasi Uji','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('a8280000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','coop-pages-a@example.invalid','',now(),'{}','{}',now(),now()),
 ('a8280000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','coop-pages-b@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('a8280000-0000-4000-8000-000000000011','a8280000-0000-4000-8000-000000000001','coop-pages-a@example.invalid','Pembuat','admin','active'),
 ('a8280000-0000-4000-8000-000000000012','a8280000-0000-4000-8000-000000000001','coop-pages-b@example.invalid','Pemeriksa','admin','active');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id) VALUES
 ('a8280000-0000-4000-8000-000000000001','academic_grade_level','PAGE-GRADE','VII','Jenjang uji','active','07','a8280000-0000-4000-8000-000000000011','a8280000-0000-4000-8000-000000000011');
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('a8280000-0000-4000-8000-000000000101','a8280000-0000-4000-8000-000000000001','PAGE-UJI','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('a8280000-0000-4000-8000-000000000201','a8280000-0000-4000-8000-000000000001','a8280000-0000-4000-8000-000000000101','9840000007','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
INSERT INTO public.organization_units(id,tenant_id,code,name,unit_type,status,created_by_user_id,updated_by_user_id)
 SELECT ('a8280000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'a8280000-0000-4000-8000-000000000001',
 'PAGE-'||n,'Unit '||n,'pesantren','active','a8280000-0000-4000-8000-000000000011','a8280000-0000-4000-8000-000000000011'
 FROM generate_series(21,23) n;
INSERT INTO public.ga_inventory_items(id,tenant_id,item_code,name,category,unit,quantity,client_request_id,created_by,updated_by)
 VALUES ('a8280000-0000-4000-8000-000000000401','a8280000-0000-4000-8000-000000000001','PAGE-INV','Barang Uji','Alat Tulis Kantor','Pcs',
  205,gen_random_uuid(),'a8280000-0000-4000-8000-000000000011','a8280000-0000-4000-8000-000000000011');
INSERT INTO public.ga_inventory_movements(tenant_id,item_id,quantity_delta,balance_after,reason,client_request_id,created_by,created_at)
 SELECT 'a8280000-0000-4000-8000-000000000001','a8280000-0000-4000-8000-000000000401',1,n,'Uji',gen_random_uuid(),
 'a8280000-0000-4000-8000-000000000011','2027-01-01 00:00:00.123456+00'::timestamptz FROM generate_series(1,205) n;
DO $$
DECLARE t uuid:='a8280000-0000-4000-8000-000000000001'; a uuid:='a8280000-0000-4000-8000-000000000011';
 w uuid; e uuid; p jsonb; q jsonb; cur jsonb; n int; kitchen_item_id uuid; kitchen_movement_id uuid;
 kitchen_category text; inventory_unit text;
BEGIN
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"PAGE","name":"Uji"}')->>'id')::uuid;
 SELECT name INTO STRICT kitchen_category FROM public.tenant_reference_items
   WHERE tenant_id=t AND domain='kitchen_inventory_category' AND status='active' ORDER BY code LIMIT 1;
 SELECT name INTO STRICT inventory_unit FROM public.tenant_reference_items
   WHERE tenant_id=t AND domain='ga_inventory_unit' AND name='Pcs' AND status='active' ORDER BY code LIMIT 1;
 INSERT INTO public.ga_inventory_items(tenant_id,item_code,name,category,quantity,minimum_quantity,unit,location,
   inventory_scope,client_request_id,created_by,updated_by)
   VALUES(t,'PAGE-KITCHEN','Bahan Kitchen Uji',kitchen_category,3,0,inventory_unit,'Dapur Uji','kitchen',
     gen_random_uuid(),a,a) RETURNING id INTO kitchen_item_id;
 INSERT INTO public.ga_inventory_movements(tenant_id,item_id,quantity_delta,balance_after,reason,client_request_id,created_by,created_at)
   VALUES(t,kitchen_item_id,3,3,'Stok awal Kitchen Uji',gen_random_uuid(),a,'2028-01-01 00:00:00+00') RETURNING id INTO kitchen_movement_id;
 SELECT id INTO STRICT w FROM cooperative_wallets WHERE tenant_id=t AND student_id='a8280000-0000-4000-8000-000000000201';
 FOR n IN 1..205 LOOP
   PERFORM top_up_cooperative_wallet(t,a,w,100,'Uji '||n,gen_random_uuid());
 END LOOP;
 p:=accounting_inventory_page(t,a,'admin',e,NULL,NULL); cur:=p->'nextCursor';
 IF jsonb_array_length(p->'sources')<>200 OR cur='null'::jsonb THEN RAISE EXCEPTION 'Halaman mutasi pertama salah'; END IF;
 q:=accounting_inventory_page(t,a,'admin',e,(cur->>'at')::timestamptz,(cur->>'id')::uuid);
 IF jsonb_array_length(q->'sources')<>5 OR q->'nextCursor'<>'null'::jsonb THEN RAISE EXCEPTION 'Halaman mutasi kedua salah'; END IF;
 SELECT count(DISTINCT x->>'id') INTO n FROM jsonb_array_elements((p->'sources')||(q->'sources')) x;
 IF n<>205 THEN RAISE EXCEPTION 'Mutasi berulang atau hilang'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(accounting_inventory_snapshot(t,a,'admin',e)->'sources') AS source(value)
   WHERE source.value->>'id'=kitchen_movement_id::text) THEN RAISE EXCEPTION 'Mutasi Kitchen masuk snapshot Persediaan Sarana'; END IF;
 BEGIN
   PERFORM accounting_inventory_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal',
     'entityId',e,'movementId',kitchen_movement_id,'unitId',gen_random_uuid(),'inventoryAccountId',gen_random_uuid(),
     'counterpartAccountId',gen_random_uuid(),'unitCost','1','evidence','Uji penolakan bahan Kitchen','date','2027-01-01'));
   RAISE EXCEPTION 'Mutasi Kitchen dapat dijurnal dari Persediaan Sarana' USING ERRCODE='PZ001';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN
   IF SQLERRM<>'Mutasi persediaan tidak ditemukan' THEN RAISE; END IF;
 END;
 p:=accounting_cooperative_page(t,a,'admin',e,NULL,NULL); cur:=p->'nextCursor';
 IF jsonb_array_length(p->'sources')<>200 OR cur='null'::jsonb THEN RAISE EXCEPTION 'Halaman koperasi pertama salah'; END IF;
 q:=accounting_cooperative_page(t,a,'admin',e,(cur->>'date')::date,(cur->>'id')::uuid);
 IF jsonb_array_length(q->'sources')<>5 OR q->'nextCursor'<>'null'::jsonb THEN RAISE EXCEPTION 'Halaman koperasi kedua salah'; END IF;
 SELECT count(DISTINCT x->>'ledgerId') INTO n FROM jsonb_array_elements((p->'sources')||(q->'sources')) x;
 IF n<>205 THEN RAISE EXCEPTION 'Transaksi koperasi berulang atau hilang'; END IF;
 BEGIN
   PERFORM accounting_inventory_page(t,gen_random_uuid(),'admin',e,NULL,NULL);
   RAISE EXCEPTION 'Akses tidak sah diterima' USING ERRCODE='PZ001';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   PERFORM accounting_cooperative_page(t,a,'admin',e,current_date,NULL);
   RAISE EXCEPTION 'Kursor tidak lengkap diterima' USING ERRCODE='PZ001';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SELECT pass('Daftar persediaan dan koperasi lengkap dengan kursor stabil');
SELECT * FROM finish(true);
ROLLBACK;
