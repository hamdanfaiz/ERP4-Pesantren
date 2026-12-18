# Rekonsiliasi PTSAS Production 18 Desember 2026

## Ruang lingkup

Pemeriksaan baca-saja terhadap proyek PTSAS `ptsasgdvgrbdtgyqieie` dan source `main` pada commit `cc2f1bbff349813f0a55f11e9360106ad59420bf`. Kueri hanya membaca ledger migrasi dan nama tabel katalog PostgreSQL. Tidak ada baris transaksi aplikasi yang dibaca dan tidak ada perubahan pada Production.

## Hasil ledger

- Source memuat 214 file migrasi. Ledger memuat 178 versi sampai `20270416000000`.
- Semua versi ledger ditemukan di source. Nama yang tersedia cocok dengan nama file. Tiga entri tidak memiliki nama, yaitu `20261205000000`, `20261206000000`, `20270118000000`.
- 36 versi source belum tercatat di ledger. Seluruh versi tersebut berada setelah versi ledger tertinggi. Kesamaan versi dan nama belum membuktikan kesamaan SQL atau efek migrasi.

### Versi yang belum tercatat

- `supabase/migrations/20270417000000_accounting_foundation.sql`
- `supabase/migrations/20270418000000_accounting_spp_posting_rules.sql`
- `supabase/migrations/20270419000000_accounting_financial_reports.sql`
- `supabase/migrations/20270420000000_accounting_reconciliation_guards.sql`
- `supabase/migrations/20270421000000_accounting_bank_reconciliation.sql`
- `supabase/migrations/20270422000000_accounting_donation_posting.sql`
- `supabase/migrations/20270423000000_accounting_source_post_guards.sql`
- `supabase/migrations/20270424000000_accounting_payables.sql`
- `supabase/migrations/20270425000000_accounting_fixed_assets.sql`
- `supabase/migrations/20270426000000_accounting_budget_comparison.sql`
- `supabase/migrations/20270427000000_accounting_fund_controls.sql`
- `supabase/migrations/20270428000000_accounting_expense_posting.sql`
- `supabase/migrations/20270429000000_accounting_cooperative_posting.sql`
- `supabase/migrations/20270430000000_accounting_spp_advance_application.sql`
- `supabase/migrations/20270501000000_accounting_spp_reconciliation_advances.sql`
- `supabase/migrations/20270502000000_accounting_inventory_valuation.sql`
- `supabase/migrations/20270503000000_accounting_inventory_journal_reference.sql`
- `supabase/migrations/20270504000000_accounting_catalog_indexes.sql`
- `supabase/migrations/20270505000000_accounting_source_tenant_keys.sql`
- `supabase/migrations/20270506000000_accounting_receivables_aging.sql`
- `supabase/migrations/20270507000000_accounting_bank_group_matching.sql`
- `supabase/migrations/20270508000000_accounting_period_serialization.sql`
- `supabase/migrations/20270509000000_finance_bill_due_dates.sql`
- `supabase/migrations/20270510000000_accounting_dimensions.sql`
- `supabase/migrations/20270511000000_accounting_cashbook_report.sql`
- `supabase/migrations/20270512000000_accounting_psak118_presentation.sql`
- `supabase/migrations/20270513000000_accounting_tax_register.sql`
- `supabase/migrations/20270514000000_accounting_tax_corrections.sql`
- `supabase/migrations/20270515000000_accounting_ledger_export.sql`
- `supabase/migrations/20270516000000_accounting_management_measures.sql`
- `supabase/migrations/20270517000000_communication_class_audiences.sql`
- `supabase/migrations/20270518000000_diniyah_assessment_rules.sql`
- `supabase/migrations/20270519000000_communication_scheduled_publication.sql`
- `supabase/migrations/20270520000000_tahfidz_exam_rubrics.sql`
- `supabase/migrations/20270521000000_student_savings.sql`
- `supabase/migrations/20270522000000_finance_installment_bills.sql`

## Pemeriksaan keberadaan tabel

Pencarian teks `CREATE TABLE` dalam migrasi 202704–202705 menghasilkan 59 deklarasi yang dapat dikenali. Nama 12 tabel ditemukan dalam katalog `public`, sedangkan 47 nama di bawah belum ditemukan. Pemeriksaan ini tidak mencakup definisi kolom, constraint, indeks, fungsi, trigger, RLS, grant, atau efek data. Migrasi yang hanya mengubah objek lama tidak dinilai dengan pemeriksaan keberadaan tabel.

