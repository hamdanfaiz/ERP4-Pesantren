# Rekonsiliasi Katalog Baca-Saja Production dan VQE

Tanggal pemeriksaan: 10 Desember 2026 (WIB)
Proyek Production: `ptsasgdvgrbdtgyqieie`
Proyek staging VQE: `vqemuyzveuirlkvdggjd`

## Kesimpulan

Katalog Production belum setara dengan katalog staging VQE. Pemeriksaan baca-saja menemukan 162 tabel publik di Production dan 188 di VQE. Ada 26 tabel yang hanya ada di VQE, tidak ada tabel yang hanya ada di Production, dan 32 tabel bersama memiliki perbedaan pada satu atau lebih signature kolom, constraint, indeks, policy RLS, atau trigger.

Semua tabel yang terhitung di kedua proyek mengaktifkan RLS dan `FORCE ROW LEVEL SECURITY`. Ini bukan bukti bahwa policy, fungsi, endpoint, atau akses role sudah aman.

Temuan finansial yang perlu diprioritaskan: Production belum memiliki dua trigger penetapan unit yang terdapat di VQE. Source migrasinya adalah `20270131000000_finance_legacy_unit_assignment.sql`; versi tersebut juga belum ada di ledger migrasi Production. Jangan menyamakan ledger atau menerapkan migrasi tanpa memeriksa isi Production dan menjalankan rencana pemulihan yang disetujui.

## Cakupan dan metode

- Menjalankan `SELECT` terhadap katalog PostgreSQL melalui MCP baca-saja.
- Mencocokkan jumlah tabel terhadap hasil MCP `list_tables`; keduanya sama untuk kedua proyek.
- Membandingkan objek tabel `public`, signature kolom, constraint, indeks, policy, trigger, serta status RLS.
- Membaca ledger migrasi Production dan VQE.
- Membaca source migrasi `20270131000000_finance_legacy_unit_assignment.sql` di repository.
- Tidak membaca baris data aplikasi, tidak menjalankan DDL, dan tidak mengubah Production maupun VQE.

Perbandingan ini menilai keadaan katalog Production terhadap VQE. Ini bukan ekspor DDL lengkap dan bukan bukti bahwa seluruh definisi VQE identik dengan source SQL.

## Ringkasan hasil

| Pemeriksaan | Production | VQE staging |
|---|---:|---:|
| Tabel publik | 162 | 188 |
| Tabel hanya di lingkungan tersebut | 0 | 26 |
| Tabel bersama yang signature-nya berbeda | 32 dari 162 | 32 dari 162 |
| Tabel dengan RLS aktif | 162/162 | 188/188 |
| Tabel dengan `FORCE ROW LEVEL SECURITY` | 162/162 | 188/188 |
| Entri ledger migrasi | 100 | 174 |
| Entri ledger tanpa nama | 3 | 0 |

Sebanyak 74 versi yang tercatat di VQE/source tidak ada di ledger Production. Ini menunjukkan perbedaan ledger; sendirian, angka ini tidak membuktikan DDL mana yang belum diterapkan di Production.

## Tabel yang hanya ditemukan di VQE

- `alumni_community_events`
- `alumni_tracer_mutation_requests`
- `alumni_tracer_responses`
- `cooperative_financial_import_batches`
- `cooperative_financial_import_records`
- `crm_broadcast_recipients`
- `crm_broadcast_requests`
- `donation_mutation_requests`
- `finance_legacy_unit_assignment_requests`
- `guardian_candidate_accounts`
- `hris_employee_import_batches`
- `hris_shift_assignments`
- `hris_shift_events`
- `hris_shift_templates`
- `library_book_import_batches`
- `library_circulation_import_batches`
- `lms_learning_record_requests`
- `lms_submission_grade_events`
- `lms_submission_requests`
- `marketplace_mutation_requests`
- `ppdb_document_access_events`
- `ppdb_document_upload_events`
- `ppdb_document_upload_requests`
- `quran_surahs`
- `tahfidz_student_ayah_progress`
- `tahfidz_target_bulk_write_requests`

## Perbedaan metadata pada tabel bersama

