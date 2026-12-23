BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(4);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('b8800000-0000-4000-8000-000000000001','asset-page-test','Uji','active'),
 ('b8800000-0000-4000-8000-000000000002','asset-page-other','Lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('b8800000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000',
 'authenticated','authenticated','asset-'||n||'@example.invalid','',now(),'{}','{}',now(),now()
 FROM unnest(ARRAY['000000000011','000000000012','000000000021']) n;
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('b8800000-0000-4000-8000-000000000001','b8800000-0000-4000-8000-000000000011','asset-000000000011@example.invalid','Maker','admin','active'),
 ('b8800000-0000-4000-8000-000000000001','b8800000-0000-4000-8000-000000000012','asset-000000000012@example.invalid','Checker','admin','active'),
 ('b8800000-0000-4000-8000-000000000002','b8800000-0000-4000-8000-000000000021','asset-000000000021@example.invalid','Other','admin','active');
DO $$
DECLARE
 t uuid:='b8800000-0000-4000-8000-000000000001';
 a uuid:='b8800000-0000-4000-8000-000000000011';
 b uuid:='b8800000-0000-4000-8000-000000000012';
 e uuid; asset uuid; accum uuid; expense uuid; cash uuid; journal uuid; facility uuid; lines jsonb;
 batch integer; amount integer; i integer; p1 jsonb; p2 jsonb; p3 jsonb; legacy jsonb; n integer; joined jsonb;
BEGIN
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_entity','code','AP','name','Aset uji'))->>'id')::uuid;
 PERFORM set_config('test.asset_page_entity',e::text,true);
 asset:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','1500','name','Aset','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 accum:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','1590','name','Akumulasi','kind','asset','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 expense:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','5100','name','Beban','kind','expense','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','1100','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','2027','startsOn','2027-01-01','endsOn','2027-12-31'));
 INSERT INTO public.tenant_reference_items(tenant_id,domain,name,code,status,description,created_by_user_id,updated_by_user_id)
 VALUES(t,'ga_asset_category','Aset uji','ASSET-PAGE','active','Kategori uji',a,a);
 FOR batch IN 0..2 LOOP
   amount:=CASE WHEN batch<2 THEN 99 ELSE 7 END;
   SELECT jsonb_agg(jsonb_build_object('accountId',asset,'debit','1','credit','0')) INTO lines FROM generate_series(1,amount);
   lines:=lines||jsonb_build_array(jsonb_build_object('accountId',cash,'debit','0','credit',amount::text));
   journal:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,'date','2027-01-01','description','Perolehan uji','lines',lines))->>'id')::uuid;
   PERFORM accounting_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',journal));
   FOR i IN 1..amount LOOP
     INSERT INTO public.ga_facilities(tenant_id,asset_code,name,category,acquisition_value,status,client_request_id,created_by,updated_by)
       VALUES(t,'AP-'||lpad((batch*99+i)::text,3,'0'),'Aset uji','Aset uji',1,'active',gen_random_uuid(),a,a) RETURNING id INTO facility;
     INSERT INTO public.accounting_fixed_assets(tenant_id,entity_id,facility_id,basis_journal_id,basis_line,
       asset_account_id,accumulated_account_id,expense_account_id,cost,residual,opening_accumulated,starts_on,
       remaining_months,evidence,status,created_by,approved_by,approved_at)
       VALUES(t,e,facility,journal,i,asset,accum,expense,1,0,0,'2027-02-01',12,'Dasar uji','approved',a,b,now());
   END LOOP;
 END LOOP;
 p1:=accounting_fixed_asset_rollforward_page(t,a,'admin',e,'2027-02-01','2027-02-28',NULL,NULL);
 p2:=accounting_fixed_asset_rollforward_page(t,a,'admin',e,'2027-02-01','2027-02-28',p1->'nextCursor'->>'code',(p1->'nextCursor'->>'id')::uuid);
 IF jsonb_array_length(p1->'rows')<>200 OR jsonb_array_length(p2->'rows')<>5 OR p2->'nextCursor'<>'null'::jsonb THEN
   RAISE EXCEPTION 'Invalid pages'; END IF;
 joined:=(p1->'rows')||(p2->'rows');
 SELECT count(DISTINCT x->>'id') INTO n FROM jsonb_array_elements(joined) x;
 legacy:=accounting_fixed_asset_rollforward(t,a,'admin',e,'2027-02-01','2027-02-28');
 IF n<>205 OR joined<>legacy->'rows' THEN RAISE EXCEPTION 'Paged amounts differ from original'; END IF;
 IF p1->>'revision' IS NULL OR p1->>'revision' IS DISTINCT FROM p2->>'revision' THEN
   RAISE EXCEPTION 'Unchanged source must have one revision'; END IF;
 UPDATE public.ga_facilities SET name='Nama aset berubah' WHERE tenant_id=t AND id=facility;
 p3:=accounting_fixed_asset_rollforward_page(t,a,'admin',e,'2027-02-01','2027-02-28',NULL,NULL);
 IF p3->>'revision' IS NOT DISTINCT FROM p1->>'revision' THEN
   RAISE EXCEPTION 'Changed asset must invalidate the report revision'; END IF;
END $$;
SELECT ok(true,'All pages match original report with no duplicate assets');
SELECT throws_ok($q$SELECT accounting_fixed_asset_rollforward_page('b8800000-0000-4000-8000-000000000001',
 'b8800000-0000-4000-8000-000000000021','admin',current_setting('test.asset_page_entity')::uuid,'2027-02-01','2027-02-28',NULL,NULL)$q$,
 '42501',NULL,'Foreign actor denied');
SELECT throws_ok($q$SELECT accounting_fixed_asset_rollforward_page('b8800000-0000-4000-8000-000000000001',
 'b8800000-0000-4000-8000-000000000011','admin',current_setting('test.asset_page_entity')::uuid,'2027-02-01','2027-02-28','AP-200',NULL)$q$,
 '22023',NULL,'Incomplete cursor denied');
SELECT ok(has_function_privilege('service_role','public.accounting_fixed_asset_rollforward_page(uuid,uuid,text,uuid,date,date,text,uuid)','EXECUTE')
 AND NOT has_function_privilege('authenticated','public.accounting_fixed_asset_rollforward_page(uuid,uuid,text,uuid,date,date,text,uuid)','EXECUTE')
 AND NOT has_function_privilege('anon','public.accounting_fixed_asset_rollforward_page(uuid,uuid,text,uuid,date,date,text,uuid)','EXECUTE'),
 'Only server role may execute');
SELECT * FROM finish(true);
ROLLBACK;
