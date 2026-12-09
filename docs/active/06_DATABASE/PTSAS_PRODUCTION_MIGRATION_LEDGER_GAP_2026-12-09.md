# PTSAS Production Migration Ledger Gap — 2026-12-09

## Ringkasan baca-saja

Perbandingan dilakukan antara daftar file migrasi pada branch PR #320 (`codex/rbac-screen-field-20261128`) dan ledger `supabase_migrations.schema_migrations` PTSAS Production. Pemeriksaan ini membaca metadata migrasi saja; tidak membaca baris aplikasi dan tidak mengubah Production.

| Ukuran | Source | PTSAS Production |
| --- | ---: | ---: |
| Versi migration | 174 | 100 |
| Versi source yang tidak tercatat pada ledger Production | — | 74 |
| Versi ledger tanpa pasangan file source | — | 0 |
| Nama ledger kosong | — | 3 |

Versi migration tertinggi di source adalah `20270412000000`; tertinggi di ledger Production adalah `20270316000000`.

**Batas temuan:** versi yang belum tercatat tidak membuktikan DDL-nya belum pernah diterapkan manual. Ledger bukan bukti lengkap kondisi schema. Jangan menjalankan `supabase db push` massal hanya berdasarkan daftar ini.

## Versi source yang belum ada pada ledger Production

### 2026-12

| Versi | File migration |
| --- | --- |
| `20261207000000` | `20261207000000_library_legacy_catalog_import.sql` |
| `20261208000000` | `20261208000000_hris_legacy_employees_import.sql` |
| `20261210000000` | `20261210000000_cooperative_supplier_import_status.sql` |
| `20261211000000` | `20261211000000_library_circulation_legacy_import.sql` |
| `20261213000000` | `20261213000000_marketplace_mutation_payload_guard.sql` |
| `20261214000000` | `20261214000000_donation_mutation_payload_guard.sql` |
| `20261216000000` | `20261216000000_tahfidz_session_result_integrity.sql` |
| `20261217000000` | `20261217000000_tahfidz_target_tenant_business_date.sql` |
| `20261218000000` | `20261218000000_cbt_server_authoritative_deadline.sql` |
| `20261220000000` | `20261220000000_inventory_adjustment_payload_guard.sql` |
| `20261222000000` | `20261222000000_ga_inventory_event_payload_guard.sql` |
| `20261223000000` | `20261223000000_cbt_request_payload_guard.sql` |
| `20261224000000` | `20261224000000_lms_request_payload_guard.sql` |
| `20261225000000` | `20261225000000_lms_submission_grade_integrity.sql` |
| `20261226000000` | `20261226000000_lms_learning_record_integrity.sql` |
| `20261227000000` | `20261227000000_lms_progress_integrity.sql` |
| `20261228000000` | `20261228000000_boarding_attendance_active_students.sql` |
| `20261229000000` | `20261229000000_boarding_attendance_retry_after_status_change.sql` |
| `20261230000000` | `20261230000000_cooperative_financial_legacy_import.sql` |

### 2027-01

| Versi | File migration |
| --- | --- |
| `20270101000000` | `20270101000000_profiles_user_directory_indexes.sql` |
| `20270104000000` | `20270104000000_guardian_boarding_access.sql` |
| `20270109000000` | `20270109000000_boarding_room_history_baseline.sql` |
| `20270111000000` | `20270111000000_ppdb_document_access_audit.sql` |
| `20270113000000` | `20270113000000_admin_ppdb_document_upload.sql` |
| `20270119000000` | `20270119000000_master_data_student_search_indexes.sql` |
| `20270120000000` | `20270120000000_communication_import_canonical_audience.sql` |
| `20270121000000` | `20270121000000_tenant_admin_bootstrap.sql` |
| `20270122000000` | `20270122000000_lms_learning_record_tenant_fk.sql` |
| `20270123000000` | `20270123000000_public_ppdb_idempotency.sql` |
| `20270127000000` | `20270127000000_fix_cbt_answer_object_limit.sql` |
| `20270131000000` | `20270131000000_finance_legacy_unit_assignment.sql` |

### 2027-02

