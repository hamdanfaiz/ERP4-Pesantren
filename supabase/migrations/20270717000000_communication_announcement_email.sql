-- Email is opt-in per publication. Existing announcements never enqueue mail.
BEGIN;
ALTER TABLE public.communication_announcements ADD COLUMN email_notify boolean NOT NULL DEFAULT false;
CREATE TABLE public.communication_email_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  announcement_id uuid NOT NULL,
  recipient_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','leased','sent','failed','review','cancelled')),
  lease uuid, lease_until timestamptz, first_attempt_at timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now(), email_hash text,
  attempts integer NOT NULL DEFAULT 0, provider_id text, sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,announcement_id,recipient_id),
  FOREIGN KEY (tenant_id,announcement_id) REFERENCES public.communication_announcements(tenant_id,id)
);
ALTER TABLE public.communication_email_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_email_jobs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.communication_email_jobs FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX communication_email_ready ON public.communication_email_jobs(tenant_id,next_attempt_at)
  WHERE status IN ('queued','leased');

CREATE FUNCTION public.copy_communication_email_preference() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.recurrence_root_id IS NOT NULL THEN
    SELECT email_notify INTO NEW.email_notify FROM public.communication_announcements
      WHERE tenant_id=NEW.tenant_id AND id=NEW.recurrence_root_id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER communication_copy_email_preference BEFORE INSERT ON public.communication_announcements
  FOR EACH ROW EXECUTE FUNCTION public.copy_communication_email_preference();

CREATE FUNCTION public.queue_communication_email() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.status<>'sent' OR NOT NEW.email_notify THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.status='sent' THEN RETURN NEW; END IF;
  INSERT INTO public.communication_email_jobs(tenant_id,announcement_id,recipient_id)
    SELECT NEW.tenant_id,NEW.id,r.user_id FROM public.communication_announcement_recipient_user_ids(
      NEW.tenant_id,NEW.target_audience) r
    ON CONFLICT (tenant_id,announcement_id,recipient_id) DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER communication_queue_email AFTER INSERT OR UPDATE OF status ON public.communication_announcements
  FOR EACH ROW EXECUTE FUNCTION public.queue_communication_email();

-- Resolve the current audience and confirmed address at claim time.
CREATE FUNCTION public.claim_communication_email(tenants uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE j public.communication_email_jobs%ROWTYPE; a public.communication_announcements%ROWTYPE; addr text;
BEGIN
  IF tenants IS NULL OR cardinality(tenants)=0 THEN RETURN NULL; END IF;
  FOR j IN SELECT * FROM public.communication_email_jobs q WHERE q.tenant_id=ANY(tenants)
    AND q.next_attempt_at<=now() AND (q.status='queued' OR (q.status='leased' AND q.lease_until<now()))
    ORDER BY q.created_at,q.id FOR UPDATE SKIP LOCKED LIMIT 20
  LOOP
    SELECT * INTO a FROM public.communication_announcements WHERE tenant_id=j.tenant_id AND id=j.announcement_id;
    addr:=NULL;
    IF FOUND AND a.status='sent' AND a.email_notify AND j.created_at>now()-interval '24 hours'
      AND EXISTS (SELECT 1 FROM public.communication_announcement_recipient_user_ids(j.tenant_id,a.target_audience) r
        WHERE r.user_id=j.recipient_id) THEN
      SELECT lower(btrim(u.email)) INTO addr FROM auth.users u WHERE u.id=j.recipient_id
        AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL;
    END IF;
    IF addr IS NULL OR addr !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
      UPDATE public.communication_email_jobs SET status='cancelled',lease=NULL,lease_until=NULL WHERE id=j.id;
      CONTINUE;
    END IF;
    IF (j.first_attempt_at IS NOT NULL AND j.first_attempt_at<now()-interval '23 hours')
      OR (j.email_hash IS NOT NULL AND j.email_hash<>md5(addr)) THEN
      UPDATE public.communication_email_jobs SET status='review',lease=NULL,lease_until=NULL WHERE id=j.id;
      CONTINUE;
    END IF;
    UPDATE public.communication_email_jobs SET status='leased',lease=gen_random_uuid(),lease_until=now()+interval '60 seconds',
      first_attempt_at=coalesce(first_attempt_at,now()),email_hash=coalesce(email_hash,md5(addr)),attempts=attempts+1
      WHERE id=j.id RETURNING * INTO j;
    RETURN jsonb_build_object('id',j.id,'lease',j.lease,'email',addr,'tenant',j.tenant_id,'publisher',a.created_by_user_id);
  END LOOP;
  RETURN NULL;
END $$;
CREATE FUNCTION public.finish_communication_email(j uuid,l uuid,outcome text,provider text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF outcome IS NULL OR outcome NOT IN ('sent','retry','failed','review','cancelled')
    OR (outcome='sent' AND (provider IS NULL OR length(provider)>180)) THEN
    RAISE EXCEPTION 'Hasil pengiriman tidak valid' USING ERRCODE='22023';
  END IF;
  UPDATE public.communication_email_jobs SET status=CASE WHEN outcome='retry' THEN 'queued' ELSE outcome END,
    provider_id=CASE WHEN outcome='sent' THEN provider ELSE provider_id END,
    sent_at=CASE WHEN outcome='sent' THEN now() ELSE sent_at END,
    next_attempt_at=CASE WHEN outcome='retry' THEN now()+interval '5 minutes' ELSE next_attempt_at END,
    lease=NULL,lease_until=NULL WHERE id=j AND status='leased' AND lease=l;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.copy_communication_email_preference(),public.queue_communication_email(),
  public.claim_communication_email(uuid[]),public.finish_communication_email(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.copy_communication_email_preference(),public.queue_communication_email() FROM service_role;
GRANT EXECUTE ON FUNCTION public.claim_communication_email(uuid[]),public.finish_communication_email(uuid,uuid,text,text) TO service_role;
COMMIT;
