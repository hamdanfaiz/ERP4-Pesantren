# Snapshot Ledger Migrasi Production — 9 Desember 2026

## Tujuan dan batas pemeriksaan

Snapshot ini memperbarui **metadata versi dan nama migrasi** untuk membantu handoff kepada tim backend. Pemeriksaan hanya memakai daftar migrasi source dan operasi Supabase baca-saja, termasuk query SELECT pada supabase_migrations.schema_migrations; tidak membaca DDL atau baris data aplikasi dan tidak mengubah migrasi, database, feature flag, Auth, Storage, atau deployment.

## Hasil perbandingan

Source adalah 172 file `supabase/migrations/*.sql` pada head PR #320 `d0e6dd1914a6211e432d8360616e0f7d66972ede`.

| Lingkungan | Project ref | Status proyek | Entri ledger | Pasangan versi/nama cocok source | Source belum tercatat | Nama ledger kosong |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| VQE staging | `vqemuyzveuirlkvdggjd` | `ACTIVE_HEALTHY` | 172 | 172/172 | 0 | 0 |
| PTSAS Production | `ptsasgdvgrbdtgyqieie` | `ACTIVE_HEALTHY` | 100 | 97/100 | 72 | 3 |

Tiga versi PTSAS yang tidak memiliki nama adalah `20261205000000`, `20261206000000`, dan `20270118000000`. Ketiganya memiliki file source dengan nama; keberadaan versi saja tidak membuktikan SQL pada file terkait sudah diterapkan.

Tidak ditemukan versi Production di luar 172 versi source. Rincian 72 versi yang tidak tercatat serta penanda triase SQL-nya ada pada [inventaris triase statis 30 November](PTSAS_PRODUCTION_PENDING_MIGRATION_STATIC_TRIAGE_2026-11-30.md). Inventaris itu berisi daftar untuk investigasi, **bukan** daftar perintah migrasi.

Revalidasi baca-saja pada 9 Desember 2026 membandingkan ledger PTSAS dengan 172 nama file migrasi pada source PR #320. Hasilnya: 97 pasangan cocok, tiga baris pada versi yang sama tidak memiliki nama di ledger, 72 versi source belum tercatat, dan tidak ada versi ledger di luar source. VQE mencatat 172 versi/nama source.

### Daftar versi source yang belum tercatat di ledger PTSAS

Daftar ini adalah hasil selisih metadata `version`, bukan daftar aman untuk dijalankan. Efek SQL bisa saja pernah diterapkan manual tanpa entri ledger; bandingkan DDL objek aktual dan dependensinya sebelum menyimpulkan tiap migrasi perlu diterapkan.

