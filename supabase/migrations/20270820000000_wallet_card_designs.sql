BEGIN;
ALTER TABLE public.printable_card_designs DROP CONSTRAINT printable_card_designs_kind_check;
ALTER TABLE public.printable_card_designs ADD CONSTRAINT printable_card_designs_kind_check CHECK (kind IN ('student','alumni','wallet'));
ALTER TABLE public.printable_card_designs ADD CONSTRAINT printable_card_wallet_design_qr_check CHECK (kind <> 'wallet' OR coalesce(
  layout #> '{qr,visible}' = 'true'::jsonb AND jsonb_typeof(layout #> '{qr,width}')='number' AND jsonb_typeof(layout #> '{qr,height}')='number'
  AND (layout #>> '{qr,width}')::numeric >= 16 AND (layout #>> '{qr,height}')::numeric >= 25,false));

CREATE OR REPLACE FUNCTION public.record_custom_printable_card_batch(t uuid,a uuid,request_id uuid,card_kind text,
  source_ids uuid[],photo_flags boolean[],layout jsonb,artwork_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE field text; box jsonb; prior public.printable_card_batches%ROWTYPE; result jsonb; payload jsonb;
BEGIN
  IF card_kind NOT IN ('student','alumni','wallet') OR artwork_hash IS NULL OR artwork_hash !~ '^[a-f0-9]{64}$'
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
  IF card_kind='wallet' AND (NOT (layout #>> '{qr,visible}')::boolean OR (layout #>> '{qr,width}')::numeric < 16 OR (layout #>> '{qr,height}')::numeric < 25) THEN
    RAISE EXCEPTION 'QR kartu dompet wajib terlihat dan berukuran cukup' USING ERRCODE='22023'; END IF;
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

COMMIT;
