# VQE Migration Ledger Repair — 2026-12-09

## Scope

This note records a staging-only migration history mismatch for Supabase VQE (`vqemuyzveuirlkvdggjd`). Supabase Production PTSAS was not changed.

## Verified state

- Source migration: `supabase/migrations/20270411000000_align_operational_admin_module_guards.sql`.
- The SQL was applied to VQE using the Supabase MCP migration tool; the two intended function guards were then verified in the staging database.
- A fresh `list_migrations` result contains a row named `align_operational_admin_module_guards` with version `20261209063616`.
- The expected source version `20270411000000` is absent from the VQE ledger.
- The next source migration, `20270412000000_align_superadmin_operational_module_guards.sql`, has not been applied.

The MCP migration tool recorded its own execution timestamp instead of the source file version. Although the migration DDL succeeded, the ledger is not aligned with the repository. Do not apply migration 12 or run a bulk migration push to VQE until this is repaired and verified.

## Official repair path

Supabase documents `supabase migration repair` for inserting or removing migration history entries without rerunning migration SQL: [Repair the migration history table](https://supabase.com/docs/reference/cli/supabase-migration-repair).

From a clean checkout containing the source migrations, first make sure the Supabase CLI is linked to **VQE only**. Then, in order:

```powershell
supabase migration repair 20261209063616 --status reverted
supabase migration repair 20270411000000 --status applied
supabase migration list
```

Verify that the remote list no longer contains `20261209063616`, contains `20270411000000`, and matches the expected repository history before any next migration. These commands repair only migration metadata; they do not execute migration DDL or modify application rows.

Use the Supabase CLI versioned migration workflow for subsequent source migrations. The MCP `apply_migration` operation used here does not accept a source version parameter, so it is unsuitable for keeping a timestamped repository ledger aligned.

## Remaining release gates

1. Complete the version-aware ledger repair and verify migration-list parity in VQE.
2. Apply and validate migration 12 in VQE through the versioned CLI workflow.
3. Confirm the PR preview is serving the current head and finish remaining role-specific UI acceptance.
4. Keep Production read-only until the backend team reconciles the full live DDL, migration dependencies, and backup/restore evidence.

## Local tooling status at capture time

The current Windows workspace did not have `supabase` on PATH, and the CLI package was not available from the local npm cache. No raw SQL update to `supabase_migrations.schema_migrations` was attempted.