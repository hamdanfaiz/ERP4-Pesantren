-- Separate Kitchen ingredient categories from Facilities while preserving stock IDs and history.
BEGIN;
ALTER TABLE public.tenant_reference_items DROP CONSTRAINT tenant_reference_items_domain_check;
ALTER TABLE public.tenant_reference_items ADD CONSTRAINT tenant_reference_items_domain_check CHECK (domain IN (
  'academic_subject','academic_curriculum','academic_assessment_type','academic_grade_level',
  'cbt_question_template','hris_job_title','facility_resource','finance_fee_type','finance_expense_category',
  'marketplace_product_category','cooperative_product_category','cooperative_supplier_category','library_book_category',
  'healthcare_medicine_category','healthcare_medicine_unit','ga_asset_category','ga_inventory_category','ga_inventory_unit',
  'kitchen_inventory_category'
));
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,created_by_user_id,updated_by_user_id)
SELECT DISTINCT r.tenant_id,'kitchen_inventory_category',r.code,r.name,r.description,r.status,r.created_by_user_id,r.updated_by_user_id
FROM public.tenant_reference_items r JOIN public.ga_inventory_items i
  ON i.tenant_id=r.tenant_id AND i.category_reference_id=r.id
WHERE r.domain='ga_inventory_category' AND i.inventory_scope='kitchen'
ON CONFLICT DO NOTHING;
ALTER TABLE public.ga_inventory_items DISABLE TRIGGER ga_inventory_items_link_references;
ALTER TABLE public.ga_inventory_items DROP CONSTRAINT ga_inventory_items_tenant_category_reference_fk;
ALTER TABLE public.ga_inventory_items DROP COLUMN category_reference_domain;
ALTER TABLE public.ga_inventory_items ADD COLUMN category_reference_domain text GENERATED ALWAYS AS
  (CASE WHEN inventory_scope='kitchen' THEN 'kitchen_inventory_category' ELSE 'ga_inventory_category' END) STORED;
UPDATE public.ga_inventory_items i SET category_reference_id=r.id
FROM public.tenant_reference_items original
JOIN public.tenant_reference_items r ON r.tenant_id=original.tenant_id AND r.domain='kitchen_inventory_category' AND r.code=original.code
WHERE i.inventory_scope='kitchen' AND original.tenant_id=i.tenant_id
  AND original.domain='ga_inventory_category' AND original.id=i.category_reference_id;
ALTER TABLE public.ga_inventory_items ADD CONSTRAINT ga_inventory_items_tenant_category_reference_fk
  FOREIGN KEY(tenant_id,category_reference_domain,category_reference_id)
  REFERENCES public.tenant_reference_items(tenant_id,domain,id) ON DELETE RESTRICT;
