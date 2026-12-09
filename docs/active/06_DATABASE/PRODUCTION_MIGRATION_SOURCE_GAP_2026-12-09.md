# Gap Ledger Migration Source–Production — 9 Desember 2026

## Tujuan dan batas

Dokumen ini membandingkan **versi dan nama** migration source di checkout ERP4 dengan ledger Supabase Production PTSAS dan staging VQE. Pemeriksaan bersifat baca-saja. Dokumen ini adalah inventaris untuk tinjauan tim backend, **bukan** daftar perintah untuk menjalankan semua migration.

Tidak ada SQL yang dijalankan. Tidak ada DDL lengkap, fungsi, trigger, policy, grant, data, atau efek perubahan migration yang dibandingkan dalam pemeriksaan ini. Jangan melakukan `db push` massal hanya untuk menyamakan jumlah ledger.

## Ringkasan ledger

- Source: **174** file migration.
- PTSAS Production: **100** versi tercatat; 97 nama ledger cocok dengan source dan 3 versi tercatat tanpa nama. Tidak ditemukan versi ledger Production di luar source.
- VQE staging: **172** versi tercatat. Dua file source terbaru, `20270411000000_align_operational_admin_module_guards.sql` dan `20270412000000_align_superadmin_operational_module_guards.sql`, belum tercatat di staging pada pembacaan ini.
- Sebanyak **74** versi source belum tercatat di Production. Dari 74 versi itu, 72 juga sudah tercatat di VQE; dua versi terbaru tadi belum tercatat di VQE.
- Tiga versi Production dengan nama kosong tetap memiliki versi yang cocok dengan source: `20261205000000` → `data_api_default_privilege_hardening`, `20261206000000` → `ppdb_legacy_candidate_import`, dan `20270118000000` → `crm_contact_management`. Ini selisih metadata nama, bukan tiga migration yang boleh dijalankan ulang.

## Versi source yang belum tercatat di PTSAS

Setiap baris di bawah memiliki versi yang tidak ada dalam ledger Production saat pembacaan. Kolom VQE menyatakan apakah versi tercatat di staging, bukan apakah migration aman dipromosikan.

