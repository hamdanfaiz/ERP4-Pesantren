# Gap Ledger Migration Source–Production — 9 Desember 2026

## Tujuan dan batas

Dokumen ini membandingkan **versi dan nama** migration source di checkout ERP4 dengan ledger Supabase Production PTSAS dan staging VQE. Pemeriksaan bersifat baca-saja. Dokumen ini adalah inventaris untuk tinjauan tim backend, **bukan** daftar perintah untuk menjalankan semua migration.

Semua pemeriksaan bersifat baca-saja. Selain ledger, kueri terbatas pada katalog PostgreSQL (`pg_proc`, `pg_namespace`, `pg_constraint`, `pg_class`, `pg_policies`, dan `information_schema.role_table_grants`) serta hasil Supabase lint. Tidak ada baris data aplikasi yang dibaca dan tidak ada DDL, data, ledger, flag, Auth, Storage, atau deployment yang diubah. Beberapa definisi fungsi katalog dibaca hanya untuk mencocokkan kontrol yang relevan; bukan audit DDL menyeluruh. Jangan melakukan `db push` massal hanya untuk menyamakan jumlah ledger.

## Ringkasan ledger

- Source: **174** file migration.
- PTSAS Production: **100** versi tercatat; 97 nama ledger cocok dengan source dan 3 versi tercatat tanpa nama. Tidak ditemukan versi ledger Production di luar source.
- VQE staging: **174** versi tercatat dan cocok tepat dengan seluruh 174 versi serta nama source, sampai `20270412000000`. Tidak ada versi hilang, ekstra, atau nama kosong.
- Sebanyak **74** versi source belum tercatat di Production. Seluruh 74 versi tersebut tercatat di VQE.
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
| `20270411000000` | `align_operational_admin_module_guards` | Tercatat |
| `20270412000000` | `align_superadmin_operational_module_guards` | Tercatat |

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
- PTSAS ledger tetap 100 entri sampai `20270316000000`, dengan tiga nama kosong; VQE ledger kini 174 entri dan cocok dengan source sampai `20270412000000`.

Keberadaan nama fungsi tidak membuktikan kesamaan signature atau definisi terhadap source. Pada pemeriksaan ini satu perbedaan signature terkonfirmasi secara eksplisit; perbandingan definisi penuh tetap belum dilakukan. Tidak ada baris aplikasi dibaca dan tidak ada perubahan database, ledger, flag, Auth, Storage, atau deployment.

## Verifikasi catalog RBAC Pegawai PTSAS — baca-saja

Perbandingan definisi constraint dan fungsi yang dirujuk oleh `20270410000000_pegawai_operational_rbac.sql` menunjukkan:

- PTSAS `user_profiles_role_check` dan `profiles_role_check` belum mengizinkan nilai role `Pegawai`/`pegawai`; VQE sudah mengizinkannya pada kedua tabel.
- Dari enam fungsi target source yang diperiksa, PTSAS memiliki lima. `private.has_module_access` tidak ditemukan. Definisi kelima fungsi yang ada belum memuat dukungan eksplisit untuk role Pegawai; VQE memiliki keenam fungsi dengan dukungan Pegawai.
- Migration `20270410000000_pegawai_operational_rbac` tercatat pada ledger VQE tetapi tidak tercatat di ledger PTSAS. Fungsi Produksi yang ada juga berbeda dari definisi source, jadi sekadar menambah nama migration ke ledger tidak akan memperbaiki kondisi ini.
- Dampak: alur pembuatan profil Pegawai dan otorisasi HRIS/Koperasi/Laundry/Donasi belum siap di Production. Jangan aktifkan atau janjikan role Pegawai di Production sebelum jalur migration dan kompatibilitas schema ditinjau.

Pemeriksaan hanya membaca `pg_constraint`, `pg_proc`, dan ledger migration. Tidak membaca baris aplikasi dan tidak mengubah PTSAS atau VQE.
## Pemeriksaan tambahan katalog dan lint Supabase Production — baca-saja

Pembacaan terbaru memberi bukti keadaan tertentu di Production yang berkaitan dengan versi source yang belum tercatat; temuan ini tetap bukan perbandingan DDL menyeluruh.

