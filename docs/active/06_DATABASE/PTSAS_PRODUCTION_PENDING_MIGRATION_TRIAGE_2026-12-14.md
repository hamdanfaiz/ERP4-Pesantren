# Rekonsiliasi statis migrasi PTSAS — 14 Desember 2026

**Status:** audit baca-saja atas source dan metadata Production. Tidak ada SQL migrasi yang dijalankan; tidak ada perubahan database, Auth, Storage, flag, atau hosting.

## Ringkasan keputusan

Jangan perlakukan gap PTSAS sebagai 77 migrasi baru yang bisa langsung diterapkan berurutan tanpa rehearsal. PTSAS sudah mencatat sampai versi `20270316000000`, tetapi **49 dari 77 versi source yang belum tercatat lebih lama atau sama dengan high-water mark Production**. Artinya ledger PTSAS memuat migrasi yang lebih baru sementara banyak migrasi pendahulunya hilang. Apply biasa belum membuktikan bahwa hasil akhirnya akan sama dengan replay source. Dibutuhkan rehearsal dari backup PTSAS yang dapat dipulihkan, memakai urutan dan mode `include-all` yang tepat, lalu perbandingan objek hasil.

## Baseline dan bukti

- Source yang diperiksa: `hamdanfaiz/ERP4-Pesantren`, PR #320, branch `codex/rbac-screen-field-20261128`, commit `27ae4568b6b79c0a051144d416d94d0bfff9a21a`.
- Direktori `supabase/migrations` berisi **177** file.
- Ledger PTSAS berisi **100** versi. Semua 100 versi ditemukan di source; **97** nama ledger cocok dengan nama file source, dan tiga versi mencatat nama kosong: `20261205000000`, `20261206000000`, dan `20270118000000`.
- **77** versi source belum tercatat di PTSAS.
- High-water ledger PTSAS: `20270316000000`. Sebanyak **49** versi yang belum tercatat berada sebelum/hingga high-water ini; 28 berada setelahnya.
- Staging VQE aktif dan ledger-nya cocok **177/177** versi serta nama pada source di commit yang sama. Katalog `public`: **191 tabel; 191 RLS dan FORCE RLS**. PTSAS: **162 tabel; 162 RLS dan FORCE RLS**.
- Selisih 29 tabel VQE-only tepat sama dengan 29 target `CREATE TABLE` dari 77 migrasi pending. Tidak satu pun target tabel baru itu sudah ada di PTSAS.
- PTSAS telah memasang `pg_trgm 1.6` dan `pgcrypto 1.3`; source menggunakan `CREATE EXTENSION IF NOT EXISTS` untuk keduanya.
- Pemeriksaan tidak membaca isi baris tabel aplikasi. Daftar tabel Supabase menampilkan metadata jumlah baris, tetapi jumlah itu tidak dipakai untuk membenarkan backfill.

Metode: file migrasi dibaca dari GitHub pada commit di atas; ledger dibaca lewat MCP Supabase; tabel/RLS/FORCE RLS dan ekstensi dibaca dari katalog PostgreSQL. Pengelompokan statement dibuat dengan pemindai statis yang memahami komentar, kutip, dan dollar-quoted body; ini bukan eksekusi PostgreSQL atau parser lengkap.

## Hasil pemindaian statement

Di antara 77 file pending terdapat 82 `ALTER TABLE`, 77 `CREATE INDEX`, 29 `CREATE TABLE`, 113 definisi/pembaruan fungsi, 17 trigger, 129 `REVOKE`, 104 `GRANT`, 11 blok `DO`, dan 7 deklarasi ekstensi. Tujuh puluh tujuh file berisi 67 pasangan eksplisit `BEGIN/COMMIT`; **10 file tidak memuat batas transaksi eksplisit**:

- `20261210000000_cooperative_supplier_import_status.sql`
- `20270101000000_profiles_user_directory_indexes.sql`
- `20270121000000_tenant_admin_bootstrap.sql`
- `20270207000000_public_schema_migration_ownership.sql`
- `20270212000000_optimize_core_tenant_query_indexes.sql`
- `20270224000000_ga_business_identifier_update_guard.sql`
- `20270226000000_ppdb_onboarding_uses_tenant_nis_grade_code.sql`
- `20270227000000_remove_redundant_document_number_index.sql`
- `20270307000000_tenant_settings_conflict_http_409.sql`
- `20270330000000_add_core_composite_fk_indexes.sql`

