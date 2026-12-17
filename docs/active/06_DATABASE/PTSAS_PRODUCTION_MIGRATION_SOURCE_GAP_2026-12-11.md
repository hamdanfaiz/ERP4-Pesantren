# Gap ledger migrasi PTSAS Production–source — 11 Desember 2026

## Ringkasan dan batas

Snapshot ini membandingkan migration source pada head PR #320 `026ce029cd2e94209086a02ce917df099c8a9413` dengan metadata ledger Supabase PTSAS Production. SQL yang dijalankan hanya membaca `supabase_migrations.schema_migrations` dan katalog. Tidak ada baris aplikasi yang dibaca; tidak ada migration, ledger, flag, Auth, Storage, atau deployment yang diubah.

- Source memiliki **176 file migration**.
- Ledger Production memiliki **100 baris**, terbaru `20270316000000 | communication_ops_runtime`.
- **76 versi source belum ada** pada ledger Production; tidak ada versi ledger Production yang tidak dikenal source.
- Tiga baris Production tidak mengembalikan nama migration: `20261205000000`, `20261206000000`, dan `20270118000000`. Versinya punya file source bernama, jadi ini ketidakcocokan metadata, bukan izin untuk menjalankan migration ulang.
- Dari 76 versi yang hilang, 27 lebih baru dari ledger terakhir. Sebanyak 49 lainnya berada lebih awal dari versi terakhir dan tetap perlu direkonsiliasi.

Ledger bukan bukti DDL aktual. Tidak boleh menjalankan `db push` massal hanya untuk menyamakan jumlah atau nama versi.

## Versi source yang belum tercatat

| Versi | Nama file source |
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
| `20270411000000` | `align_operational_admin_module_guards` |
| `20270412000000` | `align_superadmin_operational_module_guards` |
| `20270413000000` | `hris_employee_account_scope` |
| `20270414000000` | `donation_guard_service_role_revoke` |

## VQE staging dan perubahan PR #320

- VQE memiliki 175 baris ledger dan versi terakhir yang diperiksa adalah `20270412000000`. Versi source `20270413000000` dan `20270414000000` belum tercatat dengan versi yang sama.
- VQE memiliki alias `20261211024459 | hris_employee_account_scope` untuk migration source `20270413000000_hris_employee_account_scope.sql`. Pemeriksaan katalog baca-saja mencocokkan kolom, constraint, index, RLS/FORCE RLS, grant tabel, trigger, serta body tiga fungsi setelah whitespace dinormalisasi. Ini bukti kuat bahwa efek katalog HRIS cocok, tetapi tidak mengubah metadata ledger.
- Pada VQE, `service_role` masih bisa menjalankan `public.assert_donation_admin(uuid,uuid)` secara langsung. Migration `20270414000000_donation_guard_service_role_revoke.sql` mencabut kemampuan langsung itu dan belum tercatat. Belum ada perubahan staging.
- PTSAS belum menerima constraint role Pegawai, helper `private.has_module_access(text)` yang dipakai RBAC, ataupun migration pengamanan grant Donasi tersebut. PR #320 tidak siap digunakan di Production tanpa migrasi dan validasi yang sesuai.

## Rekonsiliasi indeks foreign key inti — 11 Desember 2026

Pembacaan katalog PTSAS Production dan VQE staging, dibandingkan dengan migration source `20270330000000_add_core_composite_fk_indexes.sql` pada head PR #320 `1b1428b0dcb9490855835080957924a51e0a560f`:

- Migration source mendefinisikan 13 indeks B-tree tenant-scoped: 7 untuk `academic_records`, 3 untuk `boarding_attendance_records`, dan 3 untuk `students`.
- PTSAS tidak memiliki satu pun dari 13 nama indeks tersebut.
- VQE memiliki seluruh 13 indeks. Definisi aktual yang dibaca melalui `pg_get_indexdef` cocok dengan kolom dan urutan kunci pada source.
- Ini membuktikan efek indeks migration tersebut belum diterapkan pada PTSAS dan sudah ada di VQE. Ini bukan pembuktian bahwa semua indeks lain di Production setara/tidak setara.
- SQL source memakai `CREATE INDEX IF NOT EXISTS` biasa dan memperingatkan operasi ini dapat menahan penulisan saat indeks dibangun. Jika masuk ke rencana Production, ukur tabel dan jadwalkan jendela pemeliharaan; jangan menyimpulkan aman hanya dari status migration atau Advisor.

