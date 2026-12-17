-- Serialize period changes with journal writes for the same legal entity.
-- The existing accounting API and posted journals remain unchanged.
BEGIN;

CREATE FUNCTION public.accounting_lock_period_scope() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.tenant_id, NEW.entity_id) IS DISTINCT FROM (OLD.tenant_id, OLD.entity_id) THEN
    RAISE EXCEPTION 'Cakupan akuntansi tidak dapat diubah' USING ERRCODE = '55000';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'accounting-period:' || NEW.tenant_id::text || ':' || NEW.entity_id::text, 0));
  RETURN NEW;
END $$;

CREATE FUNCTION public.accounting_guard_period_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.id, NEW.starts_on, NEW.ends_on) IS DISTINCT FROM (OLD.id, OLD.starts_on, OLD.ends_on) THEN
    RAISE EXCEPTION 'Tanggal dan identitas periode tidak dapat diubah' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.accounting_periods p
    WHERE p.tenant_id = NEW.tenant_id AND p.entity_id = NEW.entity_id AND p.id <> NEW.id
      AND p.starts_on <= NEW.ends_on AND p.ends_on >= NEW.starts_on) THEN
    RAISE EXCEPTION 'Periode bertumpang tindih' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'closed' AND EXISTS (SELECT 1 FROM public.accounting_journals j
    WHERE j.tenant_id = NEW.tenant_id AND j.entity_id = NEW.entity_id AND j.period_id = NEW.id AND j.status = 'draft') THEN
    RAISE EXCEPTION 'Selesaikan jurnal rancangan sebelum menutup periode' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$;

-- PostgreSQL fires triggers of the same kind alphabetically. Lock before
-- checking period overlap or the existing journal guard.
CREATE TRIGGER accounting_00_period_lock BEFORE INSERT OR UPDATE ON public.accounting_periods
  FOR EACH ROW EXECUTE FUNCTION public.accounting_lock_period_scope();
CREATE TRIGGER accounting_01_period_guard BEFORE INSERT OR UPDATE ON public.accounting_periods
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_period_change();
CREATE TRIGGER accounting_00_period_lock BEFORE INSERT OR UPDATE ON public.accounting_journals
  FOR EACH ROW EXECUTE FUNCTION public.accounting_lock_period_scope();

REVOKE ALL ON FUNCTION public.accounting_lock_period_scope(), public.accounting_guard_period_change()
  FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
