# Snapshot ledger migrasi VQE staging — 25 Desember 2026

## Cakupan dan hasil

Pemeriksaan melalui konektor Supabase memakai operasi daftar migrasi saja pada proyek staging VQE `vqemuyzveuirlkvdggjd`. Tidak ada query data aplikasi, DDL, perubahan ledger, aktivasi flag, atau perubahan Production.

| Pemeriksaan metadata | Hasil |
|---|---:|
| Baris ledger VQE | 283 |
| Migrasi source pada checkout yang diperiksa | 328 |
| Versi ledger yang tidak ditemukan pada source | 0 |
| Nama berbeda pada versi yang sama | 0 |
| Migrasi source yang belum tercatat pada VQE | 45 |
| Versi ledger VQE tertinggi | `20270730000000` — `accounting_fixed_asset_reconciliation` |
| Migrasi source terakhir | `20270912000000` — `boarding_counseling_case_outputs` |

Perbandingan ini hanya merekonsiliasi nomor versi dan nama migrasi. Ini belum membuktikan kesamaan DDL atau hak akses yang aktif di VQE dengan source.

## Urutan source yang belum tercatat

```text
20270731000000_document_letter_versions
20270801000000_boarding_visit_space_capacity
20270802000000_ga_procurement_workflow
20270803000000_ga_kitchen_planning
20270804000000_tenant_letter_templates
20270805000000_document_letter_approval_imprints
20270806000000_document_letter_unit_letterheads
20270807000000_accounting_report_source_ledger
20270808000000_printable_card_history
20270809000000_document_letter_signatories
20270810000000_academic_report_publication_identity
20270811000000_academic_report_templates
20270812000000_printable_card_reprints
20270813000000_accounting_monthly_report_activity
20270814000000_finance_bill_email_history
20270815000000_separate_kitchen_consumables
20270816000000_printable_card_custom_artwork
20270817000000_kitchen_inventory_categories
20270818000000_document_letter_published_letterhead
20270819000000_printable_card_design_library
20270820000000_wallet_card_designs
20270821000000_dashboard_widget_preferences
20270822000000_communication_privacy_requests
20270823000000_fleet_scoped_asset_actions
20270824000000_academic_report_print_layout
20270825000000_bill_email_delivery_status
20270826000000_accounting_report_mapping_diagnostics
20270827000000_kitchen_actual_production
20270828000000_academic_report_workspace_paging
20270829000000_accounting_journal_pagination
20270830000000_accounting_donation_source_pages
20270831000000_accounting_fixed_asset_report_pages
20270901000000_accounting_restricted_fund_report_pages
20270902000000_accounting_fixed_asset_report_revision
20270903000000_accounting_release_report_pages
20270904000000_finance_bill_portal_reminders
20270905000000_ga_fleet_trip_register
20270906000000_ga_asset_maintenance_register
20270906120000_accounting_expense_duplicate_index_cleanup
20270907000000_accounting_payable_procurement_link
20270908000000_accounting_facilities_inventory_scope
20270909000000_boarding_counseling_confidential_sessions
20270910000000_boarding_counseling_case_access_scope
20270911000000_boarding_counseling_explicit_case_counselors
20270912000000_boarding_counseling_case_outputs
```

## Dampak pada rilis

- Jangan mencoba menerapkan hanya migrasi terakhir konseling. Source memiliki rantai 45 migrasi berurutan yang belum tercatat pada VQE.
- Rehearsal fixture `r120` di repo memakai baseline historis PTSAS, bukan ledger VQE. Fixture itu memeriksa urutan dan integritas source; fixture tersebut bukan perintah `db push` untuk VQE.
- Sebelum migrasi apa pun ke VQE, tinjau seluruh rantai, periksa keadaan DDL dan objek yang mungkin dibuat manual, jalankan replay pada database lokal terisolasi, lalu lakukan preflight terhadap salinan staging yang sah. Aktivasi fitur tetap terpisah dari penerapan skema.
- PTSAS Production tidak diperiksa atau diubah dalam snapshot ini.
