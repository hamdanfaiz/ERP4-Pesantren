-- Keep the Donation authorization guard callable only from protected SECURITY DEFINER APIs.
BEGIN;
REVOKE ALL ON FUNCTION public.assert_donation_admin(UUID,UUID) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;