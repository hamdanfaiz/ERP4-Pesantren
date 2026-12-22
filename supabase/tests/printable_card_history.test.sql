BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO tenants(id,slug,name,status) VALUES
 ('c4700000-0000-4000-8000-000000000001','card-history-a','Lembaga A','active'),
 ('c4700000-0000-4000-8000-000000000002','card-history-b','Lembaga B','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('c4700000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'cards-admin@example.invalid','',now(),'{}','{}',now(),now()),
 ('c4700000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'cards-admin-b@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('c4700000-0000-4000-8000-000000000011','c4700000-0000-4000-8000-000000000001','cards-admin@example.invalid','Admin','admin','active'),
 ('c4700000-0000-4000-8000-000000000012','c4700000-0000-4000-8000-000000000002','cards-admin-b@example.invalid','Admin B','admin','active');
INSERT INTO tenant_settings(tenant_id,settings) VALUES
 ('c4700000-0000-4000-8000-000000000001','{"orgInfo":{"schoolName":"Pesantren A"}}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade)
 SELECT ('c4700000-0000-4000-8000-'||lpad((100+n)::text,12,'0'))::uuid,
 ('c4700000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'CARD-'||n,'Santri '||n,
 decode(lpad(to_hex(n),88,'0'),'hex'),decode(lpad(to_hex(n),64,'0'),'hex'),'VII' FROM generate_series(1,2) n;
INSERT INTO students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status)
 SELECT ('c4700000-0000-4000-8000-'||lpad((200+n)::text,12,'0'))::uuid,
 ('c4700000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 ('c4700000-0000-4000-8000-'||lpad((100+n)::text,12,'0'))::uuid,
 '984000000'||n,'Santri '||n,'L','VII',decode(lpad(to_hex(n),88,'0'),'hex'),
 decode(lpad(to_hex(n),64,'0'),'hex'),'Active' FROM generate_series(1,2) n;
INSERT INTO alumni_profiles(id,tenant_id,student_id,graduation_year,graduated_at,created_by_user_id)
 VALUES ('c4700000-0000-4000-8000-000000000301','c4700000-0000-4000-8000-000000000001',
 'c4700000-0000-4000-8000-000000000201',2026,'2026-06-01','c4700000-0000-4000-8000-000000000011');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.printable_card_batches'::regclass),'history forces RLS');
SELECT ok(NOT has_function_privilege('authenticated','public.record_printable_card_batch(uuid,uuid,uuid,text,text,uuid[],boolean[])','EXECUTE'),'RPC is server only');
SELECT ok(NOT has_function_privilege('authenticated','public.reprint_printable_card_batch(uuid,uuid,uuid,text,uuid)','EXECUTE'),'reprint RPC is server only');
SELECT ok(NOT has_table_privilege('service_role','public.printable_card_batches','UPDATE'),'history cannot be updated by service role');
CREATE TEMP TABLE card_results(key text PRIMARY KEY, result jsonb);
GRANT ALL ON card_results TO service_role;
CREATE FUNCTION pg_temp.card_layout() RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_object_agg(k,'{"x":1,"y":1,"width":90,"height":10,"size":10,"color":"#123456","visible":true}'::jsonb)
 FROM unnest(ARRAY['institution','kind','name','number','detail','photo','qr']) k
$$;
GRANT EXECUTE ON FUNCTION pg_temp.card_layout() TO service_role;
CREATE FUNCTION pg_temp.wallet_card_layout() RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_set(pg_temp.card_layout(),'{qr,height}','27');
$$;
GRANT EXECUTE ON FUNCTION pg_temp.wallet_card_layout() TO service_role;
SET LOCAL ROLE service_role;
INSERT INTO card_results VALUES ('student',record_printable_card_batch(
 'c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011','c4700000-0000-4000-8000-000000000501',
 'student','green',ARRAY['c4700000-0000-4000-8000-000000000201'::uuid],ARRAY[true]));
SELECT is((SELECT result->>'institution' FROM card_results WHERE key='student'),'Pesantren A','uses configured institution');
SELECT is((SELECT result->'cards'->0->>'number' FROM card_results WHERE key='student'),'NIS 9840000001','uses canonical student number');
SELECT is((SELECT result->'cards'->0->>'hasPhoto' FROM card_results WHERE key='student'),'true','records photo presence only');
SELECT is(record_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 'c4700000-0000-4000-8000-000000000501','student','green',ARRAY['c4700000-0000-4000-8000-000000000201'::uuid],ARRAY[true]),
 (SELECT result FROM card_results WHERE key='student'),'retry returns same snapshot');
SELECT throws_ok($q$SELECT record_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 'c4700000-0000-4000-8000-000000000501','student','blue',ARRAY['c4700000-0000-4000-8000-000000000201'::uuid],ARRAY[true])$q$,
 '23505',NULL,'request id cannot be reused with different input');
SELECT throws_ok($q$SELECT record_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 gen_random_uuid(),'student','green',ARRAY['c4700000-0000-4000-8000-000000000202'::uuid],ARRAY[false])$q$,'P0002',NULL,'foreign tenant source rejected');
SELECT throws_ok($q$SELECT record_printable_card_batch('c4700000-0000-4000-8000-000000000002','c4700000-0000-4000-8000-000000000011',
 gen_random_uuid(),'student','green',ARRAY['c4700000-0000-4000-8000-000000000202'::uuid],ARRAY[false])$q$,'42501',NULL,'foreign tenant actor rejected');
