BEGIN;

-- A print request records the source identities and layout version, never image bytes.
CREATE TABLE public.printable_card_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  requested_by uuid NOT NULL,
  client_request_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('student','alumni','wallet')),
  design text NOT NULL CHECK (design IN ('green','blue')),
  template_version integer NOT NULL CHECK (template_version = 1),
  institution text NOT NULL CHECK (length(btrim(institution)) BETWEEN 1 AND 200),
  request_payload jsonb NOT NULL,
  cards jsonb NOT NULL CHECK (jsonb_typeof(cards) = 'array' AND jsonb_array_length(cards) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, requested_by) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT
);
CREATE INDEX printable_card_batches_history_idx ON public.printable_card_batches(tenant_id,kind,created_at DESC,id);
ALTER TABLE public.printable_card_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.printable_card_batches FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.printable_card_batches FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT, INSERT ON public.printable_card_batches TO service_role;

CREATE FUNCTION public.record_printable_card_batch(t uuid, a uuid, request_id uuid, card_kind text,
  card_design text, source_ids uuid[], photo_flags boolean[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  prior public.printable_card_batches%ROWTYPE;
  saved public.printable_card_batches%ROWTYPE;
  payload jsonb;
  snapshot jsonb := '[]'::jsonb;
  source_id uuid;
  person_name text;
  student_nis text;
  card_detail text;
  institution_name text;
  i integer;
BEGIN
  IF t IS NULL OR a IS NULL OR request_id IS NULL OR card_kind IS NULL OR card_design IS NULL
    OR card_kind NOT IN ('student','alumni','wallet') OR card_design NOT IN ('green','blue')
    OR source_ids IS NULL OR cardinality(source_ids) NOT BETWEEN 1 AND 100
    OR photo_flags IS NULL OR cardinality(photo_flags) <> cardinality(source_ids)
    OR array_position(source_ids,NULL) IS NOT NULL OR array_position(photo_flags,NULL) IS NOT NULL
    OR (SELECT count(DISTINCT x) FROM unnest(source_ids) x) <> cardinality(source_ids) THEN
    RAISE EXCEPTION 'Permintaan kartu tidak valid' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=t AND user_id=a AND status='active') THEN
    RAISE EXCEPTION 'Akses ditolak' USING ERRCODE='42501';
  END IF;
  -- Serialize retries of the same request, including concurrent requests.
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text || ':' || request_id::text,0));
  payload := jsonb_build_object('kind',card_kind,'design',card_design,'sources',to_jsonb(source_ids),'photos',to_jsonb(photo_flags));
  SELECT * INTO prior FROM public.printable_card_batches WHERE tenant_id=t AND client_request_id=request_id;
  IF FOUND THEN
    IF prior.requested_by <> a OR prior.request_payload <> payload THEN
      RAISE EXCEPTION 'Permintaan cetak bertentangan' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('id',prior.id,'institution',prior.institution,'cards',prior.cards,
      'design',prior.design,'version',prior.template_version,'createdAt',prior.created_at);
  END IF;
  SELECT left(btrim(regexp_replace(coalesce(nullif(s.settings #>> '{orgInfo,schoolName}',''), n.name),
    '[[:space:][:cntrl:]]+', ' ', 'g')),180) INTO institution_name
    FROM public.tenants n LEFT JOIN public.tenant_settings s ON s.tenant_id=n.id
    WHERE n.id=t AND n.status='active';
  IF institution_name IS NULL OR length(institution_name) NOT BETWEEN 1 AND 200
    OR institution_name ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Identitas lembaga tidak valid' USING ERRCODE='23514';
  END IF;
  FOR i IN 1..cardinality(source_ids) LOOP
    source_id := source_ids[i];
    person_name := NULL; student_nis := NULL; card_detail := NULL;
    IF card_kind='student' THEN
      SELECT s.name,s.nis,coalesce(m.name,s.grade) INTO person_name,student_nis,card_detail
        FROM public.students s LEFT JOIN public.master_data_records m
          ON m.tenant_id=s.tenant_id AND m.id=s.class_id AND m.category='Kelas'
        WHERE s.tenant_id=t AND s.id=source_id AND lower(s.status) <> 'archived';
    ELSIF card_kind='alumni' THEN
      SELECT s.name,s.nis,'Angkatan ' || p.graduation_year::text INTO person_name,student_nis,card_detail
        FROM public.alumni_profiles p JOIN public.students s ON s.tenant_id=p.tenant_id AND s.id=p.student_id
        WHERE p.tenant_id=t AND p.id=source_id;
    ELSE
      SELECT s.name,s.nis,coalesce(m.name,s.grade) INTO person_name,student_nis,card_detail
        FROM public.cooperative_wallets w JOIN public.students s ON s.tenant_id=w.tenant_id AND s.id=w.student_id
        LEFT JOIN public.master_data_records m ON m.tenant_id=s.tenant_id AND m.id=s.class_id AND m.category='Kelas'
        WHERE w.tenant_id=t AND w.id=source_id AND w.status='active' AND lower(s.status)='active';
    END IF;
    IF person_name IS NULL OR student_nis IS NULL THEN
      RAISE EXCEPTION 'Sumber kartu tidak ditemukan' USING ERRCODE='P0002';
    END IF;
    snapshot := snapshot || jsonb_build_array(jsonb_build_object('kind',card_kind,'sourceId',source_id,
      'name',person_name,'number',CASE WHEN card_kind='alumni' THEN student_nis ELSE 'NIS ' || student_nis END,
      'detail',coalesce(card_detail,''),'walletId',CASE WHEN card_kind='wallet' THEN source_id ELSE NULL END,
      'hasPhoto',photo_flags[i]));
  END LOOP;
  INSERT INTO public.printable_card_batches(tenant_id,requested_by,client_request_id,kind,design,template_version,
    institution,request_payload,cards) VALUES(t,a,request_id,card_kind,card_design,1,institution_name,payload,snapshot)
    RETURNING * INTO saved;
  RETURN jsonb_build_object('id',saved.id,'institution',saved.institution,'cards',saved.cards,
    'design',saved.design,'version',saved.template_version,'createdAt',saved.created_at);
END;
$$;
REVOKE ALL ON FUNCTION public.record_printable_card_batch(uuid,uuid,uuid,text,text,uuid[],boolean[])
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_printable_card_batch(uuid,uuid,uuid,text,text,uuid[],boolean[]) TO service_role;
COMMIT;