| Versi | Nama source | Ledger VQE |
| --- | --- | --- |
| `20261207000000` | `library_legacy_catalog_import` | Tercatat |
| `20261208000000` | `hris_legacy_employees_import` | Tercatat |
| `20261210000000` | `cooperative_supplier_import_status` | Tercatat |
| `20261211000000` | `library_circulation_legacy_import` | Tercatat |
| `20261213000000` | `marketplace_mutation_payload_guard` | Tercatat |
| `20261214000000` | `donation_mutation_payload_guard` | Tercatat |
| `20261216000000` | `tahfidz_session_result_integrity` | Tercatat |
| `20261217000000` | `tahfidz_target_tenant_business_date` | Tercatat |
| `20261218000000` | `cbt_server_authoritative_deadline` | Tercatat |
| `20261220000000` | `inventory_adjustment_payload_guard` | Tercatat |
| `20261222000000` | `ga_inventory_event_payload_guard` | Tercatat |
| `20261223000000` | `cbt_request_payload_guard` | Tercatat |
| `20261224000000` | `lms_request_payload_guard` | Tercatat |
| `20261225000000` | `lms_submission_grade_integrity` | Tercatat |
| `20261226000000` | `lms_learning_record_integrity` | Tercatat |
| `20261227000000` | `lms_progress_integrity` | Tercatat |
| `20261228000000` | `boarding_attendance_active_students` | Tercatat |
| `20261229000000` | `boarding_attendance_retry_after_status_change` | Tercatat |
| `20261230000000` | `cooperative_financial_legacy_import` | Tercatat |
| `20270101000000` | `profiles_user_directory_indexes` | Tercatat |
| `20270104000000` | `guardian_boarding_access` | Tercatat |
| `20270109000000` | `boarding_room_history_baseline` | Tercatat |
| `20270111000000` | `ppdb_document_access_audit` | Tercatat |
| `20270113000000` | `admin_ppdb_document_upload` | Tercatat |
| `20270119000000` | `master_data_student_search_indexes` | Tercatat |
| `20270120000000` | `communication_import_canonical_audience` | Tercatat |
| `20270121000000` | `tenant_admin_bootstrap` | Tercatat |
| `20270122000000` | `lms_learning_record_tenant_fk` | Tercatat |
| `20270123000000` | `public_ppdb_idempotency` | Tercatat |
| `20270127000000` | `fix_cbt_answer_object_limit` | Tercatat |
| `20270131000000` | `finance_legacy_unit_assignment` | Tercatat |
| `20270205000000` | `guardian_self_registration` | Tercatat |
| `20270207000000` | `public_schema_migration_ownership` | Tercatat |
| `20270208000000` | `guardian_pre_onboarding_candidate_finance` | Tercatat |
| `20270209000000` | `harden_ppdb_trigger_search_path` | Tercatat |
| `20270210000000` | `internalize_tenant_rls_helpers` | Tercatat |
| `20270211000000` | `optimize_profile_rls_initplans` | Tercatat |
| `20270212000000` | `optimize_core_tenant_query_indexes` | Tercatat |
| `20270215000000` | `harden_reference_relationship_contract` | Tercatat |
| `20270217000000` | `index_tenant_choice_foreign_keys` | Tercatat |
| `20270220000000` | `student_nis_source_idempotency` | Tercatat |
| `20270221000000` | `enforce_auto_business_identifiers` | Tercatat |
| `20270224000000` | `ga_business_identifier_update_guard` | Tercatat |
| `20270225000000` | `restore_idempotency_for_generated_identifiers` | Tercatat |
| `20270226000000` | `ppdb_onboarding_uses_tenant_nis_grade_code` | Tercatat |
| `20270227000000` | `remove_redundant_document_number_index` | Tercatat |
| `20270303000000` | `master_data_student_import_relationships` | Tercatat |
| `20270304000000` | `student_room_assignment_reference_locks` | Tercatat |
| `20270307000000` | `tenant_settings_conflict_http_409` | Tercatat |
| `20270320000000` | `tahfidz_quran_surah_catalog` | Tercatat |
| `20270321000000` | `cbt_tenant_settings_write_api` | Tercatat |
| `20270322000000` | `cbt_admin_dashboard_summary` | Tercatat |
| `20270323000000` | `cbt_admin_question_keyset_pages` | Tercatat |
| `20270324000000` | `cbt_admin_student_roster_pages` | Tercatat |
| `20270325000000` | `cbt_admin_assignment_pages` | Tercatat |
| `20270326000000` | `cbt_admin_exam_pages` | Tercatat |
| `20270327000000` | `tahfidz_persisted_leaderboard` | Tercatat |
| `20270328000000` | `tahfidz_bulk_daily_target_write_api` | Tercatat |
| `20270329000000` | `tahfidz_target_decimal_precision` | Tercatat |
| `20270330000000` | `add_core_composite_fk_indexes` | Tercatat |
| `20270331000000` | `tahfidz_active_days_leaderboard` | Tercatat |
| `20270401000000` | `tahfidz_monthly_leaderboard` | Tercatat |
| `20270402000000` | `tahfidz_bulk_target_precision_guard` | Tercatat |
| `20270403000000` | `tahfidz_unique_memorization_leaderboard` | Tercatat |
| `20270404000000` | `tahfidz_unique_ayah_projection_indexes` | Tercatat |
| `20270404010000` | `crm_broadcast_idempotency` | Tercatat |
| `20270405000000` | `role_permission_fallback` | Tercatat |
| `20270406000000` | `alumni_community_events` | Tercatat |
| `20270407000000` | `hris_shift_scheduling` | Tercatat |
| `20270408000000` | `alumni_tracer_study` | Tercatat |
| `20270409000000` | `rbac_role_module_ceiling` | Tercatat |
| `20270410000000` | `pegawai_operational_rbac` | Tercatat |
| `20270411000000` | `align_operational_admin_module_guards` | Belum tercatat |
| `20270412000000` | `align_superadmin_operational_module_guards` | Belum tercatat |

## Prosedur rekonsiliasi yang disarankan

1. Cocokkan tiap versi dengan file source yang sama dan tinjau apakah DDL/efeknya sudah diterapkan manual atau lewat jalur lain.
2. Bandingkan keadaan objek Production dengan *precondition* dan *postcondition* migration; periksa fungsi, trigger, constraint, RLS/policy, grant, indeks, storage policy, dan dependency.
3. Kelompokkan migration yang objek/efeknya sudah ada, yang benar-benar belum ada, dan yang hanya berbeda pada nama ledger. Catat bukti dan rencana per versi; jangan mengubah ledger hanya agar cocok.
4. Tinjau dependency serta urutan pada rehearsal database yang merepresentasikan kondisi aktual Production. Jalankan backup dan restore rehearsal yang dapat dibuktikan sebelum perubahan Production.
5. Setelah reviewer backend menyetujui rencana per versi, gunakan file migration bernomor dan jalur Supabase CLI yang menjaga versi ledger; verifikasi ulang objek dan alur aplikasi sesudahnya.

**Gerbang rilis:** hasil ini belum mengizinkan migration apa pun diterapkan ke Production. Pembacaan katalog 9 Desember yang lebih baru menemukan 8 dari 28 tanda tangan fungsi target migration `20270412000000` tidak tersedia di PTSAS: tujuh nama fungsi tidak ditemukan dan satu nama hanya memiliki tanda tangan yang berbeda. `private.has_module_access(text)` yang ditambahkan pada migration `20270410000000` juga belum ada. Migration tersebut tidak boleh diterapkan langsung ke Production.

