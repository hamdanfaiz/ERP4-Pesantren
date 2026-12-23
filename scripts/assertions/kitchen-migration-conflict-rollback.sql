-- CI-only. The rejected migration must leave the original stock and schema intact.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
    AND table_name='ga_inventory_items' AND column_name='inventory_scope') THEN
    RAISE EXCEPTION 'Rejected kitchen migration left schema changes behind';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ga_inventory_items WHERE tenant_id='c1500000-0000-4000-8000-000000000009'
    AND id='c1500000-0000-4000-8000-000000000031' AND quantity=17 AND unit_cost=1200
    AND category_reference_id='c1500000-0000-4000-8000-000000000021') THEN
    RAISE EXCEPTION 'Rejected kitchen migration changed stock';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ga_purchase_requests WHERE tenant_id='c1500000-0000-4000-8000-000000000009'
    AND id='c1500000-0000-4000-8000-000000000062' AND status IN ('pending','approved','issued','partial')) THEN
    RAISE EXCEPTION 'Active purchase fixture missing';
  END IF;
END $$;