ALTER TABLE public.ga_inventory_items ENABLE TRIGGER ga_inventory_items_link_references;
CREATE OR REPLACE FUNCTION public.link_operational_catalog_category()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE v_domain TEXT; v_unit_domain TEXT; v_reference public.tenant_reference_items%ROWTYPE; v_unit_reference public.tenant_reference_items%ROWTYPE;
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'marketplace_products' THEN v_domain := 'marketplace_product_category';
    WHEN 'cooperative_products' THEN v_domain := 'cooperative_product_category';
    WHEN 'cooperative_suppliers' THEN v_domain := 'cooperative_supplier_category';
    WHEN 'library_books' THEN v_domain := 'library_book_category';
    WHEN 'healthcare_medicines' THEN v_domain := 'healthcare_medicine_category'; v_unit_domain := 'healthcare_medicine_unit';
    WHEN 'ga_facilities' THEN v_domain := 'ga_asset_category';
    WHEN 'ga_inventory_items' THEN v_domain := CASE WHEN NEW.inventory_scope='kitchen' THEN 'kitchen_inventory_category' ELSE 'ga_inventory_category' END; v_unit_domain := 'ga_inventory_unit';
    ELSE RAISE EXCEPTION 'Tabel referensi tidak didukung' USING ERRCODE = '22023';
  END CASE;

  -- Keep old imported rows readable when their historical category cannot be
  -- mapped. Any changed category and every new row must resolve to a live item.
  IF TG_OP = 'UPDATE' AND OLD.category_reference_id IS NULL AND NEW.category_reference_id IS NULL
    AND NEW.tenant_id IS NOT DISTINCT FROM OLD.tenant_id
    AND NEW.category IS NOT DISTINCT FROM OLD.category THEN
    IF v_unit_domain IS NOT NULL THEN
      IF OLD.unit_reference_id IS NULL AND NEW.unit_reference_id IS NULL AND NEW.unit IS NOT DISTINCT FROM OLD.unit THEN
        IF TG_TABLE_NAME IN ('healthcare_medicines', 'ga_facilities', 'ga_inventory_items')
          AND OLD.source_system IN ('legacy_firestore', 'legacy_import')
          AND NEW.source_system IS NOT DISTINCT FROM OLD.source_system THEN RETURN NEW; END IF;
      END IF;
    END IF;
    IF TG_TABLE_NAME = 'marketplace_products' THEN
      IF OLD.source_system = 'legacy_firestore' AND NEW.source_system IS NOT DISTINCT FROM OLD.source_system THEN RETURN NEW; END IF;
    ELSIF TG_TABLE_NAME IN ('library_books', 'healthcare_medicines', 'ga_facilities', 'ga_inventory_items') THEN
      IF (OLD.source_system = 'legacy_import' OR OLD.source_system = 'legacy_firestore')
        AND NEW.source_system IS NOT DISTINCT FROM OLD.source_system THEN RETURN NEW; END IF;
    END IF;
  END IF;

  IF NEW.category_reference_id IS NOT NULL THEN
    SELECT * INTO v_reference FROM public.tenant_reference_items
    WHERE tenant_id = NEW.tenant_id AND domain = v_domain AND id = NEW.category_reference_id AND status = 'active';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Kategori harus cocok dengan referensi tenant yang aktif' USING ERRCODE = '23503';
    END IF;
    NEW.category := v_reference.name;
  ELSE
    SELECT * INTO v_reference FROM public.tenant_reference_items
    WHERE tenant_id = NEW.tenant_id AND domain = v_domain
      AND lower(btrim(name)) = lower(btrim(NEW.category)) AND status = 'active';
    IF NOT FOUND THEN RAISE EXCEPTION 'Pilih kategori aktif dari katalog tenant' USING ERRCODE = '23503'; END IF;
    NEW.category_reference_id := v_reference.id;
    NEW.category := v_reference.name;
  END IF;
  IF v_unit_domain IS NOT NULL THEN
    IF NEW.unit_reference_id IS NOT NULL THEN
      SELECT * INTO v_unit_reference FROM public.tenant_reference_items
      WHERE tenant_id = NEW.tenant_id AND domain = v_unit_domain AND id = NEW.unit_reference_id AND status = 'active';
      IF NOT FOUND THEN RAISE EXCEPTION 'Satuan harus berasal dari referensi tenant yang aktif' USING ERRCODE = '23503'; END IF;
      NEW.unit := v_unit_reference.name;
    ELSE
      SELECT * INTO v_unit_reference FROM public.tenant_reference_items
      WHERE tenant_id = NEW.tenant_id AND domain = v_unit_domain
        AND lower(btrim(name)) = lower(btrim(NEW.unit)) AND status = 'active';
      IF NOT FOUND THEN RAISE EXCEPTION 'Pilih satuan aktif dari katalog tenant' USING ERRCODE = '23503'; END IF;
      NEW.unit_reference_id := v_unit_reference.id;
      NEW.unit := v_unit_reference.name;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


-- Set scope before the existing writer validates its category reference.
CREATE FUNCTION public.set_kitchen_inventory_scope() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
BEGIN
  IF current_setting('erp.inventory_write_scope',true)='kitchen' THEN NEW.inventory_scope:='kitchen'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aa_ga_inventory_write_scope BEFORE INSERT ON public.ga_inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.set_kitchen_inventory_scope();
