-- Include reviewed release disclosures in new non-profit report snapshots.
-- Previously approved snapshots remain immutable.
BEGIN;
ALTER FUNCTION public.accounting_report_preview(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid)
  RENAME TO accounting_report_preview_base;
REVOKE ALL ON FUNCTION public.accounting_report_preview_base(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid)
  FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.accounting_report_preview(t uuid,a uuid,r text,e uuid,template uuid,period uuid,unit uuid,fund uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE snap jsonb; disclosures jsonb; starts date; ends date;
BEGIN
  snap:=public.accounting_report_preview_base(t,a,r,e,template,period,unit,fund);
  IF snap->>'profile'<>'pesantren_2024' THEN RETURN snap; END IF;
  starts:=(snap->>'startsOn')::date; ends:=(snap->>'endsOn')::date;
  WITH source AS (
    SELECT q.id,q.amount,q.evidence,j.number,j.journal_date,rev.journal_date reversal_date,
      f.name from_fund,g.name to_fund
    FROM public.accounting_restricted_releases q JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(t,e,q.journal_id)
      JOIN public.accounting_journal_lines d ON (d.tenant_id,d.entity_id,d.journal_id,d.line_no)=(t,e,j.id,q.debit_line_no)
      JOIN public.accounting_journal_lines c ON (c.tenant_id,c.entity_id,c.journal_id,c.line_no)=(t,e,j.id,q.credit_line_no)
      JOIN public.accounting_funds f ON (f.tenant_id,f.entity_id,f.id)=(t,e,d.fund_id)
      JOIN public.accounting_funds g ON (g.tenant_id,g.entity_id,g.id)=(t,e,c.fund_id)
      LEFT JOIN public.accounting_journals rev ON (rev.tenant_id,rev.entity_id,rev.reversal_of)=(t,e,j.id) AND rev.status='posted'
    WHERE q.tenant_id=t AND q.entity_id=e AND q.status='approved' AND j.status='posted'
      AND ((unit IS NULL OR d.unit_id=unit) AND (fund IS NULL OR d.fund_id=fund)
        OR (unit IS NULL OR c.unit_id=unit) AND (fund IS NULL OR c.fund_id=fund))
      AND (j.journal_date BETWEEN starts AND ends OR rev.journal_date BETWEEN starts AND ends)
  ), events AS (
    SELECT id,number,journal_date event_date,from_fund,to_fund,evidence,amount,'Pelepasan' movement FROM source
      WHERE journal_date BETWEEN starts AND ends
    UNION ALL
    SELECT id,number,reversal_date,from_fund,to_fund,evidence,-amount,'Pembalikan' FROM source
      WHERE reversal_date BETWEEN starts AND ends
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'number',number,'date',event_date,'fromFund',from_fund,
    'toFund',to_fund,'evidence',evidence,'amount',amount::text,'movement',movement) ORDER BY event_date,number,id),'[]'::jsonb)
    INTO disclosures FROM (SELECT * FROM events LIMIT 5001) s;
  IF jsonb_array_length(disclosures)>5000 THEN RAISE EXCEPTION 'Pengungkapan melampaui batas laporan' USING ERRCODE='55000'; END IF;
  -- Omit an empty field so older snapshots without disclosures remain comparable.
  IF jsonb_array_length(disclosures)>0 THEN RETURN snap||jsonb_build_object('releaseDisclosures',disclosures); END IF;
  RETURN snap;
END $$;
REVOKE ALL ON FUNCTION public.accounting_report_preview(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_report_preview(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid) TO service_role;
COMMIT;