| Tabel | Perbedaan yang teramati |
|---|---|
| `academic_records` | indeks |
| `boarding_attendance_records` | indeks |
| `candidate_documents` | policy RLS |
| `candidates` | kolom, constraint, indeks, policy RLS, trigger |
| `cbt_attempts` | indeks |
| `cbt_exam_assignments` | indeks |
| `cbt_exams` | indeks |
| `cbt_questions` | indeks |
| `cooperative_sale_items` | kolom, constraint |
| `cooperative_wallet_ledger` | kolom, constraint, indeks |
| `document_records` | indeks |
| `finance_bills` | indeks |
| `finance_expenses` | indeks, trigger |
| `finance_ledger` | trigger |
| `guardian_students` | indeks |
| `guardian_user_accounts` | constraint, indeks |
| `guardians` | trigger |
| `hris_employees` | kolom, constraint, indeks |
| `library_books` | kolom, constraint, indeks |
| `library_circulations` | kolom, constraint |
| `lms_courses` | indeks |
| `lms_material_comments` | constraint, indeks |
| `lms_student_notes` | constraint, indeks |
| `master_data_records` | indeks |
| `profiles` | constraint, indeks, policy RLS |
| `student_room_assignment_history` | constraint, indeks |
| `students` | indeks |
| `tahfidz_records` | kolom, constraint, indeks, trigger |
| `tahfidz_sessions` | constraint, indeks |
| `tenant_reference_items` | constraint |
| `tenants` | policy RLS |
| `user_profiles` | constraint, policy RLS |

Perbedaan metadata tidak otomatis berarti salah satu proyek benar. Cocokkan dengan setiap migrasi source dan catat perubahan manual sebelum memilih kondisi target.

## Kolom tambahan di VQE dan source migrasi yang perlu dicocokkan

| Tabel | Perubahan yang tampak di VQE | Source migration yang relevan |
|---|---|---|
| `candidates` | `public_submission_fingerprint BYTEA` dan constraint panjang fingerprint 32 byte | `20270123000000_public_ppdb_idempotency.sql` |
| `cooperative_sale_items` | `cost_snapshot_known BOOLEAN NOT NULL` dan constraint konsistensi snapshot | `20261230000000_cooperative_financial_legacy_import.sql` |
| `cooperative_wallet_ledger` | `entry_sequence BIGINT NOT NULL`; VQE menerima `opening_balance` dan menambahkan constraint tanda nilai/jenis transaksi. Production masih memiliki constraint lama tanpa `opening_balance`. | `20261230000000_cooperative_financial_legacy_import.sql` |
| `hris_employees` | `source_system`, `source_record_id`, `source_fingerprint`, `legacy_details` beserta constraint provenance/ukuran | `20261208000000_hris_legacy_employees_import.sql` |
| `library_books` | `source_fingerprint` dan constraint provenance | `20261207000000_library_legacy_catalog_import.sql` |
| `library_circulations` | `source_fingerprint` dan constraint provenance | `20261211000000_library_circulation_legacy_import.sql` |
| `tahfidz_records` | `surah_number SMALLINT` dan foreign key ke `quran_surahs(surah_number)` | `20270320000000_tahfidz_quran_surah_catalog.sql` |

Daftar ini memetakan perbedaan katalog ke file source yang relevan; ini belum membuktikan migrasi aman untuk langsung dijalankan di Production. Migration `20261230000000_cooperative_financial_legacy_import.sql` khususnya mengubah aturan validasi ledger koperasi. Tim harus memastikan kompatibilitas transaksi historis sebelum menerapkan perubahan.

## Temuan khusus Finance dan `finance_ledger`

Di Production:

- `finance_ledger` memiliki trigger `finance_ledger_validate_cooperative_wallet_source`.
- `finance_expenses` memiliki trigger `finance_expenses_link_category` dan `finance_expenses_set_updated_at`.

Di VQE:

- `finance_ledger` memiliki tambahan `finance_ledger_unit_immutable`.
- `finance_expenses` memiliki tambahan `finance_expenses_unit_immutable`.
- `finance_expenses_link_category` juga mencakup `department` pada daftar kolom yang memicu pembaruan.
- Tabel `finance_legacy_unit_assignment_requests` tersedia di VQE, tetapi belum ada di Production.