Sebelum replay, pastikan perilaku transaction runner untuk file-file tersebut dan dampak partial failure. Pemindaian tidak menemukan `DROP TABLE`, `DELETE FROM`, atau `TRUNCATE` sebagai statement migrasi tingkat atas. Sepuluh `DROP` objek tingkat atas terdiri dari tiga signature RPC LMS lama, tiga indeks, tiga trigger (satu Finance dan dua validasi Tahfidz), serta satu policy Tahfidz. Penggantian API dan trigger tetap dapat memutus consumer.

Pemindaian header menemukan 53 statement fungsi `SECURITY DEFINER`; semuanya mencantumkan `SET search_path`. Pemindaian ACL tingkat statement tidak menemukan `GRANT` fungsi ke `anon` atau `PUBLIC`; enam `GRANT EXECUTE TO authenticated` hanya menargetkan empat helper pada schema `private` (dua helper diubah lagi pada migrasi RBAC berikutnya). Source wrapper LMS `src/server/supabaseLms.ts` mengirim `p_request_id` untuk tiga RPC yang signature lamanya dihapus, sehingga consumer pada source head sudah memakai kontrak baru. Ini belum memeriksa semua consumer/deployment lama, hak efektif hasil default privilege, atau isi lengkap fungsi. Bandingkan hak `EXECUTE`, validasi tenant/actor, dan jalur pemanggil dengan baseline live; temuan Advisor Production sebelumnya juga harus ditutup terpisah.

## Dampak data yang perlu diuji sebelum apply

Source berisi **7 INSERT dan 2 UPDATE tingkat migrasi**:

1. `20261213000000_marketplace_mutation_payload_guard.sql`: empat backfill request idempotensi dari produk, pergerakan stok, pesanan, dan event status. Gunakan `ON CONFLICT DO NOTHING`; sebelum replay, periksa pada salinan database bahwa `client_request_id` lama unik per tenant dan setiap operasi historis terpetakan ke operation/payload yang benar.
2. `20261214000000_donation_mutation_payload_guard.sql`: backfill ledger request dari event audit. Cocokkan deduplikasi, jenis entitas/aksi, serta kemungkinan fingerprint `NULL` dengan kontrak replay runtime.
3. `20270205000000_guardian_self_registration.sql`: mengisi email yang kosong pada `guardians.details` dari kandidat yang terhubung. Walau dibatasi oleh tenant dan hanya mengisi nilai kosong, ini menulis PII; validasi hubungan kandidat-wali dan konflik email harus dilakukan di rehearsal.
4. `20270320000000_tahfidz_quran_surah_catalog.sql`: menanam katalog 114 Surah (jumlah 6.236 ayat), mengisi `surah_number` pada record Tahfidz yang namanya cocok, dan menambah foreign key. Blok validasi memastikan katalog lengkap, tetapi variasi ejaan nama Surah pada record lama dapat tidak cocok; ukur dan tinjau itu pada salinan sebelum penerapan.
5. `20270403000000_tahfidz_unique_memorization_leaderboard.sql`: membentuk proyeksi satu baris per ayat Ziyadah dari rentang ayat historis. Migrasi menolak rentang tidak valid dan mengunci `tahfidz_records` dengan `SHARE ROW EXCLUSIVE`. Uji cardinality, durasi, kapasitas indeks, dan waktu lock pada salinan Production; data Production tidak diperiksa dalam audit ini.

Pemindaian juga menemukan blok `DO` yang membuat indeks search trigram jika `pg_trgm` tersedia, guard FK yang menghentikan replay saat referensi lintas tenant ditemukan, serta pembaruan body fungsi via pencocokan fragmen pada `20270412000000_align_superadmin_operational_module_guards.sql`. Pembaruan terakhir sengaja gagal jika fragmen target tidak cocok tepat seperti yang diharapkan; divergensi fungsi Production harus direkonsiliasi sebelum menjalankannya.