| Versi | Nama file migrasi source |
| --- | --- |
| `20261207000000` | `library_legacy_catalog_import` |
| `20261208000000` | `hris_legacy_employees_import` |
| `20261210000000` | `cooperative_supplier_import_status` |
| `20261211000000` | `library_circulation_legacy_import` |
| `20261213000000` | `marketplace_mutation_payload_guard` |
| `20261214000000` | `donation_mutation_payload_guard` |
| `20261216000000` | `tahfidz_session_result_integrity` |
| `20261217000000` | `tahfidz_target_tenant_business_date` |
| `20261218000000` | `cbt_server_authoritative_deadline` |
| `20261220000000` | `inventory_adjustment_payload_guard` |
| `20261222000000` | `ga_inventory_event_payload_guard` |
| `20261223000000` | `cbt_request_payload_guard` |
| `20261224000000` | `lms_request_payload_guard` |
| `20261225000000` | `lms_submission_grade_integrity` |
| `20261226000000` | `lms_learning_record_integrity` |
| `20261227000000` | `lms_progress_integrity` |
| `20261228000000` | `boarding_attendance_active_students` |
| `20261229000000` | `boarding_attendance_retry_after_status_change` |
| `20261230000000` | `cooperative_financial_legacy_import` |
| `20270101000000` | `profiles_user_directory_indexes` |
| `20270104000000` | `guardian_boarding_access` |
| `20270109000000` | `boarding_room_history_baseline` |
| `20270111000000` | `ppdb_document_access_audit` |
| `20270113000000` | `admin_ppdb_document_upload` |
| `20270119000000` | `master_data_student_search_indexes` |
| `20270120000000` | `communication_import_canonical_audience` |
| `20270121000000` | `tenant_admin_bootstrap` |
| `20270122000000` | `lms_learning_record_tenant_fk` |
| `20270123000000` | `public_ppdb_idempotency` |
| `20270127000000` | `fix_cbt_answer_object_limit` |
| `20270131000000` | `finance_legacy_unit_assignment` |
| `20270205000000` | `guardian_self_registration` |
| `20270207000000` | `public_schema_migration_ownership` |
| `20270208000000` | `guardian_pre_onboarding_candidate_finance` |
| `20270209000000` | `harden_ppdb_trigger_search_path` |
| `20270210000000` | `internalize_tenant_rls_helpers` |
| `20270211000000` | `optimize_profile_rls_initplans` |
| `20270212000000` | `optimize_core_tenant_query_indexes` |
| `20270215000000` | `harden_reference_relationship_contract` |
| `20270217000000` | `index_tenant_choice_foreign_keys` |
| `20270220000000` | `student_nis_source_idempotency` |
| `20270221000000` | `enforce_auto_business_identifiers` |
| `20270224000000` | `ga_business_identifier_update_guard` |
| `20270225000000` | `restore_idempotency_for_generated_identifiers` |
| `20270226000000` | `ppdb_onboarding_uses_tenant_nis_grade_code` |
| `20270227000000` | `remove_redundant_document_number_index` |
| `20270303000000` | `master_data_student_import_relationships` |
| `20270304000000` | `student_room_assignment_reference_locks` |
| `20270307000000` | `tenant_settings_conflict_http_409` |
| `20270320000000` | `tahfidz_quran_surah_catalog` |
| `20270321000000` | `cbt_tenant_settings_write_api` |
| `20270322000000` | `cbt_admin_dashboard_summary` |
| `20270323000000` | `cbt_admin_question_keyset_pages` |
| `20270324000000` | `cbt_admin_student_roster_pages` |
| `20270325000000` | `cbt_admin_assignment_pages` |
| `20270326000000` | `cbt_admin_exam_pages` |
| `20270327000000` | `tahfidz_persisted_leaderboard` |
| `20270328000000` | `tahfidz_bulk_daily_target_write_api` |
| `20270329000000` | `tahfidz_target_decimal_precision` |
| `20270330000000` | `add_core_composite_fk_indexes` |
| `20270331000000` | `tahfidz_active_days_leaderboard` |
| `20270401000000` | `tahfidz_monthly_leaderboard` |
| `20270402000000` | `tahfidz_bulk_target_precision_guard` |
| `20270403000000` | `tahfidz_unique_memorization_leaderboard` |
| `20270404000000` | `tahfidz_unique_ayah_projection_indexes` |
| `20270404010000` | `crm_broadcast_idempotency` |
| `20270405000000` | `role_permission_fallback` |
| `20270406000000` | `alumni_community_events` |
| `20270407000000` | `hris_shift_scheduling` |
| `20270408000000` | `alumni_tracer_study` |
| `20270409000000` | `rbac_role_module_ceiling` |
| `20270410000000` | `pegawai_operational_rbac` |

## Pemeriksaan Advisor baca-saja — 9 Desember 2026

Advisor Production melaporkan perlindungan kata sandi bocor nonaktif, dua peringatan RLS initplan (`profiles`, `user_profiles`), empat helper `SECURITY DEFINER` yang dapat dieksekusi `authenticated`, satu indeks duplikat pada `document_records`, dan `search_path` mutable pada `public.erp4_ppdb_update_updated_at_column()`.

Temuan tersebut memiliki kandidat koreksi di source, tetapi tidak boleh langsung diterapkan berdasarkan Advisor atau metadata ledger saja:

| Temuan Advisor PTSAS | Kandidat source | Catatan dependensi |
| --- | --- | --- |
| `search_path` mutable pada trigger PPDB | `supabase/migrations/20270209000000_harden_ppdb_trigger_search_path.sql` | Mengunci `search_path` fungsi ke `pg_catalog`; verifikasi definisi trigger/fungsi aktual terlebih dahulu. |
| Helper tenant `SECURITY DEFINER` di schema `public` | `supabase/migrations/20270210000000_internalize_tenant_rls_helpers.sql` | Memindahkan helper ke `private` dan mempertahankan hak `authenticated` untuk pemakaian internal policy; periksa apakah schema `private` tidak diekspos oleh Data API serta semua consumer/policy masih terhubung. Jangan sekadar mencabut `EXECUTE`. |
| RLS initplan pada profil | `supabase/migrations/20270211000000_optimize_profile_rls_initplans.sql` | Bergantung pada helper privat dari migrasi sebelumnya; jangan jalankan sebelum helper dan semua policy siap. |
| Dua indeks dokumen identik | `supabase/migrations/20270227000000_remove_redundant_document_number_index.sql` | Menghapus indeks lama setelah indeks nomor ternormalisasi tersedia. Migration pembuat indeks ternormalisasi `20270222000000_extend_naming_series_business_identifiers.sql` harus dibandingkan dan dipastikan aman terlebih dahulu. |
| Leaked-password protection nonaktif | Pengaturan Supabase Auth, bukan migration database | Memerlukan keputusan konfigurasi Auth dan validasi alur sandi; tidak diubah dalam pemeriksaan ini. |

