BEGIN;

-- Read-only diagnostics use the same validation and mapping precedence as the preview.
CREATE FUNCTION public.accounting_report_mapping_diagnostics(
  t uuid, a uuid, r text, e uuid, template uuid, period uuid, unit uuid, fund uuid, page_offset integer
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE snap jsonb; starts date; ends date; items jsonb;
BEGIN
  IF page_offset IS NULL OR page_offset < 0 OR page_offset > 1000000 THEN
    RAISE EXCEPTION 'Halaman tidak valid' USING ERRCODE='22023';
  END IF;
  snap:=public.accounting_report_preview(t,a,r,e,template,period,unit,fund);
  starts:=(snap->>'startsOn')::date; ends:=(snap->>'endsOn')::date;
  WITH missing AS (
    SELECT DISTINCT l.account_id, l.fund_id, ac.code, ac.name
    FROM public.accounting_journal_lines l
    JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(l.tenant_id,l.entity_id,l.account_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND j.status='posted' AND j.journal_date<=ends
      AND (unit IS NULL OR l.unit_id=unit) AND (fund IS NULL OR l.fund_id=fund)
      AND NOT EXISTS (SELECT 1 FROM public.accounting_report_mappings m
        WHERE m.tenant_id=t AND m.entity_id=e AND m.template_id=template AND m.account_id=l.account_id
          AND (m.fund_id IS NULL OR m.fund_id=l.fund_id))
  ), page AS (
    SELECT * FROM missing ORDER BY code, fund_id NULLS FIRST, account_id LIMIT 50 OFFSET page_offset
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('accountId',account_id,'fundId',fund_id,'code',code,'name',name)
    ORDER BY code,fund_id NULLS FIRST,account_id),'[]'::jsonb) INTO items FROM page;
  RETURN jsonb_build_object('rows',items,'total',(snap->>'unmapped')::integer,'offset',page_offset);
END $$;
REVOKE ALL ON FUNCTION public.accounting_report_mapping_diagnostics(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid,integer)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.accounting_report_mapping_diagnostics(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid,integer)
  TO service_role;
COMMIT;