Nama indeks yang dicek:
- `academic_records_tenant_assessment_type_reference_fk_idx`, `academic_records_tenant_class_reference_fk_idx`, `academic_records_tenant_curriculum_reference_fk_idx`, `academic_records_tenant_facility_reference_fk_idx`, `academic_records_tenant_created_by_fk_idx`, `academic_records_tenant_updated_by_fk_idx`, `academic_records_tenant_subject_reference_fk_idx`
- `boarding_attendance_records_tenant_marked_by_fk_idx`, `boarding_attendance_records_tenant_room_fk_idx`, `boarding_attendance_records_tenant_student_fk_idx`
- `students_tenant_building_fk_idx`, `students_tenant_class_fk_idx`, `students_tenant_room_fk_idx`

Pemeriksaan hanya membaca katalog dan statistik indeks; tidak membaca baris aplikasi serta tidak mengubah PTSAS atau VQE.

## Urutan kerja sebelum cutover

1. Ambil snapshot katalog aktual untuk setiap migration yang belum tercatat; klasifikasikan efeknya sebagai sudah setara, belum ada, berbeda, atau memerlukan data precondition.
2. Tinjau dependency setiap versi. Versi lebih lama yang hilang tidak boleh diasumsikan aman dilewati hanya karena versi lebih baru tercatat.
3. Untuk migration import atau perubahan data, periksa dampak duplikasi dan integritas menggunakan data sintetis/backup terisolasi terlebih dahulu.
4. Jika efek migration sudah diterapkan lewat jalur lain, catat bukti spesifik sebelum memutuskan apakah perbaikan ledger diperlukan. Jangan memperbarui alias tanpa persetujuan untuk baris yang tepat.
5. Latih seluruh urutan pada restore yang terisolasi dari backup Production. Verifikasi restore berhasil dan cek role, policy, function grant, trigger, constraint, index, Storage, dan alur aplikasi.
6. Setelah review dan rehearsal disetujui, susun batch migrasi yang terurut dengan preflight dan postcheck per batch. Jangan mengeksekusi ke Production hanya berdasarkan daftar versi yang hilang.

## Pemeriksaan source/runtime

Pada head yang sama, CI lulus 3/3 job. Tes lokal memeriksa 194 modul aktif, 276 source files tanpa impor package Firebase, tidak ada dependency Firebase, dan 26 route Supabase. Ini membuktikan jalur runtime yang diperiksa tidak menggunakan Firebase; teks dan kode arsip legacy masih perlu parity review terpisah.

## Gate rilis yang masih terbuka

- DDL Production penuh dan dependency 76 versi belum selesai direkonsiliasi.
- Bukti backup Production dapat dipulihkan belum tersedia; rehearsal CI lokal sintetis bukan bukti pemulihan backup Production.
- UAT antarmuka per role, tab, tindakan, field, dan lintas tenant belum lengkap.
- PR #320 tetap open/draft; Supabase Preview CI dilewati karena branch tidak terhubung ke Supabase Branch.
- Progress estimasi pada checkpoint ini: source/runtime 86%; UAT, handoff, dan cutover 63%.

Dokumen ini inventaris kerja dan handoff, bukan otorisasi untuk menjalankan migration.

## Tindak lanjut katalog VQE — 11 Desember 2026

- Query katalog baca-saja pada head PR #320 `e46f67d4548883c92accba2cba3d0367d3c28afd` memverifikasi kolom `id` pada `public.hris_employee_account_link_events`: tipe `bigint`, `GENERATED ALWAYS AS IDENTITY` (`attidentity='a'`), dengan sequence `public.hris_employee_account_link_events_id_seq`. Metadata identity ini cocok dengan definisi migration source `20270413000000_hris_employee_account_scope.sql`.
- Dengan hasil ini, pemeriksaan katalog yang sebelumnya mencocokkan kolom, constraint, index, RLS/FORCE RLS, grant tabel, trigger, dan body tiga fungsi juga mencakup metadata identity/sequence. Ini mendukung kecocokan efek katalog HRIS; ledger VQE tetap memiliki alias `20261211024459`, jadi administrasi ledger belum direkonsiliasi.
- CI pada head `e46f67d4548883c92accba2cba3d0367d3c28afd` selesai dengan 3 job sukses. Supabase Preview dilewati karena branch tidak terhubung ke Supabase Branch.
- Tidak ada baris aplikasi yang dibaca dan tidak ada perubahan pada VQE, PTSAS Production, ledger, migrasi, Auth, Storage, feature flag, atau deployment.

