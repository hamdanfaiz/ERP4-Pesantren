-- CI-only. Run after kitchen-category-migration-rehearsal.sql on local Supabase.
BEGIN;
INSERT INTO public.accounting_entities(id,tenant_id,code,name)
VALUES ('c1500000-0000-4000-8000-000000000061','c1500000-0000-4000-8000-000000000009','UJI','Entitas Uji');
INSERT INTO public.ga_purchase_requests(tenant_id,id,entity_id,number,title,status,created_by)
VALUES ('c1500000-0000-4000-8000-000000000009','c1500000-0000-4000-8000-000000000062',
  'c1500000-0000-4000-8000-000000000061','UJI-KITCHEN-CONFLICT','Pengadaan Uji','pending',
  'c1500000-0000-4000-8000-000000000011');
INSERT INTO public.ga_purchase_lines(tenant_id,id,request_id,inventory_id,description,quantity)
VALUES ('c1500000-0000-4000-8000-000000000009','c1500000-0000-4000-8000-000000000063',
  'c1500000-0000-4000-8000-000000000062','c1500000-0000-4000-8000-000000000031','Bahan Uji',2);
COMMIT;