| Versi | File migration |
| --- | --- |
| `20270205000000` | `20270205000000_guardian_self_registration.sql` |
| `20270207000000` | `20270207000000_public_schema_migration_ownership.sql` |
| `20270208000000` | `20270208000000_guardian_pre_onboarding_candidate_finance.sql` |
| `20270209000000` | `20270209000000_harden_ppdb_trigger_search_path.sql` |
| `20270210000000` | `20270210000000_internalize_tenant_rls_helpers.sql` |
| `20270211000000` | `20270211000000_optimize_profile_rls_initplans.sql` |
| `20270212000000` | `20270212000000_optimize_core_tenant_query_indexes.sql` |
| `20270215000000` | `20270215000000_harden_reference_relationship_contract.sql` |
| `20270217000000` | `20270217000000_index_tenant_choice_foreign_keys.sql` |
| `20270220000000` | `20270220000000_student_nis_source_idempotency.sql` |
| `20270221000000` | `20270221000000_enforce_auto_business_identifiers.sql` |
| `20270224000000` | `20270224000000_ga_business_identifier_update_guard.sql` |
| `20270225000000` | `20270225000000_restore_idempotency_for_generated_identifiers.sql` |
| `20270226000000` | `20270226000000_ppdb_onboarding_uses_tenant_nis_grade_code.sql` |
| `20270227000000` | `20270227000000_remove_redundant_document_number_index.sql` |

### 2027-03

| Versi | File migration |
| --- | --- |
| `20270303000000` | `20270303000000_master_data_student_import_relationships.sql` |
| `20270304000000` | `20270304000000_student_room_assignment_reference_locks.sql` |
| `20270307000000` | `20270307000000_tenant_settings_conflict_http_409.sql` |
| `20270320000000` | `20270320000000_tahfidz_quran_surah_catalog.sql` |
| `20270321000000` | `20270321000000_cbt_tenant_settings_write_api.sql` |
| `20270322000000` | `20270322000000_cbt_admin_dashboard_summary.sql` |
| `20270323000000` | `20270323000000_cbt_admin_question_keyset_pages.sql` |
| `20270324000000` | `20270324000000_cbt_admin_student_roster_pages.sql` |
| `20270325000000` | `20270325000000_cbt_admin_assignment_pages.sql` |
| `20270326000000` | `20270326000000_cbt_admin_exam_pages.sql` |
| `20270327000000` | `20270327000000_tahfidz_persisted_leaderboard.sql` |
| `20270328000000` | `20270328000000_tahfidz_bulk_daily_target_write_api.sql` |
| `20270329000000` | `20270329000000_tahfidz_target_decimal_precision.sql` |
| `20270330000000` | `20270330000000_add_core_composite_fk_indexes.sql` |
| `20270331000000` | `20270331000000_tahfidz_active_days_leaderboard.sql` |

### 2027-04

| Versi | File migration |
| --- | --- |
| `20270401000000` | `20270401000000_tahfidz_monthly_leaderboard.sql` |
| `20270402000000` | `20270402000000_tahfidz_bulk_target_precision_guard.sql` |
| `20270403000000` | `20270403000000_tahfidz_unique_memorization_leaderboard.sql` |
| `20270404000000` | `20270404000000_tahfidz_unique_ayah_projection_indexes.sql` |
| `20270404010000` | `20270404010000_crm_broadcast_idempotency.sql` |
| `20270405000000` | `20270405000000_role_permission_fallback.sql` |
| `20270406000000` | `20270406000000_alumni_community_events.sql` |
| `20270407000000` | `20270407000000_hris_shift_scheduling.sql` |
| `20270408000000` | `20270408000000_alumni_tracer_study.sql` |
| `20270409000000` | `20270409000000_rbac_role_module_ceiling.sql` |
| `20270410000000` | `20270410000000_pegawai_operational_rbac.sql` |
| `20270411000000` | `20270411000000_align_operational_admin_module_guards.sql` |
| `20270412000000` | `20270412000000_align_superadmin_operational_module_guards.sql` |

## Entri ledger Production tanpa nama

| Versi |
| --- |
| `20261205000000` |
| `20261206000000` |
| `20270118000000` |

## Dampak untuk cutover

- Kueri katalog baca-saja yang dicatat di audit gap menunjukkan beberapa fungsi dan helper yang ditargetkan migration guard tidak tersedia dengan tanda tangan source. Temuan tersebut perlu dicocokkan dengan DDL aktual sebelum migration diterapkan.
- Empat migration dependency yang relevan terhadap temuan fungsi Production ialah `20261213000000_marketplace_mutation_payload_guard`, `20261225000000_lms_submission_grade_integrity`, `20270321000000_cbt_tenant_settings_write_api`, dan `20270408000000_alumni_tracer_study`. Versi tersebut ada dalam daftar gap di atas.
- Sebelum rilis Production, backend perlu membandingkan DDL aktual untuk fungsi, tabel, constraint, policy RLS, trigger, grant, Storage, dan auth references; membuktikan backup dan restore; lalu menyusun urutan migration dengan rehearsal dari snapshot baseline yang mewakili Production.
- Migration `20270411000000` dan `20270412000000` telah diterapkan dan diverifikasi di VQE staging saja. Keduanya belum diterapkan ke PTSAS Production.
- Tidak ada perubahan Production pada pemeriksaan ini.