### Akses tabel dan policy

- Schema public memiliki **162 tabel**; seluruhnya mengaktifkan RLS dan FORCE ROW LEVEL SECURITY.
- Satu-satunya grant tabel kepada anon atau authenticated adalah lima hak SELECT untuk role authenticated pada candidate_documents, candidates, profiles, tenants, dan user_profiles. Tidak ditemukan grant kepada anon, grant INSERT/UPDATE/DELETE, atau grant tabel lainnya.
- Kelima tabel tersebut masing-masing memiliki satu policy SELECT untuk authenticated, yang membatasi akses ke dokumen/kandidat PPDB tenant-admin, profil sendiri atau admin yang berwenang, tenant saat ini, dan profil pengguna sendiri. Policy saat ini memakai helper fungsi pada schema public.
- Sebanyak 157 tabel lainnya memiliki RLS tanpa policy. Dengan tidak adanya grant tabel langsung kepada role Data API, tabel-tabel itu tetap tertutup bagi akses tabel langsung; API server/role istimewa harus tetap menjadi jalur akses yang diaudit terpisah.

### Temuan yang cocok dengan versi source yang belum tercatat

- **Helper RLS masih berada di public:** current_app_role(), current_tenant_id(), has_module_access(text), dan is_tenant_admin() semuanya SECURITY DEFINER, dapat dieksekusi oleh authenticated, tidak oleh anon. Query definisinya membatasi pencarian profil ke auth.uid() serta tenant aktif, tetapi fungsi tetap menjadi RPC publik selama schema public terekspos ke Data API. Migration source 20270210000000_internalize_tenant_rls_helpers.sql memindahkan helper ke schema private; migration tersebut belum tercatat di PTSAS.
- Definisi Production public.has_module_access(text) masih berisi daftar modul lama (termasuk modul arsip ecosystem) dan tidak mengenali role Pegawai. Ini konsisten dengan temuan sebelumnya bahwa constraints profiles_role_check dan user_profiles_role_check belum menerima Pegawai. Migration source 20270410000000 dan guard 20270411000000/20270412000000 belum tercatat di Production.
- **Search path trigger PPDB belum dipatok:** erp4_ppdb_update_updated_at_column() memiliki search_path yang tidak ditetapkan. Migration 20270209000000_harden_ppdb_trigger_search_path.sql menetapkan pg_catalog.
- **Indeks nomor dokumen ganda:** Supabase lint menemukan indeks identik document_records_tenant_document_number_uq dan document_records_tenant_number_normalized_uq. Migration 20270227000000_remove_redundant_document_number_index.sql menghapus indeks lama untuk mengurangi beban tulis.
- **Inisialisasi helper RLS per baris:** lint Production menandai policy profiles_select_self_or_tenant_admin dan user_profiles_select_own. Migration 20270211000000_optimize_profile_rls_initplans.sql membungkus pemanggilan stabil dengan subquery agar dievaluasi sekali per statement.
- **Pengamanan kata sandi bocor belum aktif** di Production maupun VQE staging; ini pengaturan Auth terpisah dari migration SQL dan perlu diverifikasi sebelum rilis.
- Hasil lint juga menghitung **269 foreign key tanpa indeks penutup** dan **89 indeks yang belum dipakai** pada Production. Angka ini perlu ditinjau menurut pola beban nyata; indeks jangan ditambah atau dihapus massal hanya berdasarkan lint, khususnya indeks yang tampak tidak dipakai pada staging dengan data uji.

### Tindakan sebelum cutover

1. Cocokkan fungsi, grant, policy, trigger, indeks, dan urutan dependency yang disebut di atas dengan source satu per satu, termasuk efek jika telah dipasang manual.
2. Tinjau apakah schema private memang tidak terekspos pada Supabase Data API dan jalankan uji role authenticated/anon untuk memastikan RPC helper tidak tersedia lewat endpoint publik.
3. Rehearsal migration dari snapshot yang mewakili Production, lalu buktikan backup dan restore Production sesuai prosedur tim backend.
4. Atur perlindungan sandi bocor Auth dan ulangi Supabase lint setelah perubahan yang disetujui.
5. Baru setelah seluruh perbedaan direkonsiliasi dan direview, tentukan versi migration yang diterapkan. Jangan menerapkan 74 versi sekaligus berdasarkan ledger.