## Penghapusan dan kompatibilitas

- `20261225000000_lms_submission_grade_integrity.sql` menghapus signature `submit_lms_assignment(UUID, UUID, UUID, TEXT, TEXT)` dan `grade_lms_submission(UUID, UUID, UUID, NUMERIC, TEXT)`.
- `20261226000000_lms_learning_record_integrity.sql` menghapus signature `add_lms_learning_record(UUID, UUID, TEXT, UUID, INTEGER, TEXT)`.
- `20261207000000_library_legacy_catalog_import.sql` menghapus `library_books_isbn_uq`; pastikan penggantinya memberi aturan normalisasi/keunikan ISBN yang sama.
- `20270119000000_master_data_student_search_indexes.sql` mengganti `students_tenant_name_idx`.
- `20270215000000_harden_reference_relationship_contract.sql` menghapus trigger `finance_expenses_link_category`.
- `20270227000000_remove_redundant_document_number_index.sql` menghapus indeks dokumen lama; Advisor Production sebelumnya memang menemukan indeks duplikat, tetapi rekonsiliasi ini tetap harus dibuktikan saat replay.
- `20270320000000_tahfidz_quran_surah_catalog.sql` mengganti dua trigger validasi record Tahfidz dengan katalog/FK/validasi baru.
- `20270404000000_tahfidz_unique_ayah_projection_indexes.sql` mengganti policy proyeksi leaderboard yang dibuat versi sebelumnya.

Sebelum apply, pencarian consumer pada source dan smoke test harus membuktikan bahwa RPC lama tidak lagi dipanggil dan semantik baru tetap cocok. Jangan menyamakan status migrasi dengan bukti bahwa seluruh consumer sudah berpindah.

## Urutan, tanggal versi, dan rekonsiliasi

- **49 gap sebelum/hingga high-water `20270316000000`** mencakup impor legacy, ledger idempotensi, guardian/PPDB, perubahan RLS helper, indeks, validasi relasi, dan penjagaan identitas otomatis. Ini menunjukkan migrasi PTSAS bukan sekadar ekor linear source.
- **71 dari 77 file pending bertanggal setelah 14 Desember 2026**, sampai `20270415000000`. Sebagian besar timestamp source masih di masa depan untuk tanggal audit. Karena VQE telah mencatat semuanya, jangan mengganti versi file satu per satu tanpa rencana ledger Source/VQE/PTSAS bersama. Migrasi baru yang diberi timestamp hari ini dapat berada sebelum banyak versi yang telah terpasang di VQE.
- Ketiga baris Production tanpa nama tetap tercatat berdasarkan versinya; jangan menandainya pending atau mengedit ledger hanya demi mengisi nama tanpa bukti dan prosedur rekonsiliasi.
- `--include-all`/dry-run saja tidak membuktikan schema convergence. Migrasi versi lebih tua yang baru diaplikasikan tidak akan otomatis mengulang migrasi versi baru yang sudah tercatat di Production; urutan itu dapat meninggalkan definisi fungsi/constraint yang tidak sesuai source.

## Rencana aman sebelum migrasi Production

1. Pertahankan PTSAS tanpa perubahan sampai ada backup Production yang berhasil dipulihkan pada lingkungan terisolasi dan versi/urutan 77 gap ini diuji pada salinan tersebut.
2. Rehearse migrasi dengan commit source persis `27ae4568b6b79c0a051144d416d94d0bfff9a21a`, termasuk versi pending sebelum high-water, lalu bandingkan tabel/kolom, constraint, indeks, policy, fungsi, trigger, ACL, dan perilaku API dengan VQE.
3. Validasi backfill dan kompatibilitas RPC yang diuraikan di atas pada data salinan; ukur lock dan durasi. Hentikan jika migrasi gagal di tengah, menabrak objek manual, atau meninggalkan definisi source lama.
4. Tutup gate build UAT pada commit yang sama. CI run `49135058906` lulus pada head `27ae456` sebelum dokumen triage ini; CI replay lokal menggunakan fixture sintetis, bukan backup/restore PTSAS. Preview Hostinger head PR terbaru belum terverifikasi dari sesi ini.
5. Setelah rehearsal dan verifikasi berhasil, siapkan batch apply dengan ledger/backup/hasil sebelum-sesudah dan lanjutkan sesuai otorisasi cutover Production yang telah diberikan sebelumnya. Setelah apply, ulangi pemeriksaan katalog, ledger, Advisor, serta smoke test role/tenant.

