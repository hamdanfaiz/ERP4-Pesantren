# Audit kontrak RPC PTSAS Production

## Pemeriksaan baca-saja 15 Desember 2026

Source pembanding PR #320 pada commit `396cb9c8d8951178b6c0351a4460c97537a35b9d`. Query [katalog kontrak](SUPABASE_RPC_CONTRACTS_READ_ONLY.sql) membaca metadata fungsi public, nama argumen, dan izin EXECUTE service_role pada PTSAS. Tidak ada baris aplikasi yang dibaca atau perubahan database. Audit memakai [pemindai source](../../../scripts/audit-supabase-rpc-contracts.mjs).

- PTSAS mengembalikan 244 kontrak fungsi. Source memanggil 173 nama RPC dengan 180 bentuk argumen yang dapat diperiksa.
- Ditemukan 39 lokasi dengan nama fungsi tidak ditemukan, mencakup 35 nama unik. Tiga lokasi LMS mempunyai nama fungsi yang tersedia tetapi tidak memiliki signature argumen yang cocok.
- Empat lokasi penerus dinamis belum dapat diperiksa secara langsung. Fungsi yang ditemukan dan cocok diperiksa untuk izin EXECUTE service_role.
- Pada VQE, 173 nama dan 180 bentuk argumen yang sama cocok dengan katalog. Ini pemeriksaan statis nama dan argumen, belum membuktikan perilaku, tipe, izin pengguna, atau transaksi end-to-end.

## Temuan dan referensi

Kolom migrasi menunjuk definisi source terbaru yang ditemukan untuk nama tersebut. Jangan menjalankan file tersebut secara terpisah tanpa meninjau dependensi dan hasil rehearsal.