SELECT throws_ok($q$SELECT record_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 gen_random_uuid(),'student','green',ARRAY['c4700000-0000-4000-8000-000000000201'::uuid,'c4700000-0000-4000-8000-000000000201'::uuid],ARRAY[false,false])$q$,
 '22023',NULL,'duplicate sources rejected');
SELECT is(record_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 gen_random_uuid(),'alumni','blue',ARRAY['c4700000-0000-4000-8000-000000000301'::uuid],ARRAY[false])->'cards'->0->>'detail',
 'Angkatan 2026','alumni snapshot uses graduation year');
SELECT is(record_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 gen_random_uuid(),'wallet','green',(SELECT ARRAY[id] FROM cooperative_wallets WHERE student_id='c4700000-0000-4000-8000-000000000201'),ARRAY[false])->'cards'->0->>'walletId',
 (SELECT id::text FROM cooperative_wallets WHERE student_id='c4700000-0000-4000-8000-000000000201'),'wallet snapshot preserves reference');
RESET ROLE;
UPDATE students SET name='Nama Baru' WHERE id='c4700000-0000-4000-8000-000000000201';
SET LOCAL ROLE service_role;
SELECT is(record_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 'c4700000-0000-4000-8000-000000000501','student','green',ARRAY['c4700000-0000-4000-8000-000000000201'::uuid],ARRAY[true])
 ->'cards'->0->>'name','Santri 1','historical snapshot survives source rename');
INSERT INTO card_results VALUES ('reprint',reprint_printable_card_batch(
 'c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 'c4700000-0000-4000-8000-000000000502','student',(SELECT (result->>'id')::uuid FROM card_results WHERE key='student')));
SELECT is((SELECT result->'cards'->0->>'name' FROM card_results WHERE key='reprint'),'Santri 1','reprint uses original identity');
SELECT is((SELECT result->'cards'->0->>'hasPhoto' FROM card_results WHERE key='reprint'),'false','reprint excludes photo');
SELECT is((SELECT result->>'reprintOf' FROM card_results WHERE key='reprint'),
 (SELECT result->>'id' FROM card_results WHERE key='student'),'reprint identifies original');
SELECT is(reprint_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 'c4700000-0000-4000-8000-000000000502','student',(SELECT (result->>'id')::uuid FROM card_results WHERE key='student')),
 (SELECT result FROM card_results WHERE key='reprint'),'reprint retry is idempotent');
SELECT throws_ok($q$SELECT reprint_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 'c4700000-0000-4000-8000-000000000502','alumni',(SELECT (result->>'id')::uuid FROM card_results WHERE key='student'))$q$,
 '23505',NULL,'reprint request cannot be reused for another kind');