## Advisor dan hak tabel — pembacaan ulang 14 Desember

- **PTSAS** masih memiliki warning: perlindungan kata sandi bocor nonaktif; dua policy RLS dengan auth/current-setting init-plan; empat fungsi `SECURITY DEFINER` di schema `public` dapat dipanggil `authenticated`; satu duplicate index di `document_records`; dan satu fungsi trigger PPDB dengan `search_path` yang dapat berubah.
- **VQE** memiliki warning perlindungan kata sandi bocor nonaktif dan satu init-plan warning pada policy `tahfidz_student_ayah_progress_owner_all`. Ekspresi policy saat ini sudah membungkus `current_setting()` dalam scalar subquery, tetapi Advisor masih menandainya. Jangan ubah ekspresi tanpa memeriksa plan dan hasil benchmark; tidak ada perubahan yang dibuat.
- Hak efektif SELECT tingkat tabel: pada kedua proyek, `authenticated` memiliki SELECT pada lima tabel ber-policy (`candidate_documents`, `candidates`, `profiles`, `tenants`, `user_profiles`); `anon` tidak memiliki SELECT. `service_role` memiliki SELECT pada 157/162 tabel PTSAS dan 184/191 VQE. Karena service role melewati RLS, pemanggil backend istimewa harus menerapkan pembatasan tenant/aktor di route dan RPC.
- Temuan INFO “RLS enabled no policy” masing-masing 157 PTSAS dan 185 VQE sesuai dengan tabel tanpa policy; hal itu tidak menjadikan tabel tersebut dapat dibaca role browser tanpa grant. Erratum efektif SELECT juga dicatat pada laporan katalog/readiness agar temuan lama tidak disalahartikan.

## Status setelah audit ini

- Migrasi source: ditelaah statis; **belum dinyatakan aman untuk Production**.
- VQE: ledger dan katalog terkonfirmasi sesuai source, semua tabel mengaktifkan RLS/FORCE RLS.
- PTSAS: belum konvergen; 77 versi belum tercatat, termasuk 49 out-of-order relatif pada high-water.
- Tidak ada perubahan Production. Kebutuhan backup/restore rehearsal dan UAT build terbaru masih menghalangi cutover.
- Progress project belum berubah dari checkpoint: source/runtime **86%**, staging/UAT/handoff/cutover **68%**. Rekonsiliasi baca-saja menambah kejelasan gap tetapi belum menutup gate migrasi.

Rujukan:
- Rekonsiliasi katalog 13 Desember: `PTSAS_PRODUCTION_VQE_CATALOG_DIFF_2026-12-13.md`.
- Runbook Production: `PTSAS_PRODUCTION_MIGRATION_RUNBOOK_2026-11-06.md`.
- Source migrasi: `supabase/migrations/`.

## Lampiran A — Semua 77 versi source yang belum tercatat di PTSAS