## Preflight RBAC Production — 11 Desember 2026

Katalog PTSAS dibaca tanpa membaca baris aplikasi. Snapshot menegaskan perubahan role Pegawai pada PR #320 belum dapat berfungsi di Production:

- `profiles_role_check` hanya menerima `super_admin`, `admin`, `ustadz`, `santri`, dan `wali_santri`; `user_profiles_role_check` hanya menerima padanan kapitalnya. Keduanya belum menerima `pegawai`.
- Trigger aktif `user_profiles_sync_tenant_profile` memakai `sync_user_profile_to_tenant_profile()`; definisi saat ini tidak memetakan `Pegawai` dan menolak role yang tidak dikenal. Migration source `20270410000000_pegawai_operational_rbac.sql` menambahkan pemetaan dan constraint tersebut.
- `hris_employees` sudah ada dan memiliki kolom tautan pengguna, tetapi `hris_employee_account_link_events` belum ada. `private.has_module_access(text)` juga belum ada; migration source `20270409000000_rbac_role_module_ceiling.sql` menyediakannya sebelum helper role Pegawai digunakan.
- `hris_assert_admin(uuid,uuid)` saat ini hanya menerima Admin/SuperAdmin. Migration source `20270410000000` mengizinkan Pegawai hanya dengan grant HRIS eksplisit. Fungsi `public.assert_donation_admin(uuid,uuid)` saat ini SECURITY DEFINER dengan `search_path=public, pg_temp`; `service_role` masih dapat memanggilnya langsung. Perubahan sumber terkait berada pada `20270410000000` dan penguncian grant pada `20270414000000_donation_guard_service_role_revoke.sql`.
- Ini mengonfirmasi migration source yang relevan memang diperlukan untuk mendukung role Pegawai. Ini belum menentukan urutan aman keseluruhan: 76 versi source lain tetap harus direkonsiliasi terhadap DDL aktual, dependensi, data prasyarat, dan bukti restore sebelum batch produksi direncanakan.

Tidak ada perubahan pada Production. Snapshot metadata ini bukan izin untuk menerapkan migration.

## Gap katalog Tahfidz Production — 11 Desember 2026

Pemeriksaan katalog hanya membaca metadata/struktur:

- VQE memiliki `public.quran_surahs` dengan 114 nomor/nama unik (1–114), total 6.236 ayat, dan isi nomor/nama/jumlah ayat cocok persis dengan 114 entri seed pada migration source. Kolom `surah_number` tersedia di `public.tahfidz_records`, bersama trigger insert/update untuk memvalidasi hubungan Surah dan rentang ayat.
- PTSAS Production tidak memiliki `public.quran_surahs`; tabel `public.tahfidz_records` belum memiliki `surah_number` dan belum memiliki trigger validasi referensi Al-Qur'an. Saat ini Production masih mengandalkan teks `surah_name` tanpa relasi katalog.
- Migration source `20270320000000_tahfidz_quran_surah_catalog.sql` membuat katalog referensi kanonis, menambahkan relasi opsional untuk record lama, dan memasang validasi setoran. Migration ini mengisi 114 entri referensi tetap (bukan data pribadi atau contoh Firestore), lalu melakukan backfill `surah_number` hanya pada record lama yang `surah_name`-nya cocok setelah trim dan perbandingan tanpa membedakan huruf besar/kecil. Sebelum menerapkannya ke Production, hitung secara baca-saja record yang cocok/tidak cocok dan pastikan backup dapat dipulihkan; langkah backfill menulis ke record Tahfidz yang sudah ada.
- Sampel migration `20261207000000`, `20261208000000`, `20261211000000`, `20261230000000`, `20270120000000`, dan `20270303000000` mendefinisikan API impor yang hanya berjalan saat dipanggil; SQL migration-nya tidak memanggil API tersebut. Karena itu, penerapan definisi ini sendiri tidak mengimpor record dummy. Prasyarat struktur/DDL tetap harus direkonsiliasi.

