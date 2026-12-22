-- CI-only checks after migrating the synthetic kitchen fixture.
DO $$
DECLARE t uuid := 'c1500000-0000-4000-8000-000000000009';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ga_inventory_items i JOIN public.tenant_reference_items r
    ON r.tenant_id=i.tenant_id AND r.id=i.category_reference_id AND r.domain=i.category_reference_domain
    WHERE i.tenant_id=t AND i.id='c1500000-0000-4000-8000-000000000031' AND i.inventory_scope='kitchen'
      AND i.quantity=17 AND i.unit_cost=1200 AND i.unit_reference_id='c1500000-0000-4000-8000-000000000022'
      AND r.domain='kitchen_inventory_category' AND r.code='UJI_CATEGORY' AND r.name='Kategori Uji') THEN
    RAISE EXCEPTION 'Kitchen item, stock or category was not preserved';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ga_inventory_items WHERE tenant_id=t
    AND id='c1500000-0000-4000-8000-000000000032' AND inventory_scope='general' AND quantity=8 AND unit_cost=900
    AND category_reference_id='c1500000-0000-4000-8000-000000000021' AND category_reference_domain='ga_inventory_category') THEN
    RAISE EXCEPTION 'General inventory was changed unexpectedly';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ga_kitchen_ingredients WHERE tenant_id=t
    AND recipe_id='c1500000-0000-4000-8000-000000000051' AND item_id='c1500000-0000-4000-8000-000000000031' AND quantity=2) THEN
    RAISE EXCEPTION 'Kitchen recipe relation was not preserved';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenant_reference_items WHERE tenant_id=t AND domain='kitchen_inventory_category'
    AND code='BAHAN_POKOK' AND status='active') THEN
    RAISE EXCEPTION 'Kitchen category defaults were not seeded';
  END IF;
END $$;
