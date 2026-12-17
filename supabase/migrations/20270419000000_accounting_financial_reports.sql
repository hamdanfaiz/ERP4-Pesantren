-- Versioned financial presentation, direct cash-flow classification and report snapshots.
BEGIN;
CREATE TABLE public.accounting_report_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  version integer NOT NULL CHECK (version>0), name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  profile text NOT NULL CHECK (profile='pesantren_2024'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved')),
  created_by uuid NOT NULL, approved_by uuid, approved_at timestamptz,
  UNIQUE (tenant_id,entity_id,id), UNIQUE (tenant_id,entity_id,version),
  FOREIGN KEY (tenant_id,entity_id) REFERENCES public.accounting_entities(tenant_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK ((status='draft' AND approved_by IS NULL AND approved_at IS NULL) OR
    (status='approved' AND approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE TABLE public.accounting_report_mappings (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, template_id uuid NOT NULL, account_id uuid NOT NULL, fund_id uuid,
  section text NOT NULL CHECK (section IN ('asset','liability','net_without','net_with','income_without','income_with','expense_without','expense_with')),
  label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 160), is_cash boolean NOT NULL DEFAULT false,
  UNIQUE NULLS NOT DISTINCT (tenant_id,entity_id,template_id,account_id,fund_id),
  FOREIGN KEY (tenant_id,entity_id,template_id) REFERENCES public.accounting_report_templates(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,fund_id) REFERENCES public.accounting_funds(tenant_id,entity_id,id),
  CHECK (NOT is_cash OR section='asset')
);
CREATE TABLE public.accounting_cashflow_tags (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, journal_id uuid NOT NULL, line_no integer NOT NULL,
  version integer NOT NULL CHECK (version>0), category text NOT NULL CHECK (category IN ('operating','investing','financing','internal')),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 1000), actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,entity_id,journal_id,line_no,version),
  FOREIGN KEY (tenant_id,entity_id,journal_id,line_no) REFERENCES public.accounting_journal_lines(tenant_id,entity_id,journal_id,line_no),
  FOREIGN KEY (tenant_id,actor_id) REFERENCES public.profiles(tenant_id,user_id)
);
CREATE TABLE public.accounting_report_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL, template_id uuid NOT NULL,
  period_id uuid NOT NULL, unit_id uuid, fund_id uuid, notes text NOT NULL CHECK (length(btrim(notes)) BETWEEN 3 AND 20000),
  snapshot jsonb NOT NULL, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  approved_by uuid, approved_at timestamptz,
  UNIQUE (tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,template_id) REFERENCES public.accounting_report_templates(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,period_id) REFERENCES public.accounting_periods(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,unit_id) REFERENCES public.accounting_entity_units(tenant_id,entity_id,unit_id),
  FOREIGN KEY (tenant_id,entity_id,fund_id) REFERENCES public.accounting_funds(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK ((approved_by IS NULL AND approved_at IS NULL) OR (approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['accounting_report_templates','accounting_report_mappings','accounting_cashflow_tags','accounting_report_runs'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',n);
  END LOOP;
END $$;
CREATE FUNCTION public.accounting_report_preview(t uuid,a uuid,r text,e uuid,template uuid,period uuid,unit uuid,fund uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE p public.accounting_periods%ROWTYPE; tpl public.accounting_report_templates%ROWTYPE; x record;
  rows jsonb:='[]'; cash_rows jsonb:='[]'; unresolved integer:=0; untagged integer:=0; invalid_internal integer:=0;
  assets numeric:=0; liabilities numeric:=0; net numeric:=0; income numeric:=0; expense numeric:=0;
  opening_cash numeric:=0; closing_cash numeric:=0; flow numeric:=0; sign numeric;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  SELECT * INTO tpl FROM public.accounting_report_templates WHERE tenant_id=t AND entity_id=e AND id=template AND status='approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'Templat disetujui tidak ditemukan' USING ERRCODE='55000'; END IF;
  SELECT * INTO p FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e AND id=period;
  IF NOT FOUND THEN RAISE EXCEPTION 'Periode tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF unit IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.accounting_entity_units WHERE tenant_id=t AND entity_id=e AND unit_id=unit)
    OR fund IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.accounting_funds WHERE tenant_id=t AND entity_id=e AND id=fund) THEN
    RAISE EXCEPTION 'Dimensi laporan tidak valid' USING ERRCODE='22023'; END IF;
  FOR x IN
    SELECT l.account_id,l.fund_id,ac.code,ac.name,ac.kind,m.section,m.label,m.is_cash,
      coalesce(sum(l.debit-l.credit) FILTER (WHERE j.journal_date<p.starts_on),0) AS opening,
      coalesce(sum(l.debit-l.credit) FILTER (WHERE j.journal_date>=p.starts_on),0) AS movement
    FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(l.tenant_id,l.entity_id,l.account_id)
    LEFT JOIN LATERAL (SELECT section,label,is_cash FROM public.accounting_report_mappings m
      WHERE m.tenant_id=t AND m.entity_id=e AND m.template_id=template AND m.account_id=l.account_id
        AND (m.fund_id IS NULL OR m.fund_id=l.fund_id) ORDER BY (m.fund_id IS NOT NULL) DESC LIMIT 1) m ON true
    WHERE l.tenant_id=t AND l.entity_id=e AND j.status='posted' AND j.journal_date<=p.ends_on
      AND (unit IS NULL OR l.unit_id=unit) AND (fund IS NULL OR l.fund_id=fund)
    GROUP BY l.account_id,l.fund_id,ac.code,ac.name,ac.kind,m.section,m.label,m.is_cash
    ORDER BY ac.code,l.fund_id
  LOOP
    IF x.section IS NULL THEN unresolved:=unresolved+1; CONTINUE; END IF;
    sign:=CASE WHEN x.kind IN ('asset','expense') THEN 1 ELSE -1 END;
    rows:=rows||jsonb_build_array(jsonb_build_object('accountId',x.account_id,'fundId',x.fund_id,'code',x.code,
      'name',x.name,'section',x.section,'label',x.label,'opening',(x.opening*sign)::text,
      'movement',(x.movement*sign)::text,'closing',((x.opening+x.movement)*sign)::text));
    IF x.section='asset' THEN assets:=assets+x.opening+x.movement;
      IF x.is_cash THEN opening_cash:=opening_cash+x.opening; closing_cash:=closing_cash+x.opening+x.movement; END IF;
    ELSIF x.section='liability' THEN liabilities:=liabilities-x.opening-x.movement;
    ELSIF x.section IN ('net_without','net_with','income_without','income_with') THEN net:=net-x.opening-x.movement;
    ELSIF x.section IN ('expense_without','expense_with') THEN net:=net-x.opening-x.movement;
    END IF;
    IF x.section IN ('income_without','income_with') THEN income:=income-x.movement; END IF;
    IF x.section IN ('expense_without','expense_with') THEN expense:=expense+x.movement; END IF;
  END LOOP;
  FOR x IN
    SELECT l.journal_id,l.line_no,l.debit,l.credit,tag.category
    FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    JOIN LATERAL (SELECT is_cash FROM public.accounting_report_mappings m WHERE m.tenant_id=t AND m.entity_id=e
      AND m.template_id=template AND m.account_id=l.account_id AND (m.fund_id IS NULL OR m.fund_id=l.fund_id)
      ORDER BY (m.fund_id IS NOT NULL) DESC LIMIT 1) m ON m.is_cash
    LEFT JOIN LATERAL (SELECT category FROM public.accounting_cashflow_tags z WHERE
      (z.tenant_id,z.entity_id,z.journal_id,z.line_no)=(l.tenant_id,l.entity_id,l.journal_id,l.line_no)
      ORDER BY z.version DESC LIMIT 1) tag ON true
    WHERE l.tenant_id=t AND l.entity_id=e AND j.status='posted' AND j.journal_date BETWEEN p.starts_on AND p.ends_on
      AND (unit IS NULL OR l.unit_id=unit) AND (fund IS NULL OR l.fund_id=fund)
    ORDER BY j.journal_date,j.id,l.line_no
  LOOP
    IF x.category IS NULL THEN untagged:=untagged+1; CONTINUE; END IF;
    cash_rows:=cash_rows||jsonb_build_array(jsonb_build_object('journalId',x.journal_id,'lineNo',x.line_no,
      'category',x.category,'receipt',x.debit::text,'payment',x.credit::text));
    IF x.category<>'internal' THEN flow:=flow+x.debit-x.credit; END IF;
  END LOOP;
  SELECT count(*) INTO invalid_internal FROM (
    SELECT (item->>'journalId') FROM jsonb_array_elements(cash_rows) item WHERE item->>'category'='internal'
    GROUP BY 1 HAVING sum((item->>'receipt')::numeric-(item->>'payment')::numeric)<>0
  ) q;
  RETURN jsonb_build_object('profile',tpl.profile,'templateId',template,'templateVersion',tpl.version,
    'periodId',period,'startsOn',p.starts_on,'endsOn',p.ends_on,'unitId',unit,'fundId',fund,'rows',rows,'cashFlows',cash_rows,
    'assets',assets::text,'liabilities',liabilities::text,'netAssetsIncludingResult',net::text,
    'periodIncome',income::text,'periodExpense',expense::text,'openingCash',opening_cash::text,'closingCash',closing_cash::text,
    'classifiedCashFlow',flow::text,'unmapped',unresolved,'untaggedCash',untagged,'invalidInternal',invalid_internal,
    'balanced',assets=liabilities+net,'cashReconciled',closing_cash-opening_cash=flow);
END $$;

CREATE FUNCTION public.accounting_report_snapshot(t uuid,a uuid,r text,e uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object(
    'templates',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.version DESC) FROM public.accounting_report_templates x WHERE tenant_id=t AND entity_id=e),'[]'::jsonb),
    'mappings',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM public.accounting_report_mappings x WHERE tenant_id=t AND entity_id=e),'[]'::jsonb),
    'runs',coalesce((SELECT jsonb_agg(to_jsonb(x)-'snapshot' ORDER BY x.created_at DESC) FROM
      (SELECT * FROM public.accounting_report_runs WHERE tenant_id=t AND entity_id=e ORDER BY created_at DESC LIMIT 100) x),'[]'::jsonb)
  );
END $$;

CREATE FUNCTION public.accounting_report_run(t uuid,a uuid,r text,e uuid,report uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  SELECT to_jsonb(x) INTO result FROM public.accounting_report_runs x WHERE tenant_id=t AND entity_id=e AND id=report;
  IF NOT FOUND THEN RAISE EXCEPTION 'Laporan tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN result;
END $$;

CREATE FUNCTION public.accounting_report_mutate(t uuid,a uuid,r text,req uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(payload->>'entityId')::uuid; act text:=payload->>'action'; obj uuid; v integer; m jsonb; ac public.accounting_accounts%ROWTYPE;
  template public.accounting_report_templates%ROWTYPE; run public.accounting_report_runs%ROWTYPE;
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
    SELECT coalesce(max(version),0)+1 INTO v FROM public.accounting_report_templates WHERE tenant_id=t AND entity_id=e;
    INSERT INTO public.accounting_report_templates(tenant_id,entity_id,version,name,profile,created_by)
      VALUES(t,e,v,btrim(payload->>'name'),'pesantren_2024',a) RETURNING id INTO obj;
    FOR m IN SELECT value FROM jsonb_array_elements(payload->'mappings') LOOP
      SELECT * INTO ac FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=(m->>'accountId')::uuid;
      IF NOT FOUND OR NOT ac.posting_allowed OR NOT ac.active OR NOT (
        (ac.kind='asset' AND m->>'section'='asset') OR (ac.kind='liability' AND m->>'section'='liability') OR
        (ac.kind='net_asset' AND m->>'section' IN ('net_without','net_with')) OR
        (ac.kind='income' AND m->>'section' IN ('income_without','income_with')) OR
        (ac.kind='expense' AND m->>'section' IN ('expense_without','expense_with'))
      ) THEN RAISE EXCEPTION 'Klasifikasi akun laporan tidak valid' USING ERRCODE='23514'; END IF;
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
    IF snap IS DISTINCT FROM run.snapshot THEN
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
REVOKE ALL ON FUNCTION public.accounting_report_preview(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid),
  public.accounting_report_snapshot(uuid,uuid,text,uuid),public.accounting_report_run(uuid,uuid,text,uuid,uuid),public.accounting_report_mutate(uuid,uuid,text,uuid,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_report_preview(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid),
  public.accounting_report_snapshot(uuid,uuid,text,uuid),public.accounting_report_run(uuid,uuid,text,uuid,uuid),public.accounting_report_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
