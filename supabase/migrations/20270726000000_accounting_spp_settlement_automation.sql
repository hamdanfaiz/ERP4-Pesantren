-- Opt-in preparation of settlement drafts for new, verified tuition receipts.
BEGIN;
CREATE TABLE public.accounting_spp_automation (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, rule_id uuid NOT NULL,
  generation uuid NOT NULL, enabled boolean NOT NULL, configured_by uuid NOT NULL,
  configured_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,entity_id),
  FOREIGN KEY (tenant_id,entity_id,rule_id) REFERENCES public.accounting_spp_rules(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,configured_by) REFERENCES public.profiles(tenant_id,user_id)
);
CREATE TABLE public.accounting_spp_automation_jobs (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, source_id uuid NOT NULL,
  generation uuid NOT NULL, rule_id uuid NOT NULL, actor_id uuid NOT NULL, source_date date NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','review')),
  attempts integer NOT NULL DEFAULT 0, journal_id uuid, reason text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(), next_attempt timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,source_id),
  FOREIGN KEY (tenant_id,entity_id) REFERENCES public.accounting_entities(tenant_id,id),
  FOREIGN KEY (tenant_id,entity_id,rule_id) REFERENCES public.accounting_spp_rules(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,actor_id) REFERENCES public.profiles(tenant_id,user_id)
);
CREATE INDEX accounting_spp_automation_due ON public.accounting_spp_automation_jobs(next_attempt,created_at)
  WHERE status='pending';
