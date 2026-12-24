-- Remove the redundant composite unique index while keeping the constraint
-- index used by tenant-scoped foreign keys.
BEGIN;
DO $migration$
DECLARE
  v_table_oid OID := 'public.finance_expenses'::regclass;
  v_tenant_attnum SMALLINT;
  v_id_attnum SMALLINT;
  v_redundant_index_oid OID;
BEGIN
  SELECT attnum INTO v_tenant_attnum
  FROM pg_attribute
  WHERE attrelid = v_table_oid AND attname = 'tenant_id' AND NOT attisdropped;

  SELECT attnum INTO v_id_attnum
  FROM pg_attribute
  WHERE attrelid = v_table_oid AND attname = 'id' AND NOT attisdropped;

  IF v_tenant_attnum IS NULL OR v_id_attnum IS NULL THEN
    RAISE EXCEPTION 'Expected finance_expenses tenant key columns are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = v_table_oid
      AND c.contype = 'u'
      AND c.convalidated
      AND c.conkey = ARRAY[v_tenant_attnum, v_id_attnum]::SMALLINT[]
  ) THEN
    RAISE EXCEPTION 'Expected validated finance_expenses (tenant_id, id) unique constraint is missing';
  END IF;

  SELECT i.indexrelid INTO v_redundant_index_oid
  FROM pg_index i
  JOIN pg_class idx ON idx.oid = i.indexrelid
  JOIN pg_namespace ns ON ns.oid = idx.relnamespace
  WHERE ns.nspname = 'public'
    AND idx.relname = 'accounting_finance_expenses_tenant_id_idx'
    AND i.indrelid = v_table_oid;

  IF v_redundant_index_oid IS NULL THEN
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conindid = v_redundant_index_oid) THEN
    RAISE EXCEPTION 'Refusing to drop constraint-owned finance_expenses index';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_index i
    WHERE i.indexrelid = v_redundant_index_oid
      AND i.indisunique
      AND i.indisvalid
      AND i.indislive
      AND i.indpred IS NULL
      AND i.indexprs IS NULL
      AND i.indnkeyatts = 2
      AND i.indnatts = 2
      AND i.indkey::SMALLINT[] = ARRAY[v_tenant_attnum, v_id_attnum]::SMALLINT[]
  ) THEN
    RAISE EXCEPTION 'Refusing to drop finance_expenses index with an unexpected definition';
  END IF;

  EXECUTE 'DROP INDEX public.accounting_finance_expenses_tenant_id_idx';
END;
$migration$;
COMMIT;