SELECT throws_ok($q$SELECT reprint_printable_card_batch('c4700000-0000-4000-8000-000000000002','c4700000-0000-4000-8000-000000000012',
 gen_random_uuid(),'student',(SELECT (result->>'id')::uuid FROM card_results WHERE key='student'))$q$,
 'P0002',NULL,'foreign tenant history rejected');
SELECT throws_ok($q$SELECT reprint_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 gen_random_uuid(),'alumni',(SELECT (result->>'id')::uuid FROM card_results WHERE key='student'))$q$,
 'P0002',NULL,'wrong card kind rejected');
INSERT INTO card_results VALUES ('custom',record_custom_printable_card_batch(
 'c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 'c4700000-0000-4000-8000-000000000503','alumni',ARRAY['c4700000-0000-4000-8000-000000000301'::uuid],ARRAY[false],pg_temp.card_layout(),repeat('a',64)));
SELECT is((SELECT result->>'design' FROM card_results WHERE key='custom'),'custom','custom artwork recorded');
SELECT is(record_custom_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 'c4700000-0000-4000-8000-000000000503','alumni',ARRAY['c4700000-0000-4000-8000-000000000301'::uuid],ARRAY[false],pg_temp.card_layout(),repeat('a',64)),
 (SELECT result FROM card_results WHERE key='custom'),'custom retry is idempotent');
SELECT throws_ok($q$SELECT record_custom_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 'c4700000-0000-4000-8000-000000000503','alumni',ARRAY['c4700000-0000-4000-8000-000000000301'::uuid],ARRAY[false],pg_temp.card_layout(),repeat('b',64))$q$,
 '23505',NULL,'custom artwork cannot change on retry');
INSERT INTO card_results VALUES ('custom-reprint',reprint_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 'c4700000-0000-4000-8000-000000000504','alumni',(SELECT (result->>'id')::uuid FROM card_results WHERE key='custom')));
SELECT is((SELECT request_payload->>'artworkHash' FROM printable_card_batches WHERE id=(SELECT (result->>'id')::uuid FROM card_results WHERE key='custom-reprint')),
 repeat('a',64),'custom reprint retains artwork fingerprint');
SELECT is(reprint_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 'c4700000-0000-4000-8000-000000000504','alumni',(SELECT (result->>'id')::uuid FROM card_results WHERE key='custom')),
 (SELECT result FROM card_results WHERE key='custom-reprint'),'custom reprint retry is idempotent');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.printable_card_designs'::regclass),'design library forces RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.printable_card_designs','SELECT'),'design library is server only');
SELECT ok(NOT has_table_privilege('service_role','public.printable_card_designs','UPDATE'),'design versions are immutable');
SELECT ok(NOT has_function_privilege('authenticated','public.record_saved_printable_card_batch(uuid,uuid,uuid,text,uuid[],boolean[],jsonb,text,uuid)','EXECUTE'),'saved print RPC is server only');
SELECT ok((SELECT NOT public FROM storage.buckets WHERE id='erp4-private-card-designs'),'artwork bucket is private');
INSERT INTO printable_card_designs(id,tenant_id,kind,name,version,artwork_hash,content_type,layout,created_by) VALUES
 ('c4700000-0000-4000-8000-000000000601','c4700000-0000-4000-8000-000000000001','alumni','Desain Alumni',2,repeat('c',64),'image/png',pg_temp.card_layout(),'c4700000-0000-4000-8000-000000000011');
INSERT INTO card_results VALUES ('saved',record_saved_printable_card_batch(
 'c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011','c4700000-0000-4000-8000-000000000505',
 'alumni',ARRAY['c4700000-0000-4000-8000-000000000301'::uuid],ARRAY[false],pg_temp.card_layout(),repeat('c',64),'c4700000-0000-4000-8000-000000000601'));
SELECT is((SELECT result->>'version' FROM card_results WHERE key='saved'),'2','saved design version retained');
SELECT is(record_saved_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 'c4700000-0000-4000-8000-000000000505','alumni',ARRAY['c4700000-0000-4000-8000-000000000301'::uuid],ARRAY[false],pg_temp.card_layout(),repeat('c',64),'c4700000-0000-4000-8000-000000000601'),
 (SELECT result FROM card_results WHERE key='saved'),'saved print retry is idempotent');
