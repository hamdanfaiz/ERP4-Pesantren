BEGIN;

-- Reprints use the recorded identity and layout, without retaining image bytes.
CREATE FUNCTION public.reprint_printable_card_batch(t uuid, a uuid, request_id uuid,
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
    IF prior.requested_by <> a OR prior.request_payload <> payload THEN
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
REVOKE ALL ON FUNCTION public.reprint_printable_card_batch(uuid,uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reprint_printable_card_batch(uuid,uuid,uuid,text,uuid) TO service_role;
COMMIT;