| RPC | Temuan | Lokasi pemanggil | Referensi migrasi |
| --- | --- | --- | --- |
| `add_lms_learning_record` | Argumen berbeda | `src/server/supabaseLms.ts:309` | [20261226000000_lms_learning_record_integrity.sql](../../../supabase/migrations/20261226000000_lms_learning_record_integrity.sql) |
| `apply_cooperative_legacy_financial_history` | Belum ada | `src/server/supabaseCooperative.ts:337` | [20261230000000_cooperative_financial_legacy_import.sql](../../../supabase/migrations/20261230000000_cooperative_financial_legacy_import.sql) |
| `assign_hris_shift` | Belum ada | `src/server/supabaseHris.ts:341` | [20270407000000_hris_shift_scheduling.sql](../../../supabase/migrations/20270407000000_hris_shift_scheduling.sql) |
| `assign_tenant_finance_expense_unit` | Belum ada | `src/server/supabaseEnterpriseUnits.ts:191` | [20270131000000_finance_legacy_unit_assignment.sql](../../../supabase/migrations/20270131000000_finance_legacy_unit_assignment.sql) |
| `cancel_hris_shift_assignment` | Belum ada | `src/server/supabaseHris.ts:384` | [20270407000000_hris_shift_scheduling.sql](../../../supabase/migrations/20270407000000_hris_shift_scheduling.sql) |
| `claim_guardian_account_by_verified_email` | Belum ada | `src/server/identityStore.ts:1061` | [20270208000000_guardian_pre_onboarding_candidate_finance.sql](../../../supabase/migrations/20270208000000_guardian_pre_onboarding_candidate_finance.sql) |
| `claim_tenant_crm_broadcast_recipient` | Belum ada | `src/server/supabaseCrm.ts:344` | [20270404010000_crm_broadcast_idempotency.sql](../../../supabase/migrations/20270404010000_crm_broadcast_idempotency.sql) |
| `create_alumni_community_event` | Belum ada | `src/server/supabaseAlumni.ts:185` | [20270406000000_alumni_community_events.sql](../../../supabase/migrations/20270406000000_alumni_community_events.sql) |
| `create_hris_shift_template` | Belum ada | `src/server/supabaseHris.ts:315` | [20270407000000_hris_shift_scheduling.sql](../../../supabase/migrations/20270407000000_hris_shift_scheduling.sql) |
| `deactivate_hris_shift_template` | Belum ada | `src/server/supabaseHris.ts:363` | [20270407000000_hris_shift_scheduling.sql](../../../supabase/migrations/20270407000000_hris_shift_scheduling.sql) |
| `finish_tenant_crm_broadcast` | Belum ada | `src/server/supabaseCrm.ts:422` | [20270404010000_crm_broadcast_idempotency.sql](../../../supabase/migrations/20270404010000_crm_broadcast_idempotency.sql) |
| `get_cbt_admin_dashboard_summary` | Belum ada | `src/server/supabaseCbt.ts:527` | [20270322000000_cbt_admin_dashboard_summary.sql](../../../supabase/migrations/20270322000000_cbt_admin_dashboard_summary.sql) |
| `get_cbt_question_package_summary` | Belum ada | `src/server/supabaseCbt.ts:971` | [20270323000000_cbt_admin_question_keyset_pages.sql](../../../supabase/migrations/20270323000000_cbt_admin_question_keyset_pages.sql) |
| `get_tenant_crm_broadcast_status` | Belum ada | `src/server/supabaseCrm.ts:237` | [20270404010000_crm_broadcast_idempotency.sql](../../../supabase/migrations/20270404010000_crm_broadcast_idempotency.sql) |
| `get_tenant_unmapped_finance_expenses` | Belum ada | `src/server/supabaseEnterpriseUnits.ts:155` | [20270131000000_finance_legacy_unit_assignment.sql](../../../supabase/migrations/20270131000000_finance_legacy_unit_assignment.sql) |
| `grade_lms_submission` | Argumen berbeda | `src/server/supabaseLms.ts:330` | [20261225000000_lms_submission_grade_integrity.sql](../../../supabase/migrations/20261225000000_lms_submission_grade_integrity.sql) |
| `guardian_can_access_candidate` | Belum ada | `src/server/identityStore.ts:1104` | [20270208000000_guardian_pre_onboarding_candidate_finance.sql](../../../supabase/migrations/20270208000000_guardian_pre_onboarding_candidate_finance.sql) |
| `import_legacy_hris_employees` | Belum ada | `src/server/supabaseHris.ts:422` | [20261208000000_hris_legacy_employees_import.sql](../../../supabase/migrations/20261208000000_hris_legacy_employees_import.sql) |
| `import_legacy_library_books` | Belum ada | `src/server/supabaseLibrary.ts:311` | [20261207000000_library_legacy_catalog_import.sql](../../../supabase/migrations/20261207000000_library_legacy_catalog_import.sql) |
| `import_legacy_library_circulations` | Belum ada | `src/server/supabaseLibrary.ts:328` | [20261211000000_library_circulation_legacy_import.sql](../../../supabase/migrations/20261211000000_library_circulation_legacy_import.sql) |
| `link_hris_employee_account` | Belum ada | `src/server/supabaseHris.ts:238` | [20270413000000_hris_employee_account_scope.sql](../../../supabase/migrations/20270413000000_hris_employee_account_scope.sql) |
| `list_cbt_admin_assignment_page` | Belum ada | `src/server/supabaseCbt.ts:694` | [20270325000000_cbt_admin_assignment_pages.sql](../../../supabase/migrations/20270325000000_cbt_admin_assignment_pages.sql) |
| `list_cbt_admin_exam_page` | Belum ada | `src/server/supabaseCbt.ts:851` | [20270326000000_cbt_admin_exam_pages.sql](../../../supabase/migrations/20270326000000_cbt_admin_exam_pages.sql) |
| `list_cbt_admin_question_page` | Belum ada | `src/server/supabaseCbt.ts:189` | [20270323000000_cbt_admin_question_keyset_pages.sql](../../../supabase/migrations/20270323000000_cbt_admin_question_keyset_pages.sql) |
| `list_cbt_admin_student_labels` | Belum ada | `src/server/supabaseCbt.ts:328` | [20270324000000_cbt_admin_student_roster_pages.sql](../../../supabase/migrations/20270324000000_cbt_admin_student_roster_pages.sql) |
| `list_cbt_admin_student_page` | Belum ada | `src/server/supabaseCbt.ts:361` | [20270324000000_cbt_admin_student_roster_pages.sql](../../../supabase/migrations/20270324000000_cbt_admin_student_roster_pages.sql) |
| `list_tahfidz_leaderboard` | Belum ada | `src/server/supabaseTahfidz.ts:444` | [20270403000000_tahfidz_unique_memorization_leaderboard.sql](../../../supabase/migrations/20270403000000_tahfidz_unique_memorization_leaderboard.sql) |
| `manage_admin_ppdb_interview_appointment` | Belum ada | `src/server/supabasePpdb.ts:940`<br>`src/server/supabasePpdb.ts:975` | [20270415000000_ppdb_interview_schedule.sql](../../../supabase/migrations/20270415000000_ppdb_interview_schedule.sql) |
| `mark_tenant_crm_broadcast_interaction_logged` | Belum ada | `src/server/supabaseCrm.ts:415` | [20270404010000_crm_broadcast_idempotency.sql](../../../supabase/migrations/20270404010000_crm_broadcast_idempotency.sql) |
| `record_tahfidz_daily_targets_bulk` | Belum ada | `src/server/supabaseTahfidz.ts:1518` | [20270402000000_tahfidz_bulk_target_precision_guard.sql](../../../supabase/migrations/20270402000000_tahfidz_bulk_target_precision_guard.sql) |
| `record_tenant_crm_broadcast_delivery` | Belum ada | `src/server/supabaseCrm.ts:355`<br>`src/server/supabaseCrm.ts:364`<br>`src/server/supabaseCrm.ts:384`<br>`src/server/supabaseCrm.ts:393` | [20270404010000_crm_broadcast_idempotency.sql](../../../supabase/migrations/20270404010000_crm_broadcast_idempotency.sql) |
| `register_admin_ppdb_document_upload` | Belum ada | `src/server/supabasePpdb.ts:705` | [20270113000000_admin_ppdb_document_upload.sql](../../../supabase/migrations/20270113000000_admin_ppdb_document_upload.sql) |
| `reserve_tenant_crm_broadcast` | Belum ada | `src/server/supabaseCrm.ts:320` | [20270404010000_crm_broadcast_idempotency.sql](../../../supabase/migrations/20270404010000_crm_broadcast_idempotency.sql) |
| `save_cbt_tenant_settings` | Belum ada | `src/server/supabaseCbt.ts:462` | [20270321000000_cbt_tenant_settings_write_api.sql](../../../supabase/migrations/20270321000000_cbt_tenant_settings_write_api.sql) |
| `set_alumni_community_event_status` | Belum ada | `src/server/supabaseAlumni.ts:219` | [20270406000000_alumni_community_events.sql](../../../supabase/migrations/20270406000000_alumni_community_events.sql) |
| `submit_lms_assignment` | Argumen berbeda | `src/server/supabaseLms.ts:325` | [20261225000000_lms_submission_grade_integrity.sql](../../../supabase/migrations/20261225000000_lms_submission_grade_integrity.sql) |
| `submit_public_ppdb_idempotent` | Belum ada | `src/server/supabasePublicPpdb.ts:336` | [20270123000000_public_ppdb_idempotency.sql](../../../supabase/migrations/20270123000000_public_ppdb_idempotency.sql) |
| `upsert_alumni_tracer_response` | Belum ada | `src/server/supabaseAlumni.ts:303` | [20270408000000_alumni_tracer_study.sql](../../../supabase/migrations/20270408000000_alumni_tracer_study.sql) |