- `20261207000000_library_legacy_catalog_import.sql`
- `20261208000000_hris_legacy_employees_import.sql`
- `20261210000000_cooperative_supplier_import_status.sql`
- `20261211000000_library_circulation_legacy_import.sql`
- `20261213000000_marketplace_mutation_payload_guard.sql`
- `20261214000000_donation_mutation_payload_guard.sql`
- `20261216000000_tahfidz_session_result_integrity.sql`
- `20261217000000_tahfidz_target_tenant_business_date.sql`
- `20261218000000_cbt_server_authoritative_deadline.sql`
- `20261220000000_inventory_adjustment_payload_guard.sql`
- `20261222000000_ga_inventory_event_payload_guard.sql`
- `20261223000000_cbt_request_payload_guard.sql`
- `20261224000000_lms_request_payload_guard.sql`
- `20261225000000_lms_submission_grade_integrity.sql`
- `20261226000000_lms_learning_record_integrity.sql`
- `20261227000000_lms_progress_integrity.sql`
- `20261228000000_boarding_attendance_active_students.sql`
- `20261229000000_boarding_attendance_retry_after_status_change.sql`
- `20261230000000_cooperative_financial_legacy_import.sql`
- `20270101000000_profiles_user_directory_indexes.sql`
- `20270104000000_guardian_boarding_access.sql`
- `20270109000000_boarding_room_history_baseline.sql`
- `20270111000000_ppdb_document_access_audit.sql`
- `20270113000000_admin_ppdb_document_upload.sql`
- `20270119000000_master_data_student_search_indexes.sql`
- `20270120000000_communication_import_canonical_audience.sql`
- `20270121000000_tenant_admin_bootstrap.sql`
- `20270122000000_lms_learning_record_tenant_fk.sql`
- `20270123000000_public_ppdb_idempotency.sql`
- `20270127000000_fix_cbt_answer_object_limit.sql`
- `20270131000000_finance_legacy_unit_assignment.sql`
- `20270205000000_guardian_self_registration.sql`
- `20270207000000_public_schema_migration_ownership.sql`
- `20270208000000_guardian_pre_onboarding_candidate_finance.sql`
- `20270209000000_harden_ppdb_trigger_search_path.sql`
- `20270210000000_internalize_tenant_rls_helpers.sql`
- `20270211000000_optimize_profile_rls_initplans.sql`
- `20270212000000_optimize_core_tenant_query_indexes.sql`
- `20270215000000_harden_reference_relationship_contract.sql`
- `20270217000000_index_tenant_choice_foreign_keys.sql`
- `20270220000000_student_nis_source_idempotency.sql`
- `20270221000000_enforce_auto_business_identifiers.sql`
- `20270224000000_ga_business_identifier_update_guard.sql`
- `20270225000000_restore_idempotency_for_generated_identifiers.sql`
- `20270226000000_ppdb_onboarding_uses_tenant_nis_grade_code.sql`
- `20270227000000_remove_redundant_document_number_index.sql`
- `20270303000000_master_data_student_import_relationships.sql`
- `20270304000000_student_room_assignment_reference_locks.sql`
- `20270307000000_tenant_settings_conflict_http_409.sql`
- `20270320000000_tahfidz_quran_surah_catalog.sql`
- `20270321000000_cbt_tenant_settings_write_api.sql`
- `20270322000000_cbt_admin_dashboard_summary.sql`
- `20270323000000_cbt_admin_question_keyset_pages.sql`
- `20270324000000_cbt_admin_student_roster_pages.sql`
- `20270325000000_cbt_admin_assignment_pages.sql`
- `20270326000000_cbt_admin_exam_pages.sql`
- `20270327000000_tahfidz_persisted_leaderboard.sql`
- `20270328000000_tahfidz_bulk_daily_target_write_api.sql`
- `20270329000000_tahfidz_target_decimal_precision.sql`
- `20270330000000_add_core_composite_fk_indexes.sql`
- `20270331000000_tahfidz_active_days_leaderboard.sql`
- `20270401000000_tahfidz_monthly_leaderboard.sql`
- `20270402000000_tahfidz_bulk_target_precision_guard.sql`
- `20270403000000_tahfidz_unique_memorization_leaderboard.sql`
- `20270404000000_tahfidz_unique_ayah_projection_indexes.sql`
- `20270404010000_crm_broadcast_idempotency.sql`
- `20270405000000_role_permission_fallback.sql`
- `20270406000000_alumni_community_events.sql`
- `20270407000000_hris_shift_scheduling.sql`
- `20270408000000_alumni_tracer_study.sql`
- `20270409000000_rbac_role_module_ceiling.sql`
- `20270410000000_pegawai_operational_rbac.sql`
- `20270411000000_align_operational_admin_module_guards.sql`
- `20270412000000_align_superadmin_operational_module_guards.sql`
- `20270413000000_hris_employee_account_scope.sql`
- `20270414000000_donation_guard_service_role_revoke.sql`
- `20270415000000_ppdb_interview_schedule.sql`
