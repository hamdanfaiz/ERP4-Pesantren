-- CI-only fixture for the database at 20270814000000. Never run on a hosted project.
BEGIN;
INSERT INTO public.tenants(id,slug,name,status)
VALUES ('c1500000-0000-4000-8000-000000000009','kitchen-migration-fixture','Kitchen Migration Fixture','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
VALUES ('c1500000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000',
  'authenticated','authenticated','kitchen-migration-fixture@test.invalid','',now(),
  '{"provider":"email","providers":["email"]}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,username,role,status,module_permissions,linked_santri_id)
VALUES ('c1500000-0000-4000-8000-000000000011','c1500000-0000-4000-8000-000000000009',
  'kitchen-migration-fixture@test.invalid','Kitchen Migration Fixture','kitchen-migration-fixture','admin','active','{"ga":true}','');
INSERT INTO public.tenant_reference_items(id,tenant_id,domain,code,name,description,created_by_user_id,updated_by_user_id)
VALUES
  ('c1500000-0000-4000-8000-000000000021','c1500000-0000-4000-8000-000000000009','ga_inventory_category','UJI_CATEGORY','Kategori Uji','Kategori inventaris simulasi migrasi.',
   'c1500000-0000-4000-8000-000000000011','c1500000-0000-4000-8000-000000000011'),
  ('c1500000-0000-4000-8000-000000000022','c1500000-0000-4000-8000-000000000009','ga_inventory_unit','UJI_UNIT','Karung Uji','Satuan jumlah karung simulasi.',
   'c1500000-0000-4000-8000-000000000011','c1500000-0000-4000-8000-000000000011');
INSERT INTO public.ga_inventory_items(id,tenant_id,item_code,name,category,quantity,unit,unit_cost,client_request_id,created_by,updated_by,
  category_reference_id,unit_reference_id)
VALUES
  ('c1500000-0000-4000-8000-000000000031','c1500000-0000-4000-8000-000000000009','K-UJI','Bahan Uji','Kategori Uji',17,'Karung Uji',1200,
   'c1500000-0000-4000-8000-000000000041','c1500000-0000-4000-8000-000000000011','c1500000-0000-4000-8000-000000000011',
   'c1500000-0000-4000-8000-000000000021','c1500000-0000-4000-8000-000000000022'),
  ('c1500000-0000-4000-8000-000000000032','c1500000-0000-4000-8000-000000000009','F-UJI','Barang Uji','Kategori Uji',8,'Karung Uji',900,
   'c1500000-0000-4000-8000-000000000042','c1500000-0000-4000-8000-000000000011','c1500000-0000-4000-8000-000000000011',
   'c1500000-0000-4000-8000-000000000021','c1500000-0000-4000-8000-000000000022');
INSERT INTO public.ga_kitchen_recipes(tenant_id,id,name,yield_portions,created_by)
VALUES ('c1500000-0000-4000-8000-000000000009','c1500000-0000-4000-8000-000000000051','Resep Uji',10,'c1500000-0000-4000-8000-000000000011');
INSERT INTO public.ga_kitchen_ingredients(tenant_id,recipe_id,item_id,quantity)
VALUES ('c1500000-0000-4000-8000-000000000009','c1500000-0000-4000-8000-000000000051','c1500000-0000-4000-8000-000000000031',2);
COMMIT;
