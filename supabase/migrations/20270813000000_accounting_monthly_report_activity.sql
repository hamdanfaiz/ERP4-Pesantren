BEGIN;

-- Extend new snapshots with monthly activity. Existing approved reports remain unchanged.
ALTER FUNCTION public.accounting_report_preview(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid)
  RENAME TO accounting_report_preview_before_monthly_activity;
REVOKE ALL ON FUNCTION public.accounting_report_preview_before_monthly_activity(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.accounting_report_preview(t uuid,a uuid,r text,e uuid,template uuid,period uuid,unit uuid,fund uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE snap jsonb; starts date; ends date; activity jsonb;
BEGIN
  -- The existing preview validates the actor, tenant, template and dimensions.
  snap:=public.accounting_report_preview_before_monthly_activity(t,a,r,e,template,period,unit,fund);
  starts:=(snap->>'startsOn')::date; ends:=(snap->>'endsOn')::date;
  IF starts IS NULL OR ends IS NULL OR ends < starts
    OR (extract(year FROM ends)-extract(year FROM starts))*12 + extract(month FROM ends)-extract(month FROM starts) >= 120 THEN
    RETURN snap;
  END IF;
  WITH monthly AS (
    SELECT date_trunc('month',j.journal_date)::date AS month,
      coalesce(sum(l.credit-l.debit) FILTER (WHERE m.section IN ('income','income_without','income_with')),0) AS income,
      coalesce(sum(l.debit-l.credit) FILTER (WHERE m.section IN ('expense','expense_without','expense_with')),0) AS expense,
      count(*) AS lines
    FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    JOIN LATERAL (SELECT section FROM public.accounting_report_mappings m
      WHERE m.tenant_id=t AND m.entity_id=e AND m.template_id=template AND m.account_id=l.account_id
        AND (m.fund_id IS NULL OR m.fund_id=l.fund_id)
      ORDER BY (m.fund_id IS NOT NULL) DESC LIMIT 1) m ON true
    WHERE l.tenant_id=t AND l.entity_id=e AND j.status='posted' AND j.journal_date BETWEEN starts AND ends
      AND (unit IS NULL OR l.unit_id=unit) AND (fund IS NULL OR l.fund_id=fund)
      AND m.section IN ('income','income_without','income_with','expense','expense_without','expense_with')
    GROUP BY 1
  )
  SELECT jsonb_agg(jsonb_build_object('month',g.month::date,'income',coalesce(m.income,0)::text,
    'expense',coalesce(m.expense,0)::text,'lines',coalesce(m.lines,0)) ORDER BY g.month)
    INTO activity FROM generate_series(date_trunc('month',starts::timestamp),date_trunc('month',ends::timestamp),interval '1 month') g(month)
    LEFT JOIN monthly m ON m.month=g.month::date;
  RETURN snap||jsonb_build_object('monthlyActivity',activity);
END $$;
REVOKE ALL ON FUNCTION public.accounting_report_preview(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.accounting_report_preview(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid) TO service_role;

-- Keep approval of unchanged legacy snapshots compatible.
CREATE OR REPLACE FUNCTION public.accounting_report_mutate(t uuid,a uuid,r text,req uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(payload->>'entityId')::uuid; act text:=payload->>'action'; obj uuid; v integer; m jsonb; ac public.accounting_accounts%ROWTYPE;
  profile_name text; template public.accounting_report_templates%ROWTYPE; run public.accounting_report_runs%ROWTYPE;
  prev public.accounting_requests%ROWTYPE; result jsonb; snap jsonb; j public.accounting_journals%ROWTYPE;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prev FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prev.actor_id<>a OR prev.payload<>payload THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prev.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  CASE act
  WHEN 'create_template' THEN
    IF jsonb_typeof(payload->'mappings') IS DISTINCT FROM 'array' OR jsonb_array_length(payload->'mappings') NOT BETWEEN 1 AND 1000 THEN
      RAISE EXCEPTION 'Pemetaan laporan diperlukan' USING ERRCODE='22023'; END IF;
    profile_name:=coalesce(nullif(payload->>'profile',''),'pesantren_2024');
    IF profile_name NOT IN ('pesantren_2024','sak_emkm','sak_ep') THEN
      RAISE EXCEPTION 'Profil laporan tidak valid' USING ERRCODE='22023'; END IF;
    SELECT coalesce(max(version),0)+1 INTO v FROM public.accounting_report_templates WHERE tenant_id=t AND entity_id=e;
    INSERT INTO public.accounting_report_templates(tenant_id,entity_id,version,name,profile,created_by)
      VALUES(t,e,v,btrim(payload->>'name'),profile_name,a) RETURNING id INTO obj;
    FOR m IN SELECT value FROM jsonb_array_elements(payload->'mappings') LOOP
      SELECT * INTO ac FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=(m->>'accountId')::uuid;
      IF NOT FOUND OR NOT ac.posting_allowed OR NOT ac.active OR NOT (
        (ac.kind='asset' AND m->>'section'='asset') OR (ac.kind='liability' AND m->>'section'='liability') OR
        (ac.kind='net_asset' AND m->>'section' IN ('net_without','net_with','equity')) OR
        (ac.kind='income' AND m->>'section' IN ('income_without','income_with','income','oci')) OR
        (ac.kind='expense' AND m->>'section' IN ('expense_without','expense_with','expense','oci'))
      ) THEN RAISE EXCEPTION 'Klasifikasi akun laporan tidak valid' USING ERRCODE='23514'; END IF;
      IF (profile_name='sak_emkm' AND m->>'section' NOT IN ('asset','liability','equity','income','expense'))
        OR (profile_name='sak_ep' AND m->>'section' NOT IN ('asset','liability','equity','income','expense','oci'))
        OR (profile_name='pesantren_2024' AND m->>'section' NOT IN ('asset','liability','net_without','net_with','income_without','income_with','expense_without','expense_with')) THEN
        RAISE EXCEPTION 'Kelompok akun tidak sesuai profil laporan' USING ERRCODE='23514'; END IF;
      INSERT INTO public.accounting_report_mappings VALUES(t,e,obj,ac.id,nullif(m->>'fundId','')::uuid,
        m->>'section',btrim(m->>'label'),coalesce((m->>'isCash')::boolean,false));
    END LOOP;
  WHEN 'approve_template' THEN
    IF NOT EXISTS (SELECT 1 FROM public.accounting_report_mappings WHERE tenant_id=t AND entity_id=e
      AND template_id=(payload->>'id')::uuid AND is_cash) THEN
      RAISE EXCEPTION 'Tetapkan minimal satu akun kas pada templat' USING ERRCODE='55000'; END IF;
    UPDATE public.accounting_report_templates SET status='approved',approved_by=a,approved_at=now()
      WHERE tenant_id=t AND entity_id=e AND id=(payload->>'id')::uuid AND status='draft' AND created_by<>a RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Templat harus disetujui pengguna lain' USING ERRCODE='55000'; END IF;
  WHEN 'tag_cashflow' THEN
    SELECT * INTO j FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e AND id=(payload->>'journalId')::uuid AND status='posted';
    IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e AND id=j.period_id AND status='open') THEN
      RAISE EXCEPTION 'Jurnal harus terposting pada periode terbuka' USING ERRCODE='55000'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.accounting_journal_lines l JOIN public.accounting_accounts acct
      ON (acct.tenant_id,acct.entity_id,acct.id)=(l.tenant_id,l.entity_id,l.account_id)
      WHERE l.tenant_id=t AND l.entity_id=e AND l.journal_id=j.id AND l.line_no=(payload->>'lineNo')::integer AND acct.kind='asset') THEN
      RAISE EXCEPTION 'Baris aset tidak ditemukan' USING ERRCODE='P0002'; END IF;
    SELECT coalesce(max(version),0)+1 INTO v FROM public.accounting_cashflow_tags WHERE tenant_id=t AND entity_id=e
      AND journal_id=j.id AND line_no=(payload->>'lineNo')::integer;
    INSERT INTO public.accounting_cashflow_tags VALUES(t,e,j.id,(payload->>'lineNo')::integer,v,payload->>'category',btrim(payload->>'reason'),a,now());
    obj:=j.id;
  WHEN 'save_report' THEN
    IF NOT EXISTS (SELECT 1 FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e AND id=(payload->>'periodId')::uuid AND status='closed') THEN
      RAISE EXCEPTION 'Tutup periode sebelum menyimpan laporan' USING ERRCODE='55000'; END IF;
    snap:=public.accounting_report_preview(t,a,r,e,(payload->>'templateId')::uuid,(payload->>'periodId')::uuid,
      nullif(payload->>'unitId','')::uuid,nullif(payload->>'fundId','')::uuid);
    IF (snap->>'unmapped')::integer<>0 OR (snap->>'untaggedCash')::integer<>0 OR (snap->>'invalidInternal')::integer<>0
      OR NOT (snap->>'balanced')::boolean OR NOT (snap->>'cashReconciled')::boolean THEN
      RAISE EXCEPTION 'Laporan belum direkonsiliasi' USING ERRCODE='55000'; END IF;
    INSERT INTO public.accounting_report_runs(tenant_id,entity_id,template_id,period_id,unit_id,fund_id,notes,snapshot,created_by)
      VALUES(t,e,(payload->>'templateId')::uuid,(payload->>'periodId')::uuid,nullif(payload->>'unitId','')::uuid,
        nullif(payload->>'fundId','')::uuid,btrim(payload->>'notes'),snap,a) RETURNING id INTO obj;
  WHEN 'approve_report' THEN
    SELECT * INTO run FROM public.accounting_report_runs WHERE tenant_id=t AND entity_id=e AND id=(payload->>'id')::uuid;
    IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e
      AND id=run.period_id AND status='closed') THEN
      RAISE EXCEPTION 'Periode laporan harus tetap tertutup' USING ERRCODE='55000'; END IF;
    snap:=public.accounting_report_preview(t,a,r,e,run.template_id,run.period_id,run.unit_id,run.fund_id);
    -- Older pending snapshots predate monthly activity. Compare their original fields.
    IF (CASE WHEN run.snapshot ? 'monthlyActivity' THEN snap ELSE snap - 'monthlyActivity' END) IS DISTINCT FROM run.snapshot THEN
      RAISE EXCEPTION 'Laporan berubah. Buat laporan baru untuk disetujui' USING ERRCODE='55000'; END IF;
    UPDATE public.accounting_report_runs SET approved_by=a,approved_at=now() WHERE tenant_id=t AND entity_id=e
      AND id=(payload->>'id')::uuid AND approved_by IS NULL AND created_by<>a RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Laporan harus disetujui pengguna lain' USING ERRCODE='55000'; END IF;
  ELSE RAISE EXCEPTION 'Tindakan tidak dikenal' USING ERRCODE='22023';
  END CASE;
  result:=jsonb_build_object('success',true,'id',obj,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,payload,result);
  RETURN result;
END $$;
COMMIT;