Ini adalah bukti ketidaksetaraan staging–Production yang spesifik, bukan rekomendasi untuk langsung menjalankan satu file. Versi 76 migration yang tertinggal, urutan dependensi, precondition data, dan backup restore Production masih harus ditinjau sebelum cutover.

## Batas rehearsal migration pada CI — 11 Desember 2026

- Workflow `.github/workflows/supabase-db-tests.yml` mereset Supabase lokal ke `20261206000000`; fixture CI mensyaratkan baseline 49 baris ledger dan memodelkan gap historis pada dua versi out-of-order, dua efek migration Master Data, serta metadata kosong `20261205000000`/`20261206000000`.
- Rehearsal lokal ini menguji urutan dari baseline historis dan tetap berguna sebagai regresi. Ia **tidak** merekonstruksi snapshot PTSAS terkini (100 ledger rows sampai `20270316000000`), tidak mereproduksi semua 76 versi source yang tidak ada, dan bukan restore backup Production.
- CI juga menjalankan replay bersih dari source lengkap, tetapi kedua skenario tersebut belum membuktikan replay aman terhadap DDL aktual PTSAS. Rehearsal yang representatif memerlukan baseline schema Production terkini dan klasifikasi perbedaan DDL sebelum migrasi yang tertinggal dijalankan.

## Dependensi helper tenant sebelum RBAC Pegawai — 11 Desember 2026

Pemeriksaan katalog PTSAS baca-saja memperjelas urutan yang harus direkonsiliasi sebelum migration role Pegawai:

- Schema `private` **belum ada**. Empat helper RLS masih berada di `public`: `current_app_role()`, `current_tenant_id()`, `has_module_access(text)`, dan `is_tenant_admin()`. Semuanya `SECURITY DEFINER` dengan `search_path=pg_catalog, public`; helper `public.has_module_access(text)` saat ini tidak memiliki role Pegawai.
- Source migration `20270210000000_internalize_tenant_rls_helpers.sql` membuat schema `private`, memindahkan empat helper itu dari `public` (sehingga OID dan referensi policy tetap), lalu menata kembali grant `EXECUTE` agar role `authenticated` dapat memakainya untuk RLS. Versi ini belum tercatat di ledger PTSAS.
- Source `20270409000000_rbac_role_module_ceiling.sql` membuat `private.has_module_access(text)`; source `20270410000000_pegawai_operational_rbac.sql` kemudian memperluas constraint role, sinkronisasi profil, dan guard operasional untuk Pegawai. Keduanya bergantung pada keadaan helper privat yang ditetapkan migration sebelumnya.
- Karena schema `private` belum ada di PTSAS, menjalankan `20270409000000` atau `20270410000000` secara terpisah tidak layak. Rantai source `20270210000000 → 20270409000000 → 20270410000000` adalah dependency minimum yang teridentifikasi, bukan urutan cutover lengkap; DDL aktual, urutan semua gap sebelumnya, akses Data API, dan restore Production tetap harus ditinjau.

Pengamatan ini hanya membaca katalog dan source; tidak ada migration atau perubahan Production yang dijalankan.

### Perbandingan helper aktual dengan baseline source

Perbandingan katalog baca-saja terhadap definisi fungsi pada `20261023000000_tenant_profile_foundation.sql` menemukan bahwa body `public.current_app_role()`, `public.current_tenant_id()`, `public.has_module_access(text)`, dan `public.is_tenant_admin()` cocok setelah normalisasi; keempatnya juga `SECURITY DEFINER` dengan `search_path=pg_catalog, public`. RLS policy yang terlihat masih memanggil helper-helper tersebut dari ekspresi policy.

ACL aktual memberi `EXECUTE` kepada `authenticated` dan `service_role`, tidak kepada `anon`. Source `20270210000000_internalize_tenant_rls_helpers.sql` memindahkan fungsi ke schema internal dengan `ALTER FUNCTION` (mempertahankan OID agar referensi policy tetap) dan mencabut `EXECUTE` `service_role`, sambil mempertahankan akses `authenticated` untuk RLS. Ini memperjelas perubahan yang dimaksud dan mengurangi ketidakpastian body fungsi, tetapi tidak membuktikan konfigurasi exposed schemas, seluruh grant/schema DDL, urutan 76 versi yang hilang, atau pemulihan Production. Tidak ada perubahan database.

## Refresh baca-saja — 13 Desember 2026

