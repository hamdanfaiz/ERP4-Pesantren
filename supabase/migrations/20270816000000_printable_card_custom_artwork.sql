BEGIN;
ALTER TABLE public.printable_card_batches DROP CONSTRAINT printable_card_batches_design_check;
ALTER TABLE public.printable_card_batches ADD CONSTRAINT printable_card_batches_design_check CHECK (design IN ('green','blue','custom'));

-- Store placement and the artwork fingerprint only. Original artwork remains in the operator's browser.
CREATE FUNCTION public.record_custom_printable_card_batch(t uuid,a uuid,request_id uuid,card_kind text,
  source_ids uuid[],photo_flags boolean[],layout jsonb,artwork_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE field text; box jsonb; prior public.printable_card_batches%ROWTYPE; result jsonb; payload jsonb;
BEGIN
  IF card_kind NOT IN ('student','alumni') OR artwork_hash IS NULL OR artwork_hash !~ '^[a-f0-9]{64}$'
    OR jsonb_typeof(layout) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(layout)) <> 7 THEN
    RAISE EXCEPTION 'Desain kartu tidak valid' USING ERRCODE='22023'; END IF;
  FOREACH field IN ARRAY ARRAY['institution','kind','name','number','detail','photo','qr'] LOOP
    box:=layout->field;
    IF jsonb_typeof(box) IS DISTINCT FROM 'object'
      OR jsonb_typeof(box->'x') IS DISTINCT FROM 'number' OR jsonb_typeof(box->'y') IS DISTINCT FROM 'number'
      OR jsonb_typeof(box->'width') IS DISTINCT FROM 'number' OR jsonb_typeof(box->'height') IS DISTINCT FROM 'number'
      OR jsonb_typeof(box->'size') IS DISTINCT FROM 'number' OR jsonb_typeof(box->'visible') IS DISTINCT FROM 'boolean'
      OR coalesce(box->>'color','') !~ '^#[a-fA-F0-9]{6}$' THEN
      RAISE EXCEPTION 'Posisi kartu tidak valid' USING ERRCODE='22023'; END IF;
    IF (box->>'x')::numeric < 0 OR (box->>'y')::numeric < 0 OR (box->>'width')::numeric <= 0
      OR (box->>'height')::numeric <= 0 OR (box->>'x')::numeric+(box->>'width')::numeric > 100
      OR (box->>'y')::numeric+(box->>'height')::numeric > 100 OR (box->>'size')::numeric NOT BETWEEN 5 AND 24
      OR (field IN ('name','number') AND NOT (box->>'visible')::boolean) THEN
      RAISE EXCEPTION 'Posisi kartu tidak valid' USING ERRCODE='22023'; END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=t AND user_id=a AND status='active') THEN
    RAISE EXCEPTION 'Akses ditolak' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text||':'||request_id::text,0));
  payload:=jsonb_build_object('kind',card_kind,'design','custom','sources',to_jsonb(source_ids),
    'photos',to_jsonb(photo_flags),'layout',layout,'artworkHash',artwork_hash);
  SELECT * INTO prior FROM public.printable_card_batches WHERE tenant_id=t AND client_request_id=request_id;
  IF FOUND THEN
    IF prior.requested_by<>a OR prior.request_payload<>payload THEN RAISE EXCEPTION 'Permintaan cetak bertentangan' USING ERRCODE='23505'; END IF;
    RETURN jsonb_build_object('id',prior.id,'institution',prior.institution,'cards',prior.cards,'design','custom',
      'version',prior.template_version,'createdAt',prior.created_at,'layout',layout,'artworkHash',artwork_hash);
  END IF;
  result:=public.record_printable_card_batch(t,a,request_id,card_kind,'green',source_ids,photo_flags);
  UPDATE public.printable_card_batches SET design='custom',request_payload=payload WHERE tenant_id=t AND id=(result->>'id')::uuid;
  RETURN result||jsonb_build_object('design','custom','layout',layout,'artworkHash',artwork_hash);
END $$;
REVOKE ALL ON FUNCTION public.record_custom_printable_card_batch(uuid,uuid,uuid,text,uuid[],boolean[],jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_custom_printable_card_batch(uuid,uuid,uuid,text,uuid[],boolean[],jsonb,text) TO service_role;

CREATE FUNCTION public.copy_custom_card_layout() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE original_payload jsonb;
BEGIN
  IF NEW.design='custom' AND NEW.request_payload ? 'reprintOf' THEN
    SELECT request_payload INTO original_payload FROM public.printable_card_batches
      WHERE tenant_id=NEW.tenant_id AND id=(NEW.request_payload->>'reprintOf')::uuid AND kind=NEW.kind AND design='custom';
    IF original_payload IS NULL OR NOT (original_payload ? 'layout' AND original_payload ? 'artworkHash') THEN
      RAISE EXCEPTION 'Desain asal tidak tersedia' USING ERRCODE='23514'; END IF;
    NEW.request_payload:=NEW.request_payload||jsonb_build_object('layout',original_payload->'layout','artworkHash',original_payload->'artworkHash');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER printable_card_copy_custom_layout BEFORE INSERT ON public.printable_card_batches
  FOR EACH ROW EXECUTE FUNCTION public.copy_custom_card_layout();
CREATE OR REPLACE FUNCTION public.reprint_printable_card_batch(t uuid, a uuid, request_id uuid,
  card_kind text, original_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  prior public.printable_card_batches%ROWTYPE;
  original public.printable_card_batches%ROWTYPE;
  saved public.printable_card_batches%ROWTYPE;
  payload jsonb;
  snapshot jsonb;
BEGIN
  IF t IS NULL OR a IS NULL OR request_id IS NULL OR original_id IS NULL
    OR card_kind IS NULL OR card_kind NOT IN ('student','alumni','wallet') THEN
    RAISE EXCEPTION 'Permintaan kartu tidak valid' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=t AND user_id=a AND status='active') THEN
    RAISE EXCEPTION 'Akses ditolak' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text || ':' || request_id::text,0));
  payload := jsonb_build_object('kind',card_kind,'reprintOf',original_id,'photos',false);
  SELECT * INTO prior FROM public.printable_card_batches WHERE tenant_id=t AND client_request_id=request_id;
  IF FOUND THEN
    IF prior.requested_by <> a OR (prior.request_payload - 'layout' - 'artworkHash') <> payload THEN
      RAISE EXCEPTION 'Permintaan cetak bertentangan' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('id',prior.id,'institution',prior.institution,'cards',prior.cards,
      'design',prior.design,'version',prior.template_version,'createdAt',prior.created_at,'reprintOf',original_id);
  END IF;
  SELECT * INTO original FROM public.printable_card_batches WHERE tenant_id=t AND id=original_id AND kind=card_kind;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sumber kartu tidak ditemukan' USING ERRCODE='P0002';
  END IF;
  SELECT jsonb_agg(jsonb_set(c.value,'{hasPhoto}','false'::jsonb,true) ORDER BY c.ordinality)
    INTO snapshot FROM jsonb_array_elements(original.cards) WITH ORDINALITY AS c(value,ordinality);
  INSERT INTO public.printable_card_batches(tenant_id,requested_by,client_request_id,kind,design,template_version,
    institution,request_payload,cards) VALUES(t,a,request_id,card_kind,original.design,original.template_version,
      original.institution,payload,snapshot) RETURNING * INTO saved;
  RETURN jsonb_build_object('id',saved.id,'institution',saved.institution,'cards',saved.cards,
    'design',saved.design,'version',saved.template_version,'createdAt',saved.created_at,'reprintOf',original_id);
END;
$$;

COMMIT;
