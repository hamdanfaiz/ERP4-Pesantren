BEGIN;

ALTER TABLE public.profiles ADD COLUMN dashboard_layout jsonb;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_dashboard_layout_shape CHECK (
  dashboard_layout IS NULL OR (
    jsonb_typeof(dashboard_layout) = 'array' AND jsonb_array_length(dashboard_layout) BETWEEN 1 AND 9
    AND octet_length(dashboard_layout::text) <= 4096
  )
);

COMMENT ON COLUMN public.profiles.dashboard_layout IS
  'Per-account dashboard widget preferences. Access is mediated by the authenticated application server.';

COMMIT;
