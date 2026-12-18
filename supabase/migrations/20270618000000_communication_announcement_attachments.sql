-- Optional private PDF attachments. Existing announcements remain unchanged.
BEGIN;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('erp4-private-announcement-attachments','erp4-private-announcement-attachments',false,3145728,ARRAY['application/pdf'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;

ALTER TABLE public.communication_announcements
  ADD COLUMN attachment_path text,
  ADD COLUMN attachment_name text,
  ADD COLUMN attachment_sha256 text,
  ADD COLUMN attachment_size integer,
  ADD CONSTRAINT communication_attachment_valid CHECK (
    (attachment_path IS NULL AND attachment_name IS NULL AND attachment_sha256 IS NULL AND attachment_size IS NULL)
    OR (attachment_path IS NOT NULL AND attachment_name IS NOT NULL AND attachment_sha256 IS NOT NULL AND attachment_size IS NOT NULL
      AND attachment_path = tenant_id::text || '/' || split_part(attachment_path,'/',2) || '/' || attachment_sha256 || '.pdf'
      AND split_part(attachment_path,'/',2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND attachment_sha256 ~ '^[0-9a-f]{64}$' AND length(attachment_name) BETWEEN 5 AND 180
      AND attachment_size BETWEEN 1 AND 3145728)
  );

-- Recurring announcements share the original immutable object.
CREATE FUNCTION public.copy_communication_attachment() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.recurrence_root_id IS NOT NULL THEN
    SELECT attachment_path,attachment_name,attachment_sha256,attachment_size
      INTO NEW.attachment_path,NEW.attachment_name,NEW.attachment_sha256,NEW.attachment_size
      FROM public.communication_announcements WHERE tenant_id=NEW.tenant_id AND id=NEW.recurrence_root_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.copy_communication_attachment() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER communication_copy_attachment BEFORE INSERT ON public.communication_announcements
  FOR EACH ROW EXECUTE FUNCTION public.copy_communication_attachment();
COMMIT;