Source `20270131000000_finance_legacy_unit_assignment.sql` membuat fungsi `prevent_finance_unit_reassignment()` dan kedua trigger imutabilitas. Fungsi menolak perubahan unit biaya setelah unit ditetapkan. Migrasi yang sama membuat tabel request pemetaan histori pengeluaran serta endpoint fungsi terkait. Production belum memiliki trigger dan tabel tersebut dalam katalog baca-saja yang diperiksa.

`finance_ledger` memiliki jumlah kolom, constraint, dan indeks yang sama di kedua proyek pada pemeriksaan ini. Namun, trigger berbeda. Karena tabel ini dikonsumsi transaksi operasional, perubahan harus menjaga jumlah, sumber, referensi, tenant, dan audit transaksi yang sudah ada. Jangan menghapus, membangun ulang, atau mengganti ledger sebagai bagian dari cutover.

## Tindakan lanjutan untuk tim backend

1. Ambil snapshot DDL dan ledger Production dengan akses baca-saja; identifikasi tiga versi ledger tanpa nama, termasuk `20270118000000`.
2. Rekonsiliasi setiap versi source yang hilang dengan katalog aktual dan catat migrasi yang pernah diterapkan manual atau memakai alias versi.
3. Tinjau seluruh isi migrasi berurutan, khususnya `20270131000000_finance_legacy_unit_assignment.sql` dan semua migrasi Finance/Enterprise berikutnya. Evaluasi foreign key, indeks, trigger, fungsi, grant, policy, backfill, lock, dan kebutuhan kapasitas.
4. Buktikan backup dapat direstore ke lingkungan pemulihan yang terisolasi. Simpan waktu pemulihan serta validasi jumlah tabel, relasi, kebijakan, dan pemeriksaan Finance sesudah restore.
5. Buat rencana perubahan per kelompok migrasi dengan kondisi sebelum/sesudah dan pemeriksaan pasca-migrasi. Hindari `db push` massal hanya untuk mengisi gap ledger.
6. Terapkan hanya setelah rencana perubahan, pemulihan, dan jendela kerja disetujui oleh pemilik Production. Setelah setiap kelompok, verifikasi katalog, RLS, endpoint baca/tulis, dan invariants Finance sebelum melanjutkan.

## Yang belum dibuktikan

- Definisi DDL Production belum dibandingkan lengkap dengan setiap file migrasi source.
- Backup Production belum diuji restore dalam laporan ini.
- Tabel dengan RLS aktif belum otomatis membuktikan policy benar; fungsi `SECURITY DEFINER`, grant, route server, dan isolasi tenant perlu ditinjau terpisah.
- Data operasional Production tidak diperiksa dan tidak diubah.

## Pembacaan ulang ledger dan advisor Supabase — 10 Desember 2026

Pembacaan ulang melalui konektor Supabase bersifat baca-saja. Pemeriksaan keamanan, performa, dan kesehatan berstatus **complete** pada kedua proyek. Tidak ada DDL, baris aplikasi, Auth, Storage, flag, atau deployment yang diubah.

### Ledger migrasi

| Proyek | Jumlah entri | Versi pertama–terakhir | Entri tanpa nama |
|---|---:|---|---:|
| PTSAS Production | 100 | `20260603000000`–`20270316000000` | 3: `20261205000000`, `20261206000000`, `20270118000000` |
| VQE staging | 174 | `20260603000000`–`20270412000000` | 0 |

Ini pembaruan metadata ledger saja. Ketidakhadiran versi di ledger bukan bukti tunggal bahwa DDL belum diterapkan; tetap cocokkan definisi katalog dan riwayat perubahan sebelum menyusun urutan migrasi.

### Temuan advisor yang masih muncul

**PTSAS Production**

- Keamanan: perlindungan kata sandi bocor dinonaktifkan; empat fungsi `SECURITY DEFINER` di `public` dapat dipanggil role `authenticated` (`current_app_role`, `current_tenant_id`, `has_module_access`, `is_tenant_admin`); satu fungsi PPDB memiliki `search_path` yang dapat berubah.
- Performa: dua policy RLS mengulang inisialisasi fungsi Auth (`profiles`, `user_profiles`); `document_records` memiliki indeks duplikat.
- Kesehatan: pemeriksaan selesai; tidak ada warning kesehatan pada hasil dengan ambang `warning`.

