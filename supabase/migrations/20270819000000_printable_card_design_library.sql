BEGIN;

-- Immutable, tenant-scoped versions of uploaded card artwork and field placement.
CREATE TABLE public.printable_card_designs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('student','alumni')),
  name text NOT NULL CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 100),
  name_key text GENERATED ALWAYS AS (lower(name)) STORED,
  version integer NOT NULL CHECK (version > 0),
  artwork_hash text NOT NULL CHECK (artwork_hash ~ '^[a-f0-9]{64}$'),
  content_type text NOT NULL CHECK (content_type IN ('image/png','image/jpeg')),
  layout jsonb NOT NULL CHECK (jsonb_typeof(layout) = 'object'),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX printable_card_designs_version_idx ON public.printable_card_designs(tenant_id,kind,name_key,version);
CREATE INDEX printable_card_designs_hash_idx ON public.printable_card_designs(tenant_id,kind,artwork_hash);
ALTER TABLE public.printable_card_designs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.printable_card_designs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.printable_card_designs FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT, INSERT ON public.printable_card_designs TO service_role;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id='erp4-private-card-designs' AND public) THEN
    RAISE EXCEPTION 'Card design bucket must remain private';
  END IF;
END $$;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('erp4-private-card-designs','erp4-private-card-designs',false,5242880,ARRAY['image/png','image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;

ALTER TABLE public.printable_card_batches DROP CONSTRAINT printable_card_batches_template_version_check;
ALTER TABLE public.printable_card_batches ADD CONSTRAINT printable_card_batches_template_version_check CHECK (template_version > 0);
ALTER TABLE public.printable_card_batches ADD COLUMN design_id uuid;
ALTER TABLE public.printable_card_batches ADD CONSTRAINT printable_card_batches_design_fk
  FOREIGN KEY (tenant_id,design_id) REFERENCES public.printable_card_designs(tenant_id,id) ON DELETE RESTRICT;

CREATE FUNCTION public.record_saved_printable_card_batch(t uuid,a uuid,request_id uuid,card_kind text,
  source_ids uuid[],photo_flags boolean[],layout jsonb,artwork_hash text,design_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE design public.printable_card_designs%ROWTYPE; result jsonb; batch public.printable_card_batches%ROWTYPE;
BEGIN
  SELECT * INTO design FROM public.printable_card_designs d WHERE d.tenant_id=t AND d.id=design_id AND d.kind=card_kind;
  IF NOT FOUND OR design.artwork_hash IS DISTINCT FROM artwork_hash OR design.layout IS DISTINCT FROM layout THEN
    RAISE EXCEPTION 'Desain kartu tidak sesuai' USING ERRCODE='22023'; END IF;
  result:=public.record_custom_printable_card_batch(t,a,request_id,card_kind,source_ids,photo_flags,layout,artwork_hash);
  SELECT * INTO batch FROM public.printable_card_batches b WHERE b.tenant_id=t AND b.id=(result->>'id')::uuid;
  IF batch.design_id IS NOT NULL AND batch.design_id<>design.id THEN
    RAISE EXCEPTION 'Permintaan cetak bertentangan' USING ERRCODE='23505'; END IF;
  UPDATE public.printable_card_batches SET design_id=design.id,template_version=design.version WHERE tenant_id=t AND id=batch.id;
  RETURN result||jsonb_build_object('version',design.version,'designId',design.id);
END $$;
REVOKE ALL ON FUNCTION public.record_saved_printable_card_batch(uuid,uuid,uuid,text,uuid[],boolean[],jsonb,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_saved_printable_card_batch(uuid,uuid,uuid,text,uuid[],boolean[],jsonb,text,uuid) TO service_role;

CREATE FUNCTION public.copy_saved_card_design() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.request_payload ? 'reprintOf' THEN
    SELECT b.design_id INTO NEW.design_id FROM public.printable_card_batches b
      WHERE b.tenant_id=NEW.tenant_id AND b.id=(NEW.request_payload->>'reprintOf')::uuid AND b.kind=NEW.kind;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.copy_saved_card_design() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER printable_card_copy_saved_design BEFORE INSERT ON public.printable_card_batches
  FOR EACH ROW EXECUTE FUNCTION public.copy_saved_card_design();
COMMIT;
