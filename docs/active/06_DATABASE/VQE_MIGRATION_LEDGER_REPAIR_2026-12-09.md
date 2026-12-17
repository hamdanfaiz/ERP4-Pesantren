# VQE Migration Ledger Repair — 2026-12-09

## Scope

This note records a staging-only migration repair for Supabase VQE (`vqemuyzveuirlkvdggjd`). Supabase Production PTSAS was not changed.

## Completed and verified

- Source migration `20270411000000_align_operational_admin_module_guards.sql` was applied to VQE. Its two intended function guards were verified.
- The Supabase MCP migration tool recorded that apply under timestamp `20261209063616` instead of source version `20270411000000`.
- The bad VQE metadata row was repaired in one conditional database transaction: it changed only that exact version/name row and aborted if the row count or source-version precondition differed.
- Before migration 12, a read-only preflight confirmed all 28 target function signatures existed, each old guard fragment matched exactly once, and `private.has_module_access(text)` existed.
- Source migration `20270412000000_align_superadmin_operational_module_guards.sql` then applied successfully to VQE. The migration itself checks each exact patch and aborts transactionally on schema drift.
- The MCP tool recorded migration 12 under `20261209065028`; that exact version/name metadata row was repaired with the same guarded transaction procedure.
- Final `list_migrations` returned 174 rows with `20270411000000` and `20270412000000` present and neither incorrect timestamp row present.
- A separate read-only postflight found all 28 target signatures and each new SuperAdmin guard fragment exactly once.
- No application rows were modified by these migrations or ledger repairs. Production PTSAS was not queried for writes or changed.

## Why a conditional ledger repair was used

Supabase documents `supabase migration repair` for inserting or removing migration history entries without rerunning migration SQL: [Repair the migration history table](https://supabase.com/docs/reference/cli/supabase-migration-repair). The CLI was not installed in the current workspace, and npm network access was unavailable. Instead of rerunning DDL or applying a broad update, the metadata repair used an atomic `DO` block that required one exact erroneous row, required the source version to be absent, changed one row, and raised an exception otherwise.

The MCP `apply_migration` operation does not accept a repository migration version and records its execution timestamp. For future repository migrations, use a version-aware Supabase CLI workflow. If using the MCP migration tool, reconcile its ledger entry immediately and verify it before proceeding.

## Current release gates

1. VQE's migration ledger is aligned through source version `20270412000000`; the two guard migrations are applied and verified.
2. Confirm the PR preview serves the current head and complete the outstanding role-specific UI acceptance.
3. Keep Production read-only until the backend team reconciles its actual DDL and dependency history and supplies backup/restore evidence.

## Workspace tooling at repair time

The current Windows workspace had no `supabase` command on PATH. The Supabase CLI package was not available offline, and an npm registry probe did not return before it was stopped. No raw SQL repair was attempted against Production.