- `accounting_entities` — `20270417000000_accounting_foundation.sql`
- `accounting_entity_units` — `20270417000000_accounting_foundation.sql`
- `accounting_accounts` — `20270417000000_accounting_foundation.sql`
- `accounting_funds` — `20270417000000_accounting_foundation.sql`
- `accounting_periods` — `20270417000000_accounting_foundation.sql`
- `accounting_journals` — `20270417000000_accounting_foundation.sql`
- `accounting_journal_lines` — `20270417000000_accounting_foundation.sql`
- `accounting_requests` — `20270417000000_accounting_foundation.sql`
- `accounting_spp_rules` — `20270418000000_accounting_spp_posting_rules.sql`
- `accounting_source_links` — `20270418000000_accounting_spp_posting_rules.sql`
- `accounting_report_templates` — `20270419000000_accounting_financial_reports.sql`
- `accounting_report_mappings` — `20270419000000_accounting_financial_reports.sql`
- `accounting_cashflow_tags` — `20270419000000_accounting_financial_reports.sql`
- `accounting_report_runs` — `20270419000000_accounting_financial_reports.sql`
- `accounting_bank_reconciliations` — `20270421000000_accounting_bank_reconciliation.sql`
- `accounting_bank_lines` — `20270421000000_accounting_bank_reconciliation.sql`
- `accounting_donation_rules` — `20270422000000_accounting_donation_posting.sql`
- `accounting_donation_links` — `20270422000000_accounting_donation_posting.sql`
- `accounting_suppliers` — `20270424000000_accounting_payables.sql`
- `accounting_payables` — `20270424000000_accounting_payables.sql`
- `accounting_payable_events` — `20270424000000_accounting_payables.sql`
- `accounting_fixed_assets` — `20270425000000_accounting_fixed_assets.sql`
- `accounting_fixed_asset_events` — `20270425000000_accounting_fixed_assets.sql`
- `accounting_budget_mappings` — `20270426000000_accounting_budget_comparison.sql`
- `accounting_fund_rules` — `20270427000000_accounting_fund_controls.sql`
- `accounting_expense_rules` — `20270428000000_accounting_expense_posting.sql`
- `accounting_expense_links` — `20270428000000_accounting_expense_posting.sql`
- `accounting_cooperative_rules` — `20270429000000_accounting_cooperative_posting.sql`
- `accounting_cooperative_links` — `20270429000000_accounting_cooperative_posting.sql`
- `accounting_spp_advance_applications` — `20270430000000_accounting_spp_advance_application.sql`
- `accounting_inventory_links` — `20270502000000_accounting_inventory_valuation.sql`
- `accounting_bank_match_lines` — `20270507000000_accounting_bank_group_matching.sql`
- `accounting_cost_centers` — `20270510000000_accounting_dimensions.sql`
- `accounting_projects` — `20270510000000_accounting_dimensions.sql`
- `accounting_presentation_policies` — `20270512000000_accounting_psak118_presentation.sql`
- `accounting_presentation_accounts` — `20270512000000_accounting_psak118_presentation.sql`
- `accounting_tax_rules` — `20270513000000_accounting_tax_register.sql`
- `accounting_tax_entries` — `20270513000000_accounting_tax_register.sql`
- `accounting_tax_settlements` — `20270513000000_accounting_tax_register.sql`
- `accounting_tax_voids` — `20270514000000_accounting_tax_corrections.sql`
- `accounting_management_measures` — `20270516000000_accounting_management_measures.sql`
- `academic_diniyah_rules` — `20270518000000_diniyah_assessment_rules.sql`
- `tahfidz_exam_rubrics` — `20270520000000_tahfidz_exam_rubrics.sql`
- `tahfidz_exam_assessments` — `20270520000000_tahfidz_exam_rubrics.sql`
- `student_savings_programs` — `20270521000000_student_savings.sql`
- `student_savings_movements` — `20270521000000_student_savings.sql`
- `student_savings_requests` — `20270521000000_student_savings.sql`

## Pembanding staging VQE

Ledger VQE `vqemuyzveuirlkvdggjd` memuat 214 versi dan seluruh nama cocok dengan source yang diperiksa. Semua 47 nama tabel yang belum ditemukan di PTSAS juga ditemukan dalam katalog `public` VQE. Pemeriksaan ini membaca metadata saja. Kesamaan nama dan keberadaan tabel belum membuktikan kesamaan definisi atau keamanan promosi data.

## Batas bukti dan langkah berikut

1. Cocokkan definisi objek, grant, RLS, fungsi, dan efek data dengan source pada salinan terisolasi. Tinjau khusus tiga entri tanpa nama. Jangan mengubah ledger berdasarkan nama atau keberadaan tabel saja.
2. Ikuti [rencana pencadangan dan uji pemulihan](PTSAS_BACKUP_RESTORE_REHEARSAL_2026-12-15.md). Belum ada bukti pemulihan cadangan Production aktual dalam pemeriksaan ini. Cadangan database, objek Storage, konfigurasi Auth, dan layanan perlu cakupan yang sesuai.
3. Uji urutan 36 migrasi pada hasil pemulihan dan bandingkan katalog serta alur simpan-baca lintas peran dan tenant. Tinjau efek migrasi dan rencana pemulihan sebelum promosi.
4. Jalankan preflight baca-saja ulang sebelum penerapan yang disetujui. Snapshot ini dapat berubah setelah waktu pemeriksaan.

Hasil ini belum menyatakan Production siap menerima migrasi. Penggabungan kode GitHub tidak membuktikan skema Production telah diterapkan.
