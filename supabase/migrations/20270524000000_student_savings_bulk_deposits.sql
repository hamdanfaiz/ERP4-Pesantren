-- Batch deposits create pending requests only. Independent approval still posts journals.
BEGIN;
CREATE FUNCTION public.student_savings_class_options(t uuid,a uuid,r text,e uuid,c text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE classes jsonb; students jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS(SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF c IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.master_data_records
    WHERE tenant_id=t AND id=c AND category='Kelas' AND lower(status) IN ('active','aktif')) THEN
    RAISE EXCEPTION 'Kelas aktif tidak ditemukan' USING ERRCODE='P0002'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.name,x.id),'[]') INTO classes FROM (
    SELECT id,name FROM public.master_data_records WHERE tenant_id=t AND category='Kelas'
      AND lower(status) IN ('active','aktif') ORDER BY name,id LIMIT 501) x;
  IF jsonb_array_length(classes)>500 THEN RAISE EXCEPTION 'Jumlah kelas melewati batas aman' USING ERRCODE='55000'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.name,x.id),'[]') INTO students FROM (
    SELECT id,name,nis FROM public.students WHERE tenant_id=t AND class_id=c AND lower(status)='active'
      ORDER BY name,id LIMIT 101) x;
  IF jsonb_array_length(students)>100 THEN RAISE EXCEPTION 'Kelas melebihi 100 santri untuk setoran sekaligus' USING ERRCODE='55000'; END IF;
  RETURN jsonb_build_object('classes',classes,'students',students);
END $$;

CREATE FUNCTION public.student_savings_bulk_deposits(t uuid,a uuid,r text,req uuid,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE prior public.student_savings_requests%ROWTYPE; item jsonb; result jsonb; ids jsonb:='[]';
  e uuid; student uuid; c text; n integer;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' OR p->>'action' IS DISTINCT FROM 'bulk_deposit'
    OR jsonb_typeof(p->'items') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Setoran sekaligus tidak valid' USING ERRCODE='22023'; END IF;
  n:=jsonb_array_length(p->'items'); e:=(p->>'entityId')::uuid; c:=p->>'classId';
  IF n<1 OR n>100 OR c IS NULL OR length(c)>160 OR length(c)=0 OR NOT EXISTS(
    SELECT 1 FROM public.master_data_records WHERE tenant_id=t AND id=c AND category='Kelas' AND lower(status) IN ('active','aktif')) THEN
    RAISE EXCEPTION 'Kelas atau jumlah setoran tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.student_savings_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  IF (SELECT count(DISTINCT x->>'studentId') FROM jsonb_array_elements(p->'items') x)<>n THEN
    RAISE EXCEPTION 'Santri ganda pada setoran' USING ERRCODE='22023'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p->'items') LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Baris setoran tidak valid' USING ERRCODE='22023'; END IF;
    student:=(item->>'studentId')::uuid;
    PERFORM 1 FROM public.students WHERE tenant_id=t AND id=student AND class_id=c AND lower(status)='active' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Santri tidak lagi berada di kelas aktif' USING ERRCODE='55000'; END IF;
    result:=public.student_savings_mutate(t,a,r,gen_random_uuid(),jsonb_build_object(
      'action','request','entityId',e,'programId',p->>'programId','studentId',student,'kind','deposit',
      'amount',item->>'amount','reference',p->>'reference'));
    ids:=ids||jsonb_build_array(result->>'id');
  END LOOP;
  result:=jsonb_build_object('success',true,'ids',ids,'count',n,'alreadyApplied',false);
  INSERT INTO public.student_savings_requests VALUES(t,req,a,p,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.student_savings_class_options(uuid,uuid,text,uuid,text),
  public.student_savings_bulk_deposits(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.student_savings_class_options(uuid,uuid,text,uuid,text),
  public.student_savings_bulk_deposits(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
