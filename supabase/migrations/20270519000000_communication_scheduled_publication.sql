BEGIN;
-- Historical and imported scheduled announcements remain unmanaged.
ALTER TABLE public.communication_announcements
  ADD COLUMN delivery_managed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN client_request_id UUID;
CREATE UNIQUE INDEX communication_announcement_request_unique
  ON public.communication_announcements(tenant_id, client_request_id)
  WHERE client_request_id IS NOT NULL;
CREATE INDEX communication_announcement_due_managed
  ON public.communication_announcements(scheduled_at, id)
  WHERE status = 'scheduled' AND delivery_managed;
COMMENT ON COLUMN public.communication_announcements.delivery_managed IS
  'Only announcements explicitly scheduled by the application are dispatched automatically.';
COMMIT;