**VQE staging**

- Keamanan: perlindungan kata sandi bocor dinonaktifkan.
- Performa: satu policy RLS pada `tahfidz_student_ayah_progress` mengulang inisialisasi fungsi Auth.
- Kesehatan: pemeriksaan selesai; tidak ada warning kesehatan pada hasil dengan ambang `warning`.

Hasil advisor adalah temuan lint, bukan uji eksploitasi atau bukti bahwa suatu endpoint dapat melewati isolasi tenant. Temuan Production tetap harus ditinjau terhadap dependensi aplikasi sebelum perubahan konfigurasi atau migrasi. Belum ada perbaikan live yang diterapkan.


## Verifikasi ledger terhadap head PR #320 — 10 Desember 2026

Source yang dibandingkan adalah direktori `supabase/migrations` pada head PR #320 `7e6f958d8a91a0bcf552c27147f3d589e73e9240`.

- Source berisi 174 file migrasi. Ledger VQE berisi 174 entri; kecocokan versi **dan nama**: 174/174.
- Ledger PTSAS Production berisi 100 entri. Migrasi source yang tidak tercatat: **74**. Versi ledger Production tanpa nama: `20261205000000`, `20261206000000`, `20270118000000`.
- Versi Production yang tercatat tidak memiliki nama asing atau nama berbeda terhadap source: perlu pemeriksaan; entri kosong tetap perlu ditelusuri.
- Versi tertinggi Production yang tercatat: `20270316000000` — `communication_ops_runtime`.

Ketiadaan versi dari ledger tetap **bukan bukti bahwa DDL-nya tidak pernah diterapkan**. Daftar ini hanya menentukan ruang lingkup rekonsiliasi; tim perlu membandingkan definisi objek dan jejak perubahan manual sebelum memutuskan tindakan.

### Versi source yang tidak tercatat di ledger Production

| Versi | Nama file migrasi |
|---|---|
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
| `20270411000000` | `align_operational_admin_module_guards` |
| `20270412000000` | `align_superadmin_operational_module_guards` |









## Revalidasi source pada head terbaru

Pembacaan katalog Production/VQE dan inventaris migrasi dalam laporan ini menggunakan source PR #320 pada commit `7e6f958d8a91a0bcf552c27147f3d589e73e9240`. Perbandingan GitHub ke head PR `0c8c26124f7cd0777509744a454318692d8ac890` menunjukkan empat commit tambahan yang hanya menambahkan catatan kemajuan; tidak ada file migrasi atau source aplikasi yang berubah. Karena itu inventaris source SQL dalam laporan ini tetap cocok dengan head kode terbaru yang diperiksa.



## Penjelasan advisor dan privilege akses langsung — 10 Desember 2026

Pemeriksaan ulang melalui katalog Production dan VQE memisahkan peringatan linter dari hak akses aktual.

### Batas akses tabel Production

- Advisor melaporkan **157 tabel ber-RLS tanpa policy** pada 162 tabel publik. Pemeriksaan `information_schema.role_table_grants` menemukan tepat lima tabel dengan `SELECT` untuk `authenticated`: `candidate_documents`, `candidates`, `profiles`, `tenants`, dan `user_profiles`.
- Katalog `pg_policies` menemukan lima policy, semuanya `SELECT` untuk `authenticated` pada kelima tabel tersebut.
- Tidak ditemukan table grant untuk `anon` atau `PUBLIC`. Karena itu lint `rls_enabled_no_policy` pada tabel lain adalah status tertutup untuk akses langsung melalui role API tersebut, bukan bukti bahwa tabel dapat dibaca publik.
- Pemeriksaan ini tidak membuktikan route server yang memakai credential istimewa aman; isolasi tenant dan hak per modul pada route tetap harus diuji terpisah.

### Fungsi SECURITY DEFINER dan lint yang terkait