Tidak ada DDL atau perubahan Auth yang dilakukan pada pemeriksaan ini.


### Rekonsiliasi ulang berdasarkan metadata Production baca-saja — 13 Desember 2026

Bagian bertanggal 9 Desember di atas adalah snapshot historis. Pembacaan ulang pada exact source PR #320 dan katalog PTSAS/VQE memberi status berikut:

- Source berisi 176 migration; ledger PTSAS berisi 100 entri sampai `20270316000000`; VQE berisi 176 sampai `20270414000000`. Jadi ada 76 source version yang belum tercatat di PTSAS, nol versi remote-only, dan 76 tercatat di VQE. Tiga versi PTSAS tanpa nama yang dicocokkan dengan source berdasarkan version adalah `20261205000000_data_api_default_privilege_hardening`, `20261206000000_ppdb_legacy_candidate_import`, serta `20270118000000_crm_contact_management`. Kecocokan ledger bukan bukti kesetaraan DDL atau efek data.
- Katalog objek `public`: 162 di PTSAS dan 189 di VQE. Semua nama objek PTSAS ditemukan di VQE; 27 objek dan 75 foreign key hanya ditemukan di VQE. Tidak ada objek atau FK PTSAS-only pada hasil konektor. Sepuluh objek bersama berbeda pada kolom/constraint: role Pegawai di `profiles`/`user_profiles`; fingerprint PPDB publik; nomor Surah; fingerprint katalog dan sirkulasi perpustakaan; kolom provenance HRIS; `cost_snapshot_known` dan nullability harga pokok Koperasi; sequence ledger Koperasi; serta nilai baseline riwayat kamar. Production memiliki 5 policy dan VQE 6; lima policy bersama berbeda ekspresi dan satu policy progres ayat hanya ada di VQE. Metadata ini bukan dump DDL lengkap.
- Tambahan dua source gap setelah snapshot 74 versi lama adalah `20270413000000_hris_employee_account_scope` dan `20270414000000_donation_guard_service_role_revoke`; keduanya tercatat di VQE, tidak tercatat di PTSAS.
- Audit source menemukan **enam jalur mutasi data saat migrasi** dalam 76 versi hilang: empat backfill ledger idempotensi Marketplace; backfill ledger idempotensi Donasi; pengisian email Wali kosong dari kandidat terkait; katalog 114 Surah dan pengisian nomor Surah; proyeksi ayat unik leaderboard dari rentang setoran Ziyadah; serta snapshot baseline penempatan kamar/gedung saat cutover. Snapshot kamar tidak merekonstruksi perpindahan lama. Kandidat/jumlah baris tiap backfill di PTSAS belum dihitung.
- Dua migration juga memberi nilai kolom baru kepada baris yang sudah ada: default `source_system='manual'` dan `legacy_details={}` pada pegawai HRIS; serta `cost_snapshot_known=true` dan kolom identity `entry_sequence` pada Koperasi. Semantik biaya historis, jumlah baris, urutan identity, lock, dan durasi belum diuji pada salinan Production yang dapat dipulihkan.

Tujuh versi seed/backfill `20270215500000` dan `20270310000000`–`20270315000000` sudah ada di ledger PTSAS; jangan hitung sebagai bagian dari 76 gap. Ledger tidak membuktikan keadaan row-level-nya.

Kesimpulan: PR dan VQE telah melewati replay migration serta database CI pada database uji sintetis, tetapi DDL Production menyimpang dari VQE/source dan efek backfill Production belum dihitung. Backup Production yang berhasil dipulihkan juga belum dibuktikan. Jangan menjalankan `db push` massal atau merekonsiliasi ledger tanpa rencana per migration, rehearsal yang dapat dipulihkan, dan pemeriksaan risiko per tenant. Pembacaan ini tidak mengubah DDL, data, ledger, Auth, Storage, flags, atau deployment PTSAS/VQE.