Bagian ini memperbarui keadaan yang berubah sejak snapshot 11 Desember di atas. Pemeriksaan tidak membaca baris data aplikasi dan tidak menjalankan perubahan pada database, ledger, Auth, Storage, feature flag, atau deployment.

### Rekonsiliasi versi dan nama migrasi

Pohon Git pada head PR #320 `53d0e50b2a09e969077d9db379a83348006f2122` berisi 176 file source migration, dari `20260603000000_initial_schema.sql` sampai `20270414000000_donation_guard_service_role_revoke.sql`. Daftar tersebut dicocokkan satu per satu dengan ledger yang dibaca langsung:

- **VQE:** 176 baris; tidak ada versi source yang hilang atau versi ledger ekstra, dan seluruh nama ledger cocok dengan nama source. Versi terakhir `20270414000000 | donation_guard_service_role_revoke`. Alias ledger lama `20261211024459` sudah tidak ada; `20270413000000` dan `20270414000000` kini tercatat dengan versi kanonis.
- **PTSAS:** tetap 100 baris sampai `20270316000000 | communication_ops_runtime`. Sebanyak 76 dari 176 versi source belum tercatat; tidak ada versi ledger ekstra. Tiga baris tetap tanpa nama: `20261205000000`, `20261206000000`, dan `20270118000000`.

Kecocokan ledger VQE terhadap source tidak membuktikan DDL Production setara, maupun membuktikan pemulihan backup Production. Jangan menjalankan `db push` massal untuk mengejar kesamaan angka.

### Pemeriksaan katalog helper akses dan fungsi Donasi

Kueri katalog PostgreSQL baca-saja pada kedua proyek memeriksa keberadaan schema/helper dan hak eksekusi untuk `public.assert_donation_admin(uuid,uuid)`:

| Kondisi | PTSAS Production | VQE staging |
| --- | --- | --- |
| Schema `private` tersedia | Tidak | Ya |
| `private.has_module_access(text)` | Tidak ada | Ada |
| `public.has_module_access(text)` | Ada | Tidak ada |
| `public.assert_donation_admin(uuid,uuid)` ada | Ya | Ya |
| `service_role` dapat menjalankan fungsi Donasi secara langsung | Ya | Tidak |

Ini mengonfirmasi migration yang memindahkan helper tenant ke schema privat, menambahkan guard RBAC Pegawai, dan mencabut eksekusi langsung fungsi Donasi belum tercermin di Production. Ini bukti perbedaan katalog terpilih, bukan perbandingan DDL menyeluruh atau izin untuk menerapkan migrasi.

### Katalog tabel publik baca-saja (13 Desember 2026)

- PTSAS memiliki 162 tabel publik dan VQE 189; semuanya mengaktifkan RLS dan `FORCE ROW LEVEL SECURITY` (masing-masing 162/162 dan 189/189).
- Ada 27 tabel publik di VQE yang tidak ada di PTSAS, dan tidak ditemukan tabel Production yang tidak ada di VQE.
- Ini membuktikan perbedaan objek tabel dan status RLS pada katalog yang dihitung. Status RLS tidak membuktikan policy benar, akses endpoint aman, atau data yang dimiliki tenant sudah terisolasi. Temuan Advisor “RLS enabled, no policy” perlu dinilai bersama grant dan jalur akses server; jangan menghapus atau menambah policy hanya untuk menghilangkan hitungan Advisor.

### Advisor Supabase terbaru

Hasil Advisor dibaca pada 13 Desember. PTSAS melaporkan peringatan kebocoran kata sandi Auth (1), evaluasi berulang fungsi Auth pada policy RLS (2), fungsi `SECURITY DEFINER` yang dapat dieksekusi pengguna login (4), indeks duplikat (1), dan search path fungsi yang dapat berubah (1). Temuan informasional mencakup tabel RLS tanpa policy (157), foreign key tanpa indeks (269), serta indeks yang belum terpakai (89).

VQE melaporkan peringatan kebocoran kata sandi Auth (1) dan evaluasi berulang fungsi Auth pada policy RLS (1). Temuan informasional mencakup tabel RLS tanpa policy (183), foreign key tanpa indeks (275), serta indeks yang belum terpakai (87). Temuan informasional harus ditinjau terhadap pola akses dan beban nyata; angka Advisor sendiri bukan instruksi untuk mengubah policy atau menghapus indeks.