## Rekonsiliasi baca-saja fungsi target Production — 9 Desember 2026

Kueri PostgreSQL baca-saja pada PTSAS mencocokkan 28 tanda tangan fungsi source di migration `20270412000000_align_superadmin_operational_module_guards.sql` dengan `to_regprocedure`; pemeriksaan ini memastikan ketersediaan tanda tangan target tetapi tidak membandingkan definisi fungsi.

- **7 nama fungsi tidak ditemukan:** `adjust_marketplace_stock_pre_payload_guard`, `assert_marketplace_writer`, `create_marketplace_order_pre_payload_guard`, `manage_marketplace_product_pre_payload_guard`, `save_cbt_tenant_settings`, `transition_marketplace_order_pre_payload_guard`, dan `upsert_alumni_tracer_response`.
- `grade_lms_submission` ditemukan dengan tanda tangan aktual `public.grade_lms_submission(uuid,uuid,uuid,numeric,text)`, sedangkan migration mengharapkan `public.grade_lms_submission(uuid,uuid,uuid,uuid,numeric,text)`. Tanda tangan target ini juga belum tersedia; total **8/28 tanda tangan target** tidak tersedia.
### Penelusuran source untuk objek yang tidak cocok

Pembacaan source migration pada branch PR menunjukkan sumber yang relevan:

- `20261213000000_marketplace_mutation_payload_guard` membuat `assert_marketplace_writer` dan mengganti empat worker dengan nama `*_pre_payload_guard` yang dipakai migration guard.
- `20261225000000_lms_submission_grade_integrity` menghapus tanda tangan lama `grade_lms_submission(uuid,uuid,uuid,numeric,text)` dan membuat target `grade_lms_submission(uuid,uuid,uuid,uuid,numeric,text)`.
- `20270321000000_cbt_tenant_settings_write_api` membuat `save_cbt_tenant_settings`.
- `20270408000000_alumni_tracer_study` membuat `upsert_alumni_tracer_response`.

Keempat versi source tersebut belum tercatat pada ledger PTSAS. Jejak ini menjelaskan prasyarat source untuk delapan tanda tangan yang tidak cocok, tetapi ledger kosong **bukan** bukti bahwa seluruh DDL migration belum pernah diterapkan secara manual. Sebelum memilih urutan atau menjalankan migration, tim backend tetap harus membandingkan definisi/efek aktual Production dengan source dan dependency. Secara khusus, target migration `20270412000000` memerlukan tanda tangan enam-argumen `grade_lms_submission`; kondisi katalog saat ini hanya memiliki lima argumen.
- `private.has_module_access(text)` juga tidak ditemukan pada Production.
- Constraint `profiles_role_check` dan `user_profiles_role_check` belum mengizinkan role Pegawai.
- PTSAS ledger tetap 100 entri sampai `20270316000000`, dengan tiga nama kosong; VQE ledger tetap 172 entri sampai `20270410000000`.

Keberadaan nama fungsi tidak membuktikan kesamaan signature atau definisi terhadap source. Pada pemeriksaan ini satu perbedaan signature terkonfirmasi secara eksplisit; perbandingan definisi penuh tetap belum dilakukan. Tidak ada baris aplikasi dibaca dan tidak ada perubahan database, ledger, flag, Auth, Storage, atau deployment.

## Verifikasi catalog RBAC Pegawai PTSAS — baca-saja

Perbandingan definisi constraint dan fungsi yang dirujuk oleh `20270410000000_pegawai_operational_rbac.sql` menunjukkan:

- PTSAS `user_profiles_role_check` dan `profiles_role_check` belum mengizinkan nilai role `Pegawai`/`pegawai`; VQE sudah mengizinkannya pada kedua tabel.
- Dari enam fungsi target source yang diperiksa, PTSAS memiliki lima. `private.has_module_access` tidak ditemukan. Definisi kelima fungsi yang ada belum memuat dukungan eksplisit untuk role Pegawai; VQE memiliki keenam fungsi dengan dukungan Pegawai.
- Migration `20270410000000_pegawai_operational_rbac` tercatat pada ledger VQE tetapi tidak tercatat di ledger PTSAS. Fungsi Produksi yang ada juga berbeda dari definisi source, jadi sekadar menambah nama migration ke ledger tidak akan memperbaiki kondisi ini.
- Dampak: alur pembuatan profil Pegawai dan otorisasi HRIS/Koperasi/Laundry/Donasi belum siap di Production. Jangan aktifkan atau janjikan role Pegawai di Production sebelum jalur migration dan kompatibilitas schema ditinjau.

Pemeriksaan hanya membaca `pg_constraint`, `pg_proc`, dan ledger migration. Tidak membaca baris aplikasi dan tidak mengubah PTSAS atau VQE.