ALTER TABLE public.accounting_spp_automation ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_spp_automation FORCE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_spp_automation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_spp_automation_jobs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.accounting_spp_automation,public.accounting_spp_automation_jobs
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.accounting_check_spp_automation_actor(t uuid,a uuid,r text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE permissions jsonb; key text;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF r='super_admin' THEN RETURN; END IF;
  SELECT module_permissions INTO permissions FROM public.profiles WHERE tenant_id=t AND user_id=a FOR SHARE;
  FOREACH key IN ARRAY ARRAY['erp','erp.tab.accounting','erp.action.manage-accounting',
      'erp.action.create-journal','erp.field.accounting-amounts'] LOOP
    IF permissions ? key AND (permissions->key) IS DISTINCT FROM 'true'::jsonb THEN
      RAISE EXCEPTION 'Izin otomatisasi tidak tersedia' USING ERRCODE='42501'; END IF;
  END LOOP;
END $$;

CREATE FUNCTION public.accounting_spp_automation_set(t uuid,a uuid,r text,req uuid,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(p->>'entityId')::uuid; rule uuid:=(p->>'ruleId')::uuid;
  enabled_value boolean; previous public.accounting_requests%ROWTYPE; result jsonb;
BEGIN
  PERFORM public.accounting_check_spp_automation_actor(t,a,r);
  IF req IS NULL OR p->>'action' IS DISTINCT FROM 'configure_settlement_automation'
    OR jsonb_typeof(p->'enabled') IS DISTINCT FROM 'boolean' THEN
    RAISE EXCEPTION 'Pengaturan otomatisasi tidak valid' USING ERRCODE='22023'; END IF;
  enabled_value:=(p->>'enabled')::boolean;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO previous FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF previous.actor_id<>a OR previous.payload<>p THEN
      RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN previous.result || '{"alreadyApplied":true}'::jsonb;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_spp_rules WHERE tenant_id=t AND entity_id=e
    AND id=rule AND event='settlement' AND status='approved') THEN
    RAISE EXCEPTION 'Aturan pelunasan disetujui tidak ditemukan' USING ERRCODE='55000'; END IF;
  INSERT INTO public.accounting_spp_automation(tenant_id,entity_id,rule_id,generation,enabled,configured_by)
    VALUES(t,e,rule,gen_random_uuid(),enabled_value,a)
    ON CONFLICT (tenant_id,entity_id) DO UPDATE SET rule_id=excluded.rule_id,generation=excluded.generation,
      enabled=excluded.enabled,configured_by=excluded.configured_by,configured_at=clock_timestamp();
  result:=jsonb_build_object('success',true,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,p,result);
  RETURN result;
END $$;

CREATE FUNCTION public.accounting_spp_automation_snapshot(t uuid,a uuid,r text,e uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object('config',(SELECT to_jsonb(c) FROM public.accounting_spp_automation c
      WHERE c.tenant_id=t AND c.entity_id=e),
    'jobs',coalesce((SELECT jsonb_agg(to_jsonb(j) ORDER BY j.created_at DESC) FROM (
      SELECT source_id,source_date,status,attempts,journal_id,reason,created_at
      FROM public.accounting_spp_automation_jobs WHERE tenant_id=t AND entity_id=e
      ORDER BY created_at DESC,source_id DESC LIMIT 20) j),'[]'::jsonb));
END $$;

CREATE FUNCTION public.accounting_queue_spp_settlement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE cfg record; d date;
BEGIN
  IF NEW.source_type<>'bill' OR NEW.entry_type<>'income' THEN RETURN NEW; END IF;
  SELECT c.*,r.effective_on,coalesce(i.business_date,
    timezone(CASE WHEN EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=t.time_zone)
      THEN t.time_zone ELSE 'Asia/Jakarta' END,NEW.posted_at)::date) AS business_date
  INTO cfg FROM public.finance_bills b
  JOIN public.accounting_entity_units u ON (u.tenant_id,u.unit_id)=(b.tenant_id,b.organization_unit_id)
  JOIN public.accounting_spp_automation c ON (c.tenant_id,c.entity_id)=(u.tenant_id,u.entity_id) AND c.enabled
  JOIN public.accounting_spp_rules r ON (r.tenant_id,r.entity_id,r.id)=(c.tenant_id,c.entity_id,c.rule_id)
  JOIN public.tenants t ON t.id=b.tenant_id
  LEFT JOIN public.finance_bill_installments i ON (i.tenant_id,i.id)=(NEW.tenant_id,NEW.installment_id)
  WHERE b.tenant_id=NEW.tenant_id AND b.id=NEW.source_id AND b.payment_type='tuition'
    AND r.status='approved' AND r.event='settlement' AND NEW.posted_at>=c.configured_at;
  IF NOT FOUND OR cfg.business_date<cfg.effective_on THEN RETURN NEW; END IF;
  INSERT INTO public.accounting_spp_automation_jobs(tenant_id,entity_id,source_id,generation,rule_id,actor_id,source_date)
    VALUES(NEW.tenant_id,cfg.entity_id,NEW.id,cfg.generation,cfg.rule_id,cfg.configured_by,cfg.business_date)
    ON CONFLICT (tenant_id,source_id) DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_queue_spp_settlement AFTER INSERT ON public.finance_ledger
  FOR EACH ROW EXECUTE FUNCTION public.accounting_queue_spp_settlement();

CREATE FUNCTION public.accounting_process_spp_settlements() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE job public.accounting_spp_automation_jobs%ROWTYPE; accr public.accounting_source_links%ROWTYPE;
  receipt public.finance_ledger%ROWTYPE; existing_journal uuid; actor_role text; reserved numeric; result jsonb;
  processed integer:=0; reviewed integer:=0;
BEGIN
  FOR job IN SELECT * FROM public.accounting_spp_automation_jobs
    WHERE status='pending' AND next_attempt<=now() ORDER BY next_attempt,created_at
    LIMIT 20 FOR UPDATE SKIP LOCKED LOOP
    BEGIN
      -- Avoid waiting on another tenant while this batch holds earlier locks.
      IF NOT pg_try_advisory_xact_lock(hashtextextended(job.tenant_id::text,71342)) THEN CONTINUE; END IF;
      IF NOT EXISTS (SELECT 1 FROM public.accounting_spp_automation c WHERE c.tenant_id=job.tenant_id
        AND c.entity_id=job.entity_id AND c.enabled AND c.generation=job.generation AND c.rule_id=job.rule_id) THEN
        RAISE EXCEPTION 'Pengaturan otomatisasi telah berubah' USING ERRCODE='55000'; END IF;
      SELECT lower(btrim(role::text)) INTO actor_role FROM public.profiles
        WHERE tenant_id=job.tenant_id AND user_id=job.actor_id AND status='active';
      PERFORM public.accounting_check_spp_automation_actor(job.tenant_id,job.actor_id,actor_role);
      SELECT * INTO receipt FROM public.finance_ledger WHERE tenant_id=job.tenant_id AND id=job.source_id
        AND source_type='bill' AND entry_type='income';
      IF NOT FOUND THEN RAISE EXCEPTION 'Penerimaan tidak ditemukan' USING ERRCODE='55000'; END IF;
      SELECT l.journal_id INTO existing_journal FROM public.accounting_source_links l
        WHERE l.tenant_id=job.tenant_id AND l.source_kind='ledger' AND l.source_id=job.source_id;
      IF FOUND THEN
        IF NOT EXISTS (SELECT 1 FROM public.accounting_source_links l
          JOIN public.accounting_spp_rules r ON (r.tenant_id,r.entity_id,r.id)=(l.tenant_id,l.entity_id,l.rule_id)
          JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
          WHERE l.tenant_id=job.tenant_id AND l.entity_id=job.entity_id AND l.source_kind='ledger'
            AND l.source_id=job.source_id AND r.event='settlement' AND j.status IN ('draft','posted')
            AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=job.tenant_id
              AND rev.entity_id=job.entity_id AND rev.reversal_of=j.id AND rev.status='posted')) THEN
          RAISE EXCEPTION 'Penerimaan sudah terhubung dan memerlukan peninjauan' USING ERRCODE='55000'; END IF;
        UPDATE public.accounting_spp_automation_jobs SET status='done',journal_id=existing_journal,reason='Sudah terhubung'
          WHERE tenant_id=job.tenant_id AND source_id=job.source_id;
        processed:=processed+1; CONTINUE;
      END IF;
      SELECT l.* INTO accr FROM public.accounting_source_links l
        JOIN public.accounting_spp_rules r ON (r.tenant_id,r.entity_id,r.id)=(l.tenant_id,l.entity_id,l.rule_id) AND r.event='accrual'
        JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
        WHERE l.tenant_id=job.tenant_id AND l.entity_id=job.entity_id AND l.source_kind='bill'
          AND l.bill_id=receipt.source_id AND j.status='posted' AND j.journal_date<=job.source_date
          AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=job.tenant_id
            AND rev.entity_id=job.entity_id AND rev.reversal_of=j.id AND rev.status='posted');
      IF NOT FOUND THEN RAISE EXCEPTION 'Akrual terposting belum tersedia pada tanggal penerimaan' USING ERRCODE='55000'; END IF;
      SELECT coalesce(sum(l.amount),0) INTO reserved FROM public.accounting_source_links l
        JOIN public.accounting_spp_rules r ON (r.tenant_id,r.entity_id,r.id)=(l.tenant_id,l.entity_id,l.rule_id) AND r.event='settlement'
        WHERE l.tenant_id=job.tenant_id AND l.entity_id=job.entity_id AND l.bill_id=accr.bill_id
          AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=job.tenant_id
            AND rev.entity_id=job.entity_id AND rev.reversal_of=l.journal_id AND rev.status='posted');
      SELECT reserved+coalesce(sum(ap.amount),0) INTO reserved FROM public.accounting_spp_advance_applications ap
        WHERE ap.tenant_id=job.tenant_id AND ap.entity_id=job.entity_id AND ap.accrual_journal_id=accr.journal_id
          AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=job.tenant_id
            AND rev.entity_id=job.entity_id AND rev.reversal_of=ap.journal_id AND rev.status='posted');
      IF reserved+receipt.amount>accr.amount THEN
        RAISE EXCEPTION 'Penerimaan melebihi sisa akrual' USING ERRCODE='55000'; END IF;
      result:=public.accounting_spp_mutate_guarded(job.tenant_id,job.actor_id,actor_role,
        md5('spp-automatic-settlement:'||job.tenant_id::text||':'||job.source_id::text)::uuid,
        jsonb_build_object('action','create_from_source','entityId',job.entity_id,'ruleId',job.rule_id,
          'sourceId',job.source_id,'date',job.source_date,'description','Rancangan pelunasan SPP otomatis'));
      UPDATE public.accounting_spp_automation_jobs SET status='done',attempts=attempts+1,
        journal_id=(result->>'id')::uuid,reason=NULL WHERE tenant_id=job.tenant_id AND source_id=job.source_id;
      processed:=processed+1;
    EXCEPTION WHEN OTHERS THEN
      IF SQLSTATE IN ('55000','42501','23505','23514','P0002','22023') OR job.attempts>=2 THEN
        UPDATE public.accounting_spp_automation_jobs SET status='review',attempts=attempts+1,
          reason=CASE WHEN SQLSTATE='55000' THEN SQLERRM ELSE 'Perlu peninjauan petugas' END
          WHERE tenant_id=job.tenant_id AND source_id=job.source_id;
        reviewed:=reviewed+1;
      ELSE
        UPDATE public.accounting_spp_automation_jobs SET attempts=attempts+1,next_attempt=now()+interval '1 minute',
          reason='Menunggu percobaan ulang' WHERE tenant_id=job.tenant_id AND source_id=job.source_id;
      END IF;
    END;
  END LOOP;
  RETURN jsonb_build_object('processed',processed,'reviewed',reviewed);
END $$;
REVOKE ALL ON FUNCTION public.accounting_spp_automation_set(uuid,uuid,text,uuid,jsonb),
  public.accounting_spp_automation_snapshot(uuid,uuid,text,uuid),public.accounting_queue_spp_settlement(),
  public.accounting_check_spp_automation_actor(uuid,uuid,text),
  public.accounting_process_spp_settlements() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_spp_automation_set(uuid,uuid,text,uuid,jsonb),
  public.accounting_spp_automation_snapshot(uuid,uuid,text,uuid),public.accounting_process_spp_settlements() TO service_role;
COMMIT;