### Validasi source terbaru dan gerbang rilis

- CI PR #320 pada head `53d0e50b2a09e969077d9db379a83348006f2122` lulus **3/3 job** pada [run 49066995671](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49066995671): pemasangan dependensi pelanggan, build frontend beserta Firebase bundle guard, serta migration/API auth/pgTAP.
- Supabase Preview dilewati karena branch tidak ditautkan ke Supabase Branch. Ini tidak menggagalkan tiga job di atas, tetapi bukan validasi database preview.
- Runtime aktif yang diuji tetap Supabase-only dan guard bundle lulus; file konfigurasi, aturan, serta utilitas Firebase historis masih ada sebagai artefak/kompatibilitas. Klaim bebas Firebase dibatasi pada jalur runtime yang diperiksa.
- PR #320 masih open/draft. Belum ada bukti katalog penuh Production, rencana urutan seluruh 76 migrasi yang tertinggal terhadap DDL aktual, atau backup Production yang berhasil dipulihkan. UAT lintas semua role, tab, tindakan, field, tenant, dan modul juga belum lengkap.

**Status:** belum siap dipromosikan ke Production. Tidak ada perubahan pada PTSAS atau VQE dalam refresh ini; seluruh migrasi Production tetap menunggu rekonsiliasi DDL dan bukti pemulihan yang representatif.


## Verifikasi baca-saja lanjutan — 13 Desember 2026

Dilakukan ulang pada PR #320 head `30fa34d0f644357f767370eb065f2043cab68cb4`. Daftar versi migration source dihitung dari 176 file SQL pada checkout tersebut dan dicocokkan per versi serta nama dengan ledger Supabase melalui konektor Production dan VQE.

- **VQE (`vqemuyzveuirlkvdggjd`)**: 176 baris; seluruh versi dan nama cocok tepat dengan 176 file source, tanpa versi hilang, versi tambahan, atau nama kosong.
- **PTSAS Production (`ptsasgdvgrbdtgyqieie`)**: 100 baris sampai `20270316000000`; 76 versi source tidak tercatat, tidak ada versi ledger tambahan, dan tiga versi tidak memiliki nama: `20261205000000`, `20261206000000`, `20270118000000`.
- Katalog: PTSAS memiliki 162 tabel public dengan RLS dan FORCE RLS aktif pada seluruhnya; VQE memiliki 189/189. Pemeriksaan ini tidak menilai seluruh definisi kolom, policy, trigger, index, grant, atau kesetaraan DDL.
- Constraint role pada `profiles` dan `user_profiles` di PTSAS belum menerima `Pegawai`; VQE sudah menerima `Pegawai`. Schema `private` dan `private.has_module_access(text)` tidak ada di PTSAS, sedangkan keduanya tersedia di VQE.
- Hasil tetap metadata/katalog saja; tidak ada baris aplikasi yang dibaca. Tidak ada migration, data, Auth, Storage, feature flag, atau deployment yang diubah.

CI pada commit kode matriks RBAC `25d3f47f759733b4dc1af6f74ed7f5544d158985` lulus 3/3 job ([run 49078906330](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49078906330)); checkpoint dokumen head `30fa34d0f644357f767370eb065f2043cab68cb4` juga lulus 3/3 job ([run 49079723914](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49079723914)). CI memakai Supabase lokal sintetis dan tidak menggantikan rekonsiliasi DDL atau bukti restore PTSAS.

**Kesimpulan dan gate:** PR #320 tetap open/draft. Deployment Production belum aman berdasarkan bukti saat ini: 76 versi belum direkonsiliasi terhadap DDL aktual, tiga nama ledger kosong, kesetaraan katalog hanya diperiksa terbatas, dan pemulihan backup Production belum dibuktikan. UAT seluruh role/modul/tab/action/field pada build head yang sama juga belum selesai. Estimasi tetap **86% source/runtime** dan **68% staging, UAT, handoff, serta cutover**.


### Pemetaan tabel publik VQE-only ke migration source — 13 Desember 2026

Pembandingan nama tabel publik baca-saja menemukan 27 tabel pada VQE yang tidak ada pada katalog PTSAS dan tidak ada tabel Production-only. Saya mencocokkan seluruh 27 nama dengan SQL pada branch PR #320 saat ini (eb2322db73b4becfcf63167c6f8051e932a831be). Pemetaan ini membantu mengurutkan pemeriksaan objek, tetapi **bukan** hasil DDL diff lengkap, pemeriksaan dependency menyeluruh, atau izin menjalankan migration.

