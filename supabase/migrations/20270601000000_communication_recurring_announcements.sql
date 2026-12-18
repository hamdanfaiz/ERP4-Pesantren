-- Recurrence is opt-in. Existing announcements retain their original behavior.
BEGIN;
ALTER TABLE public.communication_announcements
  ADD COLUMN recurrence_interval text CHECK (recurrence_interval IN ('daily','weekly','monthly')),
  ADD COLUMN recurrence_remaining smallint NOT NULL DEFAULT 0 CHECK (recurrence_remaining BETWEEN 0 AND 11),
  ADD COLUMN recurrence_root_id uuid,
  ADD COLUMN recurrence_index smallint NOT NULL DEFAULT 0 CHECK (recurrence_index BETWEEN 0 AND 11),
  ADD CONSTRAINT communication_recurrence_root_fk FOREIGN KEY (tenant_id, recurrence_root_id)
    REFERENCES public.communication_announcements(tenant_id,id) ON DELETE RESTRICT,
  ADD CONSTRAINT communication_recurrence_valid CHECK (
    (recurrence_remaining=0 OR (recurrence_interval IS NOT NULL AND scheduled_at IS NOT NULL))
    AND ((recurrence_index=0 AND recurrence_root_id IS NULL) OR (recurrence_index>0 AND recurrence_root_id IS NOT NULL))
  );
CREATE UNIQUE INDEX communication_recurrence_occurrence_unique ON public.communication_announcements
  (tenant_id,recurrence_root_id,recurrence_index) WHERE recurrence_root_id IS NOT NULL;

-- Schedule the next occurrence in the same transaction as publication. Missed slots
-- are skipped after an outage, avoiding a burst of stale announcements.
CREATE FUNCTION public.schedule_next_communication_occurrence() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE root uuid; anchor timestamptz; zone text; step interval; next_at timestamptz;
  remaining integer; idx integer;
BEGIN
  IF OLD.status<>'scheduled' OR NEW.status<>'sent' OR NOT OLD.delivery_managed OR NEW.recurrence_remaining=0 THEN
    RETURN NEW;
  END IF;
  root:=coalesce(NEW.recurrence_root_id,NEW.id);
  SELECT scheduled_at INTO anchor FROM public.communication_announcements WHERE tenant_id=NEW.tenant_id AND id=root;
  SELECT time_zone INTO zone FROM public.tenants WHERE id=NEW.tenant_id;
  IF anchor IS NULL OR zone IS NULL OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name=zone) THEN
    RAISE EXCEPTION 'Zona waktu atau jadwal pengumuman tidak valid' USING ERRCODE='22023';
  END IF;
  step:=CASE NEW.recurrence_interval WHEN 'daily' THEN interval '1 day'
    WHEN 'weekly' THEN interval '1 week' WHEN 'monthly' THEN interval '1 month' END;
  IF step IS NULL THEN RETURN NEW; END IF;
  remaining:=NEW.recurrence_remaining; idx:=NEW.recurrence_index;
  WHILE remaining>0 LOOP
    idx:=idx+1; remaining:=remaining-1;
    next_at:=((anchor AT TIME ZONE zone) + step*idx) AT TIME ZONE zone;
    IF next_at>now() THEN
      INSERT INTO public.communication_announcements(tenant_id,title,body,target_audience,status,is_urgent,
        scheduled_at,created_by_user_id,delivery_managed,recurrence_interval,recurrence_remaining,recurrence_root_id,recurrence_index)
      VALUES(NEW.tenant_id,NEW.title,NEW.body,NEW.target_audience,'scheduled',NEW.is_urgent,next_at,
        NEW.created_by_user_id,true,NEW.recurrence_interval,remaining,root,idx)
      ON CONFLICT (tenant_id,recurrence_root_id,recurrence_index) WHERE recurrence_root_id IS NOT NULL DO NOTHING;
      EXIT;
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER communication_schedule_next_occurrence AFTER UPDATE OF status ON public.communication_announcements
  FOR EACH ROW EXECUTE FUNCTION public.schedule_next_communication_occurrence();
REVOKE ALL ON FUNCTION public.schedule_next_communication_occurrence() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
