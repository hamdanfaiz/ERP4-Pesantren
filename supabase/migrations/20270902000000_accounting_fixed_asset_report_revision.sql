-- Include the full report's source revision so pages from different states
-- cannot be combined into a financial export.
BEGIN;
CREATE OR REPLACE FUNCTION public.accounting_fixed_asset_rollforward_page(
  t uuid,a uuid,r text,e uuid,from_on date,to_on date,cursor_code text,cursor_id uuid
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF from_on IS NULL OR to_on IS NULL OR NOT isfinite(from_on) OR NOT isfinite(to_on)
    OR to_on<from_on OR to_on-from_on>365 OR (cursor_code IS NULL)<>(cursor_id IS NULL)
    OR (cursor_code IS NOT NULL AND length(cursor_code)>200) THEN
    RAISE EXCEPTION 'Periode atau kursor laporan aset tidak valid' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN (WITH sources AS (
    SELECT f.id,f.cost,f.opening_accumulated,g.asset_code AS code,g.name,
      b.journal_date AS basis_date,o.journal_date AS opening_date
    FROM public.accounting_fixed_assets f
    JOIN public.ga_facilities g ON (g.tenant_id,g.id)=(f.tenant_id,f.facility_id)
    JOIN public.accounting_journals b ON (b.tenant_id,b.entity_id,b.id)=(f.tenant_id,f.entity_id,f.basis_journal_id)
    LEFT JOIN public.accounting_journals o ON (o.tenant_id,o.entity_id,o.id)=(f.tenant_id,f.entity_id,f.opening_journal_id)
    WHERE f.tenant_id=t AND f.entity_id=e AND f.status='approved' AND b.status='posted' AND b.journal_date<=to_on
  ), events AS (
    SELECT f.id,j.journal_date,ev.kind,ev.amount
    FROM sources f JOIN public.accounting_fixed_asset_events ev ON ev.asset_id=f.id AND ev.tenant_id=t AND ev.entity_id=e
    JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(ev.tenant_id,ev.entity_id,ev.journal_id)
    WHERE j.status='posted' AND j.journal_date<=to_on
  ), revision_inputs AS (
    SELECT jsonb_build_array('asset',id,cost,opening_accumulated,code,name,basis_date,opening_date)::text AS value FROM sources
    UNION ALL
    SELECT jsonb_build_array('event',id,journal_date,kind,amount)::text FROM events
  ), candidates AS (
    SELECT * FROM sources WHERE cursor_code IS NULL OR (code,id)>(cursor_code,cursor_id)
    ORDER BY code,id LIMIT 201
  ), assets AS (SELECT * FROM candidates ORDER BY code,id LIMIT 200), changes AS (
    SELECT f.id,ev.journal_date,
      CASE ev.kind WHEN 'disposal' THEN -f.cost WHEN 'reverse_disposal' THEN f.cost ELSE 0 END AS cost_delta,
      CASE ev.kind WHEN 'depreciation' THEN ev.amount WHEN 'reverse_depreciation' THEN -ev.amount
        WHEN 'disposal' THEN -(f.cost-ev.amount) WHEN 'reverse_disposal' THEN f.cost-ev.amount END AS accum_delta,
      ev.kind FROM assets f JOIN events ev ON ev.id=f.id
  ), amounts AS (
    SELECT f.id,f.code,f.name,
      (CASE WHEN f.basis_date<from_on THEN f.cost ELSE 0 END + coalesce(sum(c.cost_delta) FILTER (WHERE c.journal_date<from_on),0)) AS opening_cost,
      (CASE WHEN f.basis_date>=from_on THEN f.cost ELSE 0 END) AS additions,
      coalesce(sum(c.cost_delta) FILTER (WHERE c.journal_date>=from_on),0) AS disposals,
      (CASE WHEN f.opening_date<from_on THEN f.opening_accumulated ELSE 0 END + coalesce(sum(c.accum_delta) FILTER (WHERE c.journal_date<from_on),0)) AS opening_accum,
      (CASE WHEN f.opening_date>=from_on AND f.opening_date<=to_on THEN f.opening_accumulated ELSE 0 END) AS opening_adjustment,
      coalesce(sum(c.accum_delta) FILTER (WHERE c.journal_date>=from_on AND c.kind IN ('depreciation','reverse_depreciation')),0) AS depreciation,
      coalesce(sum(c.accum_delta) FILTER (WHERE c.journal_date>=from_on AND c.kind IN ('disposal','reverse_disposal')),0) AS disposal_accum
    FROM assets f LEFT JOIN changes c ON c.id=f.id
    GROUP BY f.id,f.code,f.name,f.cost,f.basis_date,f.opening_date,f.opening_accumulated
  )
  SELECT jsonb_build_object('startsOn',from_on,'endsOn',to_on,
    'revision',(SELECT md5(coalesce(string_agg(value,E'\n' ORDER BY value),'')) FROM revision_inputs),
    'rows',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'code',code,'name',name,
      'openingCost',opening_cost::text,'additions',additions::text,'disposals',disposals::text,
      'closingCost',(opening_cost+additions+disposals)::text,'openingAccum',opening_accum::text,
      'openingAdjustment',opening_adjustment::text,'depreciation',depreciation::text,'disposalAccum',disposal_accum::text,
      'closingAccum',(opening_accum+opening_adjustment+depreciation+disposal_accum)::text,
      'bookValue',(opening_cost+additions+disposals-opening_accum-opening_adjustment-depreciation-disposal_accum)::text
    ) ORDER BY code,id) FROM amounts),'[]'::jsonb),
    'nextCursor',CASE WHEN (SELECT count(*) FROM candidates)>200 THEN
      (SELECT jsonb_build_object('code',code,'id',id) FROM assets ORDER BY code DESC,id DESC LIMIT 1) ELSE NULL END));
END $$;
REVOKE ALL ON FUNCTION public.accounting_fixed_asset_rollforward_page(uuid,uuid,text,uuid,date,date,text,uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_fixed_asset_rollforward_page(uuid,uuid,text,uuid,date,date,text,uuid) TO service_role;
COMMIT;