| Versi dan file migration source | Tabel publik VQE-only yang dirujuk/dibentuk oleh SQL |
| --- | --- |
| 20261207000000_library_legacy_catalog_import.sql | library_book_import_batches |
| 20261208000000_hris_legacy_employees_import.sql | hris_employee_import_batches |
| 20261211000000_library_circulation_legacy_import.sql | library_circulation_import_batches |
| 20261213000000_marketplace_mutation_payload_guard.sql | marketplace_mutation_requests |
| 20261214000000_donation_mutation_payload_guard.sql | donation_mutation_requests |
| 20261225000000_lms_submission_grade_integrity.sql | lms_submission_grade_events, lms_submission_requests |
| 20261226000000_lms_learning_record_integrity.sql | lms_learning_record_requests |
| 20261230000000_cooperative_financial_legacy_import.sql | cooperative_financial_import_batches, cooperative_financial_import_records |
| 20270111000000_ppdb_document_access_audit.sql | ppdb_document_access_events |
| 20270113000000_admin_ppdb_document_upload.sql | ppdb_document_upload_events, ppdb_document_upload_requests |
| 20270122000000_lms_learning_record_tenant_fk.sql | lms_learning_record_requests (relasi tenant/FK lanjutan) |
| 20270131000000_finance_legacy_unit_assignment.sql | finance_legacy_unit_assignment_requests |
| 20270208000000_guardian_pre_onboarding_candidate_finance.sql | guardian_candidate_accounts |
| 20270320000000_tahfidz_quran_surah_catalog.sql | quran_surahs |
| 20270328000000_tahfidz_bulk_daily_target_write_api.sql | tahfidz_target_bulk_write_requests |
| 20270403000000_tahfidz_unique_memorization_leaderboard.sql | quran_surahs, tahfidz_student_ayah_progress |
| 20270404010000_crm_broadcast_idempotency.sql | crm_broadcast_recipients, crm_broadcast_requests |
| 20270406000000_alumni_community_events.sql | alumni_community_events |
| 20270407000000_hris_shift_scheduling.sql | hris_shift_assignments, hris_shift_events, hris_shift_templates |
| 20270408000000_alumni_tracer_study.sql | alumni_tracer_mutation_requests, alumni_tracer_responses |
| 20270413000000_hris_employee_account_scope.sql | hris_employee_account_link_events |

Seluruh 27 nama terpetakan ke 21 file source pada branch PR tersebut. Beberapa file merupakan perubahan relasi/integritas untuk tabel yang sama, sehingga jumlah baris pemetaan bukan jumlah migration unik atau rencana eksekusi. Sebelum cutover, tetap perlu membandingkan definisi aktual setiap tabel/constraint/function/trigger/policy/grant/index pada PTSAS dan menentukan prasyarat serta dependency dari **semua** 76 versi yang belum tercatat. Jangan menganggap tabel yang tidak ada sebagai aman untuk dibuat ulang: migration dapat menyentuh objek lain yang sudah ada.


## Read-only column and object comparison — 13 December 2026

The PTSAS and VQE catalogs were compared using PostgreSQL metadata only (information_schema.columns, pg_catalog, and pg_policies). No application rows, credentials, or database objects were changed.

| Object | PTSAS | VQE | Difference noted |
| --- | ---: | ---: | --- |
| Public tables | 162 | 189 | 162 shared; no PTSAS-only table; 27 VQE-only tables (mapped above) |
| Public columns | — | — | 7 shared tables differ in column presence or nullability |
| Constraints | 1,554 | 1,771 | 219 VQE-only names, 2 PTSAS-only names, and 5 same-name definitions differ |
| Indexes | 611 | 728 | 121 VQE-only names and 4 PTSAS-only names |
| RLS policies | 5 | 6 | 5 same-name policy expressions differ; 1 VQE-only policy |
| Non-internal triggers | 83 | 99 | 16 VQE-only triggers; one same-name definition differs |
| Functions in public/private | 244 | 305 | 68 VQE-only, 7 PTSAS-only, and 87 same-signature definitions/security attributes differ |

