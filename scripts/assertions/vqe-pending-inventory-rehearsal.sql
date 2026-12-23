-- CI-only assertions after the isolated VQE-like migration rehearsal.
DO $$
DECLARE t uuid := 'c1500000-0000-4000-8000-000000000009';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ga_inventory_items i
    JOIN public.tenant_reference_items r ON r.tenant_id=i.tenant_id AND r.id=i.category_reference_id
    WHERE i.tenant_id=t AND i.id='c1500000-0000-4000-8000-000000000031'
      AND i.inventory_scope='general' AND i.quantity=17 AND i.unit_cost=1200
      AND i.unit_reference_id='c1500000-0000-4000-8000-000000000022'
      AND r.domain='ga_inventory_category' AND r.code='UJI_CATEGORY') THEN
    RAISE EXCEPTION 'First legacy inventory item or its category changed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ga_inventory_items WHERE tenant_id=t
    AND id='c1500000-0000-4000-8000-000000000032' AND inventory_scope='general'
    AND quantity=8 AND unit_cost=900 AND category_reference_id='c1500000-0000-4000-8000-000000000021') THEN
    RAISE EXCEPTION 'Second legacy inventory item changed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenant_reference_items WHERE tenant_id=t
    AND domain='kitchen_inventory_category' AND code='BAHAN_POKOK' AND status='active') THEN
    RAISE EXCEPTION 'Kitchen category defaults missing for existing admin';
  END IF;
  IF to_regclass('public.ga_fleet_trips') IS NULL
    OR to_regprocedure('public.record_ga_asset_maintenance(uuid,uuid,text,uuid,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Pending fleet or maintenance objects missing';
  END IF;
END $$;