SELECT throws_ok($q$SELECT record_saved_printable_card_batch('c4700000-0000-4000-8000-000000000002','c4700000-0000-4000-8000-000000000012',
 gen_random_uuid(),'alumni',ARRAY['c4700000-0000-4000-8000-000000000301'::uuid],ARRAY[false],pg_temp.card_layout(),repeat('c',64),'c4700000-0000-4000-8000-000000000601')$q$,
 '22023',NULL,'foreign tenant design rejected');
SELECT throws_ok($q$SELECT record_saved_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 gen_random_uuid(),'alumni',ARRAY['c4700000-0000-4000-8000-000000000301'::uuid],ARRAY[false],pg_temp.card_layout(),repeat('d',64),'c4700000-0000-4000-8000-000000000601')$q$,
 '22023',NULL,'changed artwork rejected');
INSERT INTO card_results VALUES ('saved-reprint',reprint_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 'c4700000-0000-4000-8000-000000000506','alumni',(SELECT (result->>'id')::uuid FROM card_results WHERE key='saved')));
SELECT is((SELECT design_id::text FROM printable_card_batches WHERE id=(SELECT (result->>'id')::uuid FROM card_results WHERE key='saved-reprint')),
 'c4700000-0000-4000-8000-000000000601','reprint retains saved design');
SELECT is((SELECT result->>'version' FROM card_results WHERE key='saved-reprint'),'2','reprint retains design version');
INSERT INTO printable_card_designs(id,tenant_id,kind,name,version,artwork_hash,content_type,layout,created_by) VALUES
 ('c4700000-0000-4000-8000-000000000602','c4700000-0000-4000-8000-000000000001','wallet','Desain Dompet',1,repeat('e',64),'image/png',pg_temp.wallet_card_layout(),'c4700000-0000-4000-8000-000000000011');
SELECT throws_ok($q$SELECT record_custom_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 gen_random_uuid(),'wallet',(SELECT ARRAY[id] FROM cooperative_wallets WHERE student_id='c4700000-0000-4000-8000-000000000201'),ARRAY[false],
 jsonb_set(pg_temp.wallet_card_layout(),'{qr,visible}','false'),repeat('e',64))$q$,'22023',NULL,'wallet QR cannot be hidden');
SELECT throws_ok($q$SELECT record_custom_printable_card_batch('c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',
 gen_random_uuid(),'wallet',(SELECT ARRAY[id] FROM cooperative_wallets WHERE student_id='c4700000-0000-4000-8000-000000000201'),ARRAY[false],
 jsonb_set(pg_temp.wallet_card_layout(),'{qr,width}','15'),repeat('e',64))$q$,'22023',NULL,'wallet QR must have printable size');
INSERT INTO card_results VALUES ('wallet-saved',record_saved_printable_card_batch(
 'c4700000-0000-4000-8000-000000000001','c4700000-0000-4000-8000-000000000011',gen_random_uuid(),'wallet',
 (SELECT ARRAY[id] FROM cooperative_wallets WHERE student_id='c4700000-0000-4000-8000-000000000201'),ARRAY[false],pg_temp.wallet_card_layout(),repeat('e',64),
 'c4700000-0000-4000-8000-000000000602'));
SELECT is((SELECT result->'cards'->0->>'walletId' FROM card_results WHERE key='wallet-saved'),
 (SELECT id::text FROM cooperative_wallets WHERE student_id='c4700000-0000-4000-8000-000000000201'),'wallet design retains canonical reference');
INSERT INTO card_results VALUES ('wallet-reprint',reprint_printable_card_batch('c4700000-0000-4000-8000-000000000001',
 'c4700000-0000-4000-8000-000000000011',gen_random_uuid(),'wallet',(SELECT (result->>'id')::uuid FROM card_results WHERE key='wallet-saved')));
SELECT is((SELECT design_id::text FROM printable_card_batches WHERE id=(SELECT (result->>'id')::uuid FROM card_results WHERE key='wallet-reprint')),
 'c4700000-0000-4000-8000-000000000602','wallet reprint retains saved design');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