## Lokasi yang perlu pemeriksaan lanjutan

- `src/server/supabaseCooperative.ts:91` — penerus RPC dinamis.
- `src/server/supabaseEnterpriseUnits.ts:90` — penerus RPC dinamis.
- `src/server/supabaseFinance.ts:218` — penerus RPC dinamis.
- `src/server/supabaseFinanceBudget.ts:84` — penerus RPC dinamis.

## Tindak lanjut

1. Tinjau [triase migrasi](PTSAS_PRODUCTION_PENDING_MIGRATION_TRIAGE_2026-12-14.md) dan [perbandingan katalog](PTSAS_VQE_CATALOG_COMPARISON_2026-12-15.md). Tiga signature LMS terkait penambahan `p_request_id` pada source baru.
2. Buktikan restore PTSAS pada lingkungan terisolasi, lalu uji urutan migrasi dan kontrak pada salinan itu. Periksa consumer lama sebelum mengganti signature atau menghapus fungsi.
3. Uji izin role, batas tenant, dan transaksi dengan data sintetis pada lingkungan terisolasi. Kecocokan nama dan argumen saja belum membuktikan alur berjalan.

Untuk mengulang, ekspor nilai JSON `contracts` dari query katalog, lalu jalankan `node scripts/audit-supabase-rpc-contracts.mjs <contracts.json>`. Exit code 1 menandakan temuan yang perlu ditinjau.

## Pemeriksaan data pada salinan terisolasi

[Preflight agregat](RESTORED_PTSAS_BACKFILL_PREFLIGHT_READ_ONLY.sql) memeriksa potensi kunci permintaan ganda, profil pencatat yang hilang, kandidat pengisian email wali, serta rentang dan relasi setoran Ziyadah. Jalankan hanya pada salinan PTSAS yang dipulihkan setelah prasyarat tersedia, termasuk katalog Surah dari `20270320`, sebelum migrasi proyeksi `20270403`. Query dapat memindai tabel besar dan hanya mengembalikan jumlah.

Sintaks dan hasil agregat diuji baca-saja pada VQE. Hasil VQE tidak membuktikan kondisi data PTSAS. Hasil jumlah proyeksi merupakan batas atas sebelum deduplikasi, dan pemeriksaan ini tidak menggantikan restore, pengujian migrasi, atau peninjauan konflik per rekaman.