CREATE OR REPLACE FUNCTION public.manage_ga_inventory_scoped(t uuid,a uuid,p jsonb,s text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb; item uuid; scope text; prior text:=coalesce(current_setting('erp.inventory_write_scope',true),'');
BEGIN
  IF s NOT IN ('general','kitchen') OR s IS NULL THEN RAISE EXCEPTION 'Invalid inventory scope' USING ERRCODE='22023'; END IF;
  PERFORM set_config('erp.inventory_write_scope',s,true);
  result:=public.manage_ga_inventory_item_unscoped(t,a,p);
  PERFORM set_config('erp.inventory_write_scope',prior,true);
  item:=(result->>'id')::uuid;
  SELECT inventory_scope INTO scope FROM public.ga_inventory_items WHERE tenant_id=t AND id=item FOR UPDATE;
  IF scope IS DISTINCT FROM s THEN RAISE EXCEPTION 'Barang berada di ruang inventaris lain' USING ERRCODE='42501'; END IF;
  RETURN result;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('erp.inventory_write_scope',prior,true);
  RAISE;
END $$;
DROP FUNCTION public.transfer_ga_inventory_to_kitchen(uuid,uuid,uuid,uuid);
CREATE FUNCTION public.transfer_ga_inventory_to_kitchen(t uuid,a uuid,i uuid,req uuid,category_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE item public.ga_inventory_items%ROWTYPE; event public.ga_inventory_item_events%ROWTYPE; category_row public.tenant_reference_items%ROWTYPE;
BEGIN
  IF req IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=t AND user_id=a AND status='active'
    AND role IN ('admin','super_admin') AND (NOT coalesce(module_permissions ? 'ga',false) OR module_permissions->>'ga'='true')) THEN
    RAISE EXCEPTION 'Akses inventaris ditolak' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text||':ga-item:'||req::text,0));
  SELECT * INTO event FROM public.ga_inventory_item_events WHERE tenant_id=t AND client_request_id=req;
  IF FOUND THEN
    IF event.item_id<>i OR event.created_by<>a OR event.after_data->>'inventory_scope' IS DISTINCT FROM 'kitchen'
      OR event.after_data->>'category_reference_id' IS DISTINCT FROM category_id::text THEN
      RAISE EXCEPTION 'Permintaan bertentangan' USING ERRCODE='23505'; END IF;
    RETURN jsonb_build_object('id',i,'replayed',true);
  END IF;
  SELECT * INTO category_row FROM public.tenant_reference_items
    WHERE tenant_id=t AND domain='kitchen_inventory_category' AND id=category_id AND status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Pilih kategori bahan dapur aktif' USING ERRCODE='23503'; END IF;
  SELECT * INTO item FROM public.ga_inventory_items WHERE tenant_id=t AND id=i AND inventory_scope='general' AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Barang sarana tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF EXISTS (SELECT 1 FROM public.ga_purchase_lines l JOIN public.ga_purchase_requests r ON r.tenant_id=l.tenant_id AND r.id=l.request_id
    WHERE l.tenant_id=t AND l.inventory_id=i AND r.status IN ('pending','approved','issued','partial')) THEN
    RAISE EXCEPTION 'Selesaikan pengadaan aktif barang ini sebelum dipindahkan' USING ERRCODE='23514'; END IF;
  UPDATE public.ga_inventory_items SET inventory_scope='kitchen',category=category_row.name,category_reference_id=category_row.id,
    updated_by=a,updated_at=now() WHERE tenant_id=t AND id=i;
  INSERT INTO public.ga_inventory_item_events(tenant_id,item_id,before_data,after_data,client_request_id,created_by)
    VALUES(t,i,jsonb_build_object('inventory_scope','general','category_reference_domain','ga_inventory_category',
        'category_reference_id',item.category_reference_id,'category',item.category),
      jsonb_build_object('inventory_scope','kitchen','category_reference_domain','kitchen_inventory_category',
        'category_reference_id',category_id,'category',category_row.name),req,a);
  RETURN jsonb_build_object('id',i,'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.transfer_ga_inventory_to_kitchen(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_ga_inventory_to_kitchen(uuid,uuid,uuid,uuid,uuid) TO service_role;
CREATE FUNCTION public.seed_kitchen_inventory_categories() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.status='active' AND lower(NEW.role::text) IN ('admin','super_admin') THEN
    INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,created_by_user_id,updated_by_user_id)
    SELECT NEW.tenant_id,'kitchen_inventory_category',v.code,v.name,v.description,NEW.user_id,NEW.user_id
    FROM (VALUES ('BAHAN_POKOK','Bahan Pokok','Beras, tepung, dan bahan pokok.'),
      ('SAYUR_BUAH','Sayur dan Buah','Sayur dan buah untuk pengolahan makanan.'),
      ('PROTEIN','Protein','Daging, ikan, telur, dan sumber protein.'),
      ('BUMBU','Bumbu','Bumbu dan bahan penyedap.'),
      ('BAHAN_PANGAN','Bahan Pangan Lain','Bahan makanan lain yang habis digunakan.')) v(code,name,description)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER zz_seed_kitchen_inventory_categories AFTER INSERT OR UPDATE OF status,role ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.seed_kitchen_inventory_categories();
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,created_by_user_id,updated_by_user_id)
SELECT p.tenant_id,'kitchen_inventory_category',v.code,v.name,v.description,p.user_id,p.user_id
FROM (SELECT DISTINCT ON (tenant_id) tenant_id,user_id FROM public.profiles
  WHERE status='active' AND lower(role::text) IN ('admin','super_admin') ORDER BY tenant_id,user_id) p
CROSS JOIN (VALUES ('BAHAN_POKOK','Bahan Pokok','Beras, tepung, dan bahan pokok.'),
  ('SAYUR_BUAH','Sayur dan Buah','Sayur dan buah untuk pengolahan makanan.'),
  ('PROTEIN','Protein','Daging, ikan, telur, dan sumber protein.'),
  ('BUMBU','Bumbu','Bumbu dan bahan penyedap.'),
  ('BAHAN_PANGAN','Bahan Pangan Lain','Bahan makanan lain yang habis digunakan.')) v(code,name,description)
ON CONFLICT DO NOTHING;
COMMIT;