The seven shared-table column differences map to these source migrations, all absent by version from the current PTSAS ledger (the blank-name PTSAS version 20261206000000 is a separate entry):

| Table | PTSAS observation | VQE/source observation | Source migration |
| --- | --- | --- | --- |
| candidates | No public_submission_fingerprint | Column exists | 20270123000000_public_ppdb_idempotency.sql |
| cooperative_sale_items | cost_price is NOT NULL; no cost_snapshot_known | cost_price nullable and cost_snapshot_known exists | 20261230000000_cooperative_financial_legacy_import.sql |
| cooperative_wallet_ledger | No entry_sequence | Identity column and wallet-sequence unique index exist | 20261230000000_cooperative_financial_legacy_import.sql |
| hris_employees | No legacy source columns | source_system, source_record_id, source_fingerprint, legacy_details exist | 20261208000000_hris_legacy_employees_import.sql |
| library_books | No source_fingerprint | Column exists | 20261207000000_library_legacy_catalog_import.sql |
| library_circulations | No source_fingerprint | Column exists | 20261211000000_library_circulation_legacy_import.sql |
| tahfidz_records | No surah_number | Column exists | 20270320000000_tahfidz_quran_surah_catalog.sql |

The RBAC catalog comparison also found a security-relevant implementation delta: PTSAS exposes current_app_role(), current_tenant_id(), has_module_access(text), and is_tenant_admin() in public; service_role has direct EXECUTE on them. VQE uses private helpers and denies direct service_role execution. The public assert_donation_admin(uuid,uuid) helper also allows direct service_role EXECUTE in PTSAS but denies it in VQE. PTSAS policies call the public helpers directly, while VQE policies use scalar-subselect calls to private helpers. Preserve existing callers and validate grants/RLS before proposing any replacement or revocation.

These counts are a catalog comparison, not a complete DDL equivalence proof: index and object names can differ while semantics match, and the query does not validate all grants, storage policies, API behavior, or data-dependent migration safety. It confirms that migration parity alone is not a safe promotion criterion. Review the exact definitions and dependencies for all missing versions, then rehearse against a Production-representative restore before any PTSAS migration.


## Live metadata recheck — 13 December 2026

I reran read-only PostgreSQL catalog queries against PTSAS Production and VQE staging. The queries inspected catalog metadata only; they did not read application rows or change database objects, ledger entries, Auth, Storage, flags, or deployments.

| Catalog item | PTSAS Production | VQE staging |
| --- | ---: | ---: |
| Public tables | 162 | 189 |
| Tables with RLS and FORCE RLS | 162 / 162 | 189 / 189 |
| Public columns | 1,896 | 2,136 |
| Public policies | 5 | 6 |
| Public constraints | 1,554 | 1,771 |
| Public indexes | 611 | 728 |
| Non-internal public triggers | 83 | 99 |
| Table grants to authenticated | 5 tables | 5 tables |
| Table grants to service_role | 157 tables | 182 tables |

No table grants to PUBLIC or anon appeared in the inspected public-schema grant metadata. Counts alone do not prove endpoint behavior or tenant isolation.

The four tenant helper routines were checked by schema, body fingerprint, fixed search_path, and effective role privileges:

| Helper | PTSAS | VQE |
| --- | --- | --- |
| current_app_role() | public; same body as VQE; authenticated and service_role can execute | private; authenticated can execute for policy evaluation; service_role cannot |
| current_tenant_id() | public; same body as VQE; authenticated and service_role can execute | private; authenticated can execute for policy evaluation; service_role cannot |
| has_module_access(text) | public; authenticated and service_role can execute; body differs from VQE | private; authenticated can execute for policy evaluation; service_role cannot; body reflects newer role/module rules |
| is_tenant_admin() | public; authenticated and service_role can execute; body differs from VQE | private; authenticated can execute for policy evaluation; service_role cannot |

anon cannot execute these helpers in either project. The current Production placement and grants remain inconsistent with the source migrations that move the helpers to private and later update role/module rules. The catalog check does not establish whether the private schema is exposed through the Data API or prove full DDL equivalence; inspect the full migration dependencies, schema exposure, policy callers, and grants during rehearsal before proposing any change.

The latest ledger read still shows 176 VQE entries and 100 PTSAS entries. PTSAS has 76 source versions not recorded and three unnamed ledger rows. This is not approval to run db push; no Production changes were made.