Katalog Production menunjukkan empat fungsi `SECURITY DEFINER` di schema `public`: `current_app_role()`, `current_tenant_id()`, `has_module_access(text)`, dan `is_tenant_admin()`. Keempatnya dimiliki `postgres`, memiliki `search_path=pg_catalog, public`, dapat dieksekusi `authenticated`, dan tidak dapat dieksekusi `anon`. Advisor memperingatkan bahwa pengguna yang sudah masuk dapat memanggil fungsi tersebut sebagai RPC; hasil katalog ini belum menilai logika body fungsi satu per satu.

Source sudah menyediakan perbaikan berurutan:

| Temuan Production | Migrasi source | Efek yang dimaksud |
|---|---|---|
| Fungsi PPDB dengan search path berubah | `20270209000000_harden_ppdb_trigger_search_path` | Mengunci search path ke `pg_catalog` |
| Helper tenant/role berada di schema `public` | `20270210000000_internalize_tenant_rls_helpers` | Memindahkan helper ke schema `private`, mencabut akses `PUBLIC`/`anon`, dan memberi hak yang diperlukan untuk policy kepada `authenticated` |
| Dua policy baca profil memicu initplan advisor | `20270211000000_optimize_profile_rls_initplans` | Mengevaluasi helper melalui subquery scalar dan schema `private` |
| Indeks dokumen digital terduplikasi | `20270227000000_remove_redundant_document_number_index` | Menghapus indeks yang redundant menurut advisor |

Keempat migrasi tersebut belum tercatat di ledger Production. Urutannya tidak boleh dipilih hanya dari hasil advisor: cocokkan definisi katalog aktual, pastikan schema `private` tidak dimasukkan ke schema yang diekspos Data API, tinjau policy yang bergantung pada helper, lalu rehearsal pada baseline Production terisolasi. Untuk indeks, verifikasi bahwa unique constraint/index yang dipertahankan memang memiliki perilaku yang sama sebelum drop dijalankan.

### Peringatan Tahfidz dan statistik performa

VQE memiliki satu lint `auth_rls_initplan` pada policy `tahfidz_student_ayah_progress_owner_all`. Policy live hanya berlaku untuk role `postgres`, dan kondisi `USING` serta `WITH CHECK` sudah membungkus `current_setting(...)` dalam scalar subquery. Source migration `20270404000000_tahfidz_unique_ayah_projection_indexes` juga mendefinisikan bentuk tersebut. Ini tidak menunjukkan policy yang dapat dipakai langsung oleh role pengguna, tetapi advisor tetap melaporkannya; ukur dampak query dan cek apakah lint mengenali bentuk scalar subquery sebelum menambah migrasi baru.

Advisor level INFO mencatat foreign key tanpa covering index sebanyak 269 di Production dan 275 di VQE, serta indeks yang belum dipakai masing-masing 89 dan 86. Jangan menambah atau menghapus indeks secara massal dari lint saja; korelasikan dengan query plan dan beban kerja setelah ada data penggunaan yang representatif.

Perlindungan kata sandi bocor Auth masih dinonaktifkan di kedua proyek. Ini pengaturan Auth, bukan bagian dari empat migrasi di atas; tinjau dan jadwalkan perubahan lewat pemilik proyek. Semua temuan di bagian ini berasal dari query/advisor baca-saja. Tidak ada perubahan live.



## Perbandingan objek remediasi live — 10 Desember 2026

Pembacaan katalog langsung pada kedua database mengonfirmasi dampak objek source yang terkait dengan warning Production:

| Objek | PTSAS Production | VQE staging |
|---|---|---|
| Empat helper tenant/role | Berada di `public`; dapat dieksekusi `authenticated`; tidak dapat dieksekusi `anon` | Berada di `private`; dapat dieksekusi `authenticated`; tidak dapat dieksekusi `anon` |
| `erp4_ppdb_update_updated_at_column()` | Tidak memiliki konfigurasi `search_path` khusus | `search_path=pg_catalog` |
| Policy `profiles` dan `user_profiles` | Memanggil helper/Auth langsung di kondisi policy | Membungkus helper/Auth dalam scalar subquery |
| Indeks nomor dokumen | Dua indeks unique dengan definisi identik pada `(tenant_id, lower(btrim(document_number)))` | Hanya indeks `document_records_tenant_number_normalized_uq` |