Semua versi kandidat migration tersebut tidak tercatat pada ledger PTSAS saat diperiksa. Karena ledger bukan bukti DDL, bandingkan schema aktual, policy, ACL, trigger, dan indeks sebelum menyusun urutan cutover. Tidak ada perubahan Production.

VQE Advisor masih memberi peringatan initplan untuk `tahfidz_student_ayah_progress_owner_all`. Kueri `pg_policies` baca-saja menunjukkan `current_setting(...)` sudah di dalam `SELECT`, sedangkan policy ditujukan kepada role `postgres` dengan perintah `ALL`. Catat sebagai peringatan yang memerlukan validasi query plan dan jalur pemanggilan; jangan menambah migration optimasi secara spekulatif. Leaked-password protection VQE juga nonaktif.

## Inventaris RLS dan grant tabel

Katalog PostgreSQL dibaca pada 6 Desember 2026. Semua relasi tabel publik yang dihitung mengaktifkan RLS dan FORCE RLS. Pemeriksaan grant langsung menemukan lima grant SELECT untuk authenticated di masing-masing proyek dan tidak menemukan grant tabel kepada PUBLIC atau anon.

| Lingkungan | Tabel/partisi publik | RLS nonaktif | FORCE RLS nonaktif | Policy | Grant langsung authenticated | Grant anon/PUBLIC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| VQE staging | 188 | 0 | 0 | 6 (5 authenticated, 1 postgres internal) | 5 SELECT | 0 |
| PTSAS Production | 162 | 0 | 0 | 5 (authenticated SELECT) | 5 SELECT | 0 |

Terdapat 26 lebih sedikit tabel/partisi publik di PTSAS daripada VQE. Perbedaan ini menguatkan kebutuhan rekonsiliasi DDL sebelum promosi; jumlah tabel saja tidak menunjukkan migrasi mana yang menyebabkan selisih. Sebanyak 157 relasi PTSAS dan 182 relasi VQE tidak memiliki policy. Karena tidak ada grant langsung browser role pada relasi tersebut, akses tabel langsung oleh anon/authenticated tertutup; layanan server istimewa tetap harus ditinjau per route dan fungsi.

Inventaris katalog ini bukan audit lengkap terhadap definisi view, hak EXECUTE fungsi, jalur server istimewa, atau Storage. RLS aktif sendiri tidak membuktikan setiap alur aplikasi tenant-safe.

## Arti hasil dan tindak lanjut

- VQE cocok dengan source pada metadata ledger saat diperiksa. Ini tidak membuktikan checksum, kesetaraan DDL, seluruh alur API, atau UAT setiap modul.
- PTSAS belum cocok dengan metadata source. Tiga nama kosong dan 72 versi source yang belum tercatat perlu ditinjau oleh pemilik database.
- Ledger tidak membuktikan apakah efek migrasi yang tidak tercatat sudah diterapkan manual. Sebelum menetapkan urutan promosi, tim backend perlu membandingkan DDL aktual dengan source, memetakan dependensi dan efek tiap migrasi, serta menunjukkan bukti backup dan restore yang berhasil.
- CI PR #320 menjalankan rehearsal pada database Supabase lokal terisolasi; hasil itu bukan backup/restore Production dan bukan izin untuk menerapkan migrasi ke PTSAS.
- Jangan menjalankan `db push`, memperbaiki ledger, atau menerapkan migrasi Production berdasarkan snapshot ini saja.

## Bukti source

- Head PR #320 saat revalidasi metadata: [`d0e6dd1`](https://github.com/hamdanfaiz/ERP4-Pesantren/commit/d0e6dd1914a6211e432d8360616e0f7d66972ede). File migrasi tidak berubah pada commit pengujian pesan HRIS ini.
- Metadata ledger penuh VQE/PTSAS dicocokkan baca-saja dengan source pada 9 Desember 2026.
- Katalog database, DDL, dan record aplikasi tidak dibaca.


