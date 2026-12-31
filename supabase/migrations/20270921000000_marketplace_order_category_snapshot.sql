-- Capture the product category when a Marketplace order is created so later analytics do not relabel historical sales.
BEGIN;

ALTER TABLE public.marketplace_order_items
  ADD COLUMN product_category_code_snapshot TEXT,
  ADD COLUMN product_category_name_snapshot TEXT;

CREATE OR REPLACE FUNCTION public.capture_marketplace_order_item_category_snapshot()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order_source_system TEXT;
  v_product_category TEXT;
  v_category_code TEXT;
  v_category_name TEXT;
BEGIN
  IF NEW.product_id IS NULL THEN
    NEW.product_category_code_snapshot := NULL;
    NEW.product_category_name_snapshot := NULL;
    RETURN NEW;
  END IF;

  SELECT order_row.source_system
  INTO v_order_source_system
  FROM public.marketplace_orders AS order_row
  WHERE order_row.tenant_id = NEW.tenant_id
    AND order_row.id = NEW.order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pesanan marketplace tidak ditemukan pada tenant aktif'
      USING ERRCODE = '23503';
  END IF;

  -- Imported history does not receive a reconstructed category that may have changed since purchase.
  IF v_order_source_system <> 'supabase_runtime' THEN
    NEW.product_category_code_snapshot := NULL;
    NEW.product_category_name_snapshot := NULL;
    RETURN NEW;
  END IF;

  SELECT product.category, reference.code, reference.name
  INTO v_product_category, v_category_code, v_category_name
  FROM public.marketplace_products AS product
  LEFT JOIN public.tenant_reference_items AS reference
    ON reference.tenant_id = product.tenant_id
   AND reference.domain = 'marketplace_product_category'
   AND reference.id = product.category_reference_id
  WHERE product.tenant_id = NEW.tenant_id
    AND product.id = NEW.product_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produk marketplace tidak ditemukan pada tenant aktif'
      USING ERRCODE = '23503';
  END IF;

  NEW.product_category_code_snapshot := NULLIF(btrim(v_category_code), '');
  NEW.product_category_name_snapshot := NULLIF(btrim(COALESCE(v_category_name, v_product_category)), '');
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.capture_marketplace_order_item_category_snapshot() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER marketplace_order_items_capture_category_snapshot
  BEFORE INSERT ON public.marketplace_order_items
  FOR EACH ROW EXECUTE FUNCTION public.capture_marketplace_order_item_category_snapshot();

COMMENT ON COLUMN public.marketplace_order_items.product_category_code_snapshot IS
  'Tenant category code captured at runtime order creation. Historical imported orders remain null unless the source explicitly carried this snapshot.';
COMMENT ON COLUMN public.marketplace_order_items.product_category_name_snapshot IS
  'Product category label captured at runtime order creation; used for Marketplace sales-by-category reporting without reclassifying prior orders.';
COMMENT ON FUNCTION public.capture_marketplace_order_item_category_snapshot() IS
  'Captures current tenant catalog category for runtime order lines; never reconstructs category history for imported legacy orders.';

COMMIT;