Pemeriksaan ledger yang sama mengonfirmasi versi `20270209000000`, `20270210000000`, `20270211000000`, dan `20270227000000` **tercatat di VQE, tetapi tidak tercatat di ledger Production**. Keadaan objek VQE cocok dengan hasil yang dituju migrasi source; ini bukan izin untuk menyalin ledger atau menjalankan migrasi langsung pada Production.

Batas yang masih perlu diperiksa sebelum cutover:

1. Bandingkan DDL dan dependensi Production lengkap, termasuk definisi policy/fungsi serta indeks constraint, dan telusuri apakah perubahan pernah diterapkan manual atau memakai alias ledger.
2. Pastikan schema `private` tidak termasuk daftar schema yang diekspos Data API Production. Katalog database saja tidak mengonfirmasi pengaturan API tersebut.
3. Rehearsal empat migrasi dalam urutan dependensinya pada restore baseline Production yang terisolasi. Verifikasi policy yang bergantung pada helper, akses Data API, dan indeks unique yang dipertahankan.
4. Buktikan restore backup dan lakukan validasi pasca-migrasi sebelum menyusun jendela perubahan live.

Semua pemeriksaan pada bagian ini hanya membaca metadata katalog/ledger; tidak membaca baris aplikasi dan tidak mengubah Production maupun VQE.

## Perbandingan katalog MCP — validasi 10 Desember 2026

Pembacaan ulang metadata langsung melalui MCP membandingkan objek katalog yang dapat dibaca pada schema `public`; tidak membaca baris aplikasi dan tidak menulis ke salah satu proyek.

- PTSAS Production: **162 tabel**; VQE staging: **188 tabel**. Seluruh 162 tabel Production ada di VQE; ada 26 tabel VQE-only dan tidak ada tabel Production-only.
- Seluruh tabel bersama memiliki signature primary key yang sama.
- Ada **7 tabel bersama dengan perbedaan kolom**: `candidates` (VQE menambah `public_submission_fingerprint BYTEA`); `tahfidz_records` (`surah_number SMALLINT`); `library_books` dan `library_circulations` (masing-masing `source_fingerprint TEXT`); `hris_employees` (kolom `legacy_details JSONB`, `source_fingerprint`, `source_record_id`, `source_system` di VQE); `cooperative_sale_items` (Production mewajibkan `cost_price NUMERIC`, VQE mengizinkan null dan menambah `cost_snapshot_known BOOLEAN`); serta `cooperative_wallet_ledger` (`entry_sequence BIGINT` di VQE).
- Perbandingan signature foreign key menemukan **66 relasi tambahan di VQE pada 16 tabel bersama** dan tidak ada signature FK Production-only: `candidates`, `tenants`, `profiles`, `students`, `tahfidz_halaqahs`, `tahfidz_records`, `alumni_profiles`, `finance_expenses`, `lms_materials`, `lms_assignments`, `lms_submissions`, `lms_student_notes`, `lms_material_comments`, `hris_employees`, `organization_units`, dan `crm_contacts`.
- Ledger migration source berisi **174 versi**; VQE mencatat tepat **174/174 versi dan nama**. Production mencatat 100 versi: ada 74 versi source yang belum tercatat, tidak ada versi Production-only dan tidak ada perbedaan nama non-kosong. Tiga baris Production tidak memiliki nama migrasi: `20261205000000`, `20261206000000`, dan `20270118000000`.

Perbedaan ini adalah **indikasi ketertinggalan schema Production dibanding staging/source, bukan migration plan**. Pembacaan tabel/kolom/PK/FK ini tidak membuktikan kesetaraan penuh DDL; belum mencakup secara lengkap default/check constraint, index, trigger, function body, policy/grant, ataupun pengaturan schema yang diekspos Data API. Jangan menyamakan ledger secara manual atau menjalankan migrasi berdasarkan hitungan ini. Rekonsiliasi DDL dan asal tiga nama kosong, lalu rehearsal pada restore Production yang terisolasi, tetap menjadi prasyarat sebelum cutover.
