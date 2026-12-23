BEGIN;

-- Keep journal reads behind the same actor and tenant checks as other accounting APIs.
CREATE FUNCTION public.accounting_journal_page(t uuid, a uuid, r text, e uuid, p uuid,
  off integer, term text, st text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE result jsonb; q text := btrim(coalesce(term, ''));
BEGIN
  PERFORM public.accounting_check_actor(t, a, r);
  IF off IS NULL OR off < 0 OR off > 2147483547 OR length(q) > 100
     OR st IS NULL OR st NOT IN ('', 'draft', 'posted') THEN
    RAISE EXCEPTION 'Parameter daftar jurnal tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id = t AND id = e)
     OR (p IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.accounting_periods WHERE tenant_id = t AND entity_id = e AND id = p
     )) THEN
    RAISE EXCEPTION 'Badan hukum atau periode tidak ditemukan' USING ERRCODE = 'P0002';
  END IF;
  WITH page AS (
    SELECT id, number, journal_date, description, status, kind, created_by
    FROM public.accounting_journals
    WHERE tenant_id = t AND entity_id = e AND (p IS NULL OR period_id = p)
      AND (st = '' OR status = st)
      AND (q = '' OR CASE WHEN q ~ '^[0-9]{1,18}$'
        THEN number::text = q ELSE strpos(lower(description), lower(q)) > 0 END)
    ORDER BY journal_date DESC, number DESC, id DESC LIMIT 101 OFFSET off
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'number', number::text, 'journal_date', journal_date,
    'description', description, 'status', status, 'kind', kind, 'created_by', created_by
  ) ORDER BY journal_date DESC, number DESC, id DESC), '[]'::jsonb)
  INTO result FROM page;
  RETURN jsonb_build_object('rows', result);
END $$;

REVOKE ALL ON FUNCTION public.accounting_journal_page(uuid,uuid,text,uuid,uuid,integer,text,text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.accounting_journal_page(uuid,uuid,text,uuid,uuid,integer,text,text)
  TO service_role;
COMMIT;
