# Rekonsiliasi katalog skema PTSAS Production dan VQE staging — 30 November 2026

## Ringkasan

Pemeriksaan baca-saja menunjukkan bahwa PTSAS Production **belum setara dengan VQE staging atau seluruh skema source terkini**. Staging mencatat seluruh 171 migration source; Production hanya mencatat 100 versi sampai `20270316000000`, sedangkan source/staging sampai `20270409000000`. Perbandingan katalog menemukan 26 tabel baru di staging, kolom dan constraint baru, serta satu perbedaan nullability pada tabel Koperasi.

Ini bukan bukti bahwa data Production hilang. Tidak ada baris data aplikasi yang dibaca. Tidak ada migration, perubahan skema, fixture, feature flag, credential, atau deployment yang diterapkan. **Jangan menjalankan 71 migration yang belum tercatat sebagai satu batch.** Ketidakcocokan ledger dan DDL harus dipetakan serta direhearsal pada salinan Production lebih dahulu.

## Sumber dan cakupan bukti

- Worktree yang diperiksa: branch `codex/rbac-user-feature-hierarchy-20261129`, HEAD `fd949888cbb98f93c6faea1cb01f875bc9f172b0`; `origin/main` yang tercatat lokal `76257ba464ef945c6b16bf8576052391cd4cfd94`.
- Source berisi 171 file `supabase/migrations/*.sql`; migration terbaru `20270409000000_rbac_role_module_ceiling.sql`.
- Target Production: Supabase `ptsasgdvgrbdtgyqieie`. Staging: Supabase VQE `vqemuyzveuirlkvdggjd`.
- Konektor Supabase hanya dipakai untuk membaca ledger dan katalog PostgreSQL: nama tabel/kolom, foreign key, status RLS, policy metadata, dan grant tabel. Tidak ada `SELECT` terhadap tabel aplikasi.
- Perubahan pada worktree lokal masih belum di-commit dan tidak tercakup snapshot katalog sebagai perubahan remote.

## Rekonsiliasi migration ledger

| Sumber | Jumlah | Versi tertinggi | Hasil |
| --- | ---: | --- | --- |
| Migration source lokal | 171 | `20270409000000` | File source tersedia di worktree |
| VQE staging | 171 | `20270409000000` | Versi dan nama cocok dengan source: 171/171 |
| PTSAS Production | 100 | `20270316000000` | 97 entri cocok versi+nama; 3 entri hanya mengembalikan versi |

Tiga baris Production tanpa nama dari konektor cocok dengan file source berdasarkan versinya:

| Versi ledger | File source |
| --- | --- |
| `20261205000000` | `20261205000000_data_api_default_privilege_hardening.sql` |
| `20261206000000` | `20261206000000_ppdb_legacy_candidate_import.sql` |
| `20270118000000` | `20270118000000_crm_contact_management.sql` |

Sebanyak **71 versi source tidak ditemukan pada ledger Production**. Ini adalah status ledger, bukan bukti aman untuk menjalankan ulang SQL. Beberapa migration memiliki backfill atau seed, sebagian menambah tabel/constraint, dan sebagian mengubah akses. Catatan ini tidak menyimpulkan apakah sebagian efeknya sudah diterapkan manual.

Versi yang belum tercatat:

```text
20261207000000 20261208000000 20261210000000 20261211000000
20261213000000 20261214000000 20261216000000 20261217000000
20261218000000 20261220000000 20261222000000 20261223000000
20261224000000 20261225000000 20261226000000 20261227000000
20261228000000 20261229000000 20261230000000 20270101000000
20270104000000 20270109000000 20270111000000 20270113000000
20270119000000 20270120000000 20270121000000 20270122000000
20270123000000 20270127000000 20270131000000 20270205000000
20270207000000 20270208000000 20270209000000 20270210000000
20270211000000 20270212000000 20270215000000 20270217000000
20270220000000 20270221000000 20270224000000 20270225000000
20270226000000 20270227000000 20270303000000 20270304000000
20270307000000 20270320000000 20270321000000 20270322000000
20270323000000 20270324000000 20270325000000 20270326000000
20270327000000 20270328000000 20270329000000 20270330000000
20270331000000 20270401000000 20270402000000 20270403000000
20270404000000 20270404010000 20270405000000 20270406000000
20270407000000 20270408000000 20270409000000
```

## Perbandingan tabel, kolom, dan relasi

### Tabel

- Production: 162 tabel `public`.
- VQE: 188 tabel `public`.
- Seluruh 162 tabel Production juga ada di VQE; tidak ada tabel Production-only.
- VQE memiliki 26 tabel tambahan:

```text
alumni_community_events, alumni_tracer_mutation_requests, alumni_tracer_responses,
cooperative_financial_import_batches, cooperative_financial_import_records,
crm_broadcast_recipients, crm_broadcast_requests, donation_mutation_requests,
finance_legacy_unit_assignment_requests, guardian_candidate_accounts,
hris_employee_import_batches, hris_shift_assignments, hris_shift_events,
hris_shift_templates, library_book_import_batches,
library_circulation_import_batches, lms_learning_record_requests,
lms_submission_grade_events, lms_submission_requests, marketplace_mutation_requests,
ppdb_document_access_events, ppdb_document_upload_events,
ppdb_document_upload_requests, quran_surahs, tahfidz_student_ayah_progress,
tahfidz_target_bulk_write_requests
```

### Kolom

Katalog Production berisi 1.896 kolom dan VQE 2.127. Tidak ditemukan kolom Production-only. Sebagian besar 231 kolom tambahan berada di tabel-tabel baru VQE. Pada **tabel yang sudah ada di kedua environment**, VQE memiliki 10 kolom tambahan:

| Tabel | Kolom tambahan di VQE | Migration source terkait |
| --- | --- | --- |
| `candidates` | `public_submission_fingerprint bytea` | [`20270123000000_public_ppdb_idempotency.sql`](../../../supabase/migrations/20270123000000_public_ppdb_idempotency.sql) |
| `tahfidz_records` | `surah_number smallint` | [`20270320000000_tahfidz_quran_surah_catalog.sql`](../../../supabase/migrations/20270320000000_tahfidz_quran_surah_catalog.sql) |
| `library_books` | `source_fingerprint text` | [`20261207000000_library_legacy_catalog_import.sql`](../../../supabase/migrations/20261207000000_library_legacy_catalog_import.sql) |
| `library_circulations` | `source_fingerprint text` | [`20261211000000_library_circulation_legacy_import.sql`](../../../supabase/migrations/20261211000000_library_circulation_legacy_import.sql) |
| `hris_employees` | `source_system text`, `source_record_id text`, `source_fingerprint text`, `legacy_details jsonb` | [`20261208000000_hris_legacy_employees_import.sql`](../../../supabase/migrations/20261208000000_hris_legacy_employees_import.sql) |
| `cooperative_sale_items` | `cost_snapshot_known boolean` | [`20261230000000_cooperative_financial_legacy_import.sql`](../../../supabase/migrations/20261230000000_cooperative_financial_legacy_import.sql) |
| `cooperative_wallet_ledger` | `entry_sequence bigint identity` | [`20261230000000_cooperative_financial_legacy_import.sql`](../../../supabase/migrations/20261230000000_cooperative_financial_legacy_import.sql) |

Ada satu perbedaan nullability pada tabel bersama: `cooperative_sale_items.cost_price` **NOT NULL di Production tetapi nullable di VQE**. Pemeriksaan terperinci juga menemukan perbedaan ekspresi `CHECK` yang tidak terlihat dari perbandingan kolom ringkas: `cooperative_wallet_ledger.entry_type` di VQE menerima `opening_balance`; `student_room_assignment_history.event_type` menerima `baseline_snapshot`; dan `change_source` menerima `migration_baseline`. Nilai tambahan tersebut tidak diterima constraint Production. Migration Koperasi terkait menambah `cost_snapshot_known`, identity `entry_sequence`, dan tipe `opening_balance`; migration baseline riwayat kamar menambah dua nilai event/source tersebut. Perubahan ini memengaruhi kontrak tulis/import dan berpotensi memerlukan lock/backfill; ukuran tabel, beban tulis, dan data Production tidak diperiksa.

Migration katalog Al-Qur'an membuat katalog 114 surah, mengisi/memperbarui seed referensi, menambah `surah_number`, melakukan backfill dari nama surah, dan memasang FK. Sebelum menerapkannya, tim harus menguji kecocokan nama yang sudah ada, konflik data, durasi, serta urutan migration di clone berisi skema dan volume yang representatif.

### Foreign key

- Production: 515 FK; VQE: 588 FK.
- Tidak ditemukan FK Production-only atau definisi FK dengan nama sama tetapi isi berbeda.
- Dari 73 FK tambahan di VQE, **72 berada pada 25 tabel VQE-only**; satu berada pada tabel bersama `tahfidz_records` dan menghubungkan `surah_number` ke `quran_surahs(surah_number)`.
- Dengan demikian, hitung ulang katalog constraint tidak mendukung ringkasan sebelumnya yang menyebut banyak tabel bersama memiliki tambahan FK. Koreksi yang dapat dibuktikan dari perbandingan constraint per constraint adalah **satu** tabel bersama, ditambah constraint untuk tabel-tabel baru VQE.

## RLS, policy, dan grant tabel

| Environment | Tabel `public` | RLS aktif | FORCE RLS |
| --- | ---: | ---: | ---: |
| PTSAS Production | 162 | 162 | 162 |
| VQE staging | 188 | 188 | 188 |

Kedua environment memiliki lima policy permissive `SELECT` untuk `authenticated` dengan nama yang sama: `candidate_documents_select_ppdb_admin`, `candidates_select_ppdb_admin`, `profiles_select_self_or_tenant_admin`, `tenants_select_current_tenant`, dan `user_profiles_select_own`. Pemeriksaan awal hanya membandingkan nama, role, command, dan mode; fingerprint metadata lanjutan beserta batas interpretasinya dicatat pada bagian **Fingerprint tambahan katalog PostgreSQL** di bawah.

Pada kedua environment, grant tabel kepada `authenticated` hanya berupa `SELECT` untuk lima tabel di atas. Tidak ditemukan grant tabel kepada `anon` atau `PUBLIC`. VQE juga menampilkan policy `ALL` pada `tahfidz_student_ayah_progress` untuk role database `postgres`; tabel tersebut tidak memiliki grant `authenticated` pada hasil katalog ini. Keberadaan RLS dan grant katalog tidak membuktikan seluruh RPC, route server, Storage, atau pemakaian `service_role` memeriksa otorisasi pengguna dan tenant dengan benar.

## Analisis dampak dan risiko

1. **Kesenjangan production nyata.** Build source terkini mengharapkan schema yang lebih baru dari ledger dan katalog Production. Fitur seperti idempotensi PPDB publik, referensi surah/ayat, alur impor legacy, penjadwalan shift, dan kontrol operasi terbaru tidak dapat diasumsikan tersedia di Production hanya karena UI atau API berada di source.
2. **Risiko migration drift.** Tujuh puluh satu versi yang tidak ada di ledger belum tentu semua belum pernah dijalankan. Menjalankannya ulang tanpa membandingkan DDL aktual dapat gagal di tengah, mengubah constraint, mengulang seed/backfill, atau menghasilkan schema yang tidak sesuai.
3. **Transaksi operasional.** Perubahan `cost_price`, identity `entry_sequence`, seed/backfill Quran, indeks, FK, dan policy dapat berdampak pada lock, kompatibilitas consumer, atau jalur tulis. Perlu uji dengan clone berukuran mendekati Production dan rencana backout/restore.
4. **RLS bukan keseluruhan kontrol backend.** Katalog menunjukkan RLS aktif di semua tabel, tetapi tidak memvalidasi isi setiap ekspresi policy, grants fungsi/RPC, trigger, route server, Auth claims, Storage, atau batas tenant di setiap query.
5. **Perubahan fitur/flags.** Laporan ini tidak menginspeksi flag runtime server/hosting atau commit yang berjalan. Selisih katalog tidak dengan sendirinya membuktikan modul sedang diaktifkan atau gagal pada situs Production.

## Strategi rekonsiliasi dan kompatibilitas yang disarankan

1. Bekukan inventaris baseline dengan dump skema Production yang dibaca tim backend tanpa baris aplikasi; sertakan constraints, indexes, triggers, functions, views, grants, policy expression, extension, sequence/identity, dan Storage policy/bucket. Simpan checksum dan tanggal sumber.
2. Petakan setiap satu dari 171 file migration ke ledger **dan** objek DDL aktual; tandai `sudah cocok`, `belum ada`, `berbeda sebagian`, `sudah diterapkan manual`, atau `tidak aman diulang`. Jangan memperbaiki ledger agar tampak cocok sebelum ada bukti DDL.
3. Buat rehearsal pada clone/restore Production yang terisolasi. Jalankan migration satu per satu sesuai dependency; sertakan preflight, assertions, durasi/lock, aplikasi consumer, dan validasi akhir. Migration yang melakukan seed/backfill atau mengubah nullability perlu skenario khusus.
4. Untuk setiap perubahan, siapkan bukti backup yang berhasil dipulihkan, waktu pemulihan, pengecekan integritas, serta kriteria penghentian/backout. Backup tanpa restore drill belum menjadi bukti pemulihan.
5. Buat rencana promosi bertahap yang menyatukan commit aplikasi, schema version, flag runtime, dan health check. Tetapkan kompatibilitas aplikasi sebelum dan sesudah tiap migration, serta urutan deployment aplikasi/schema.
6. Setelah disetujui pemilik dan tim database, promosikan perubahan per batch kecil. Setelah tiap batch, validasi schema, error log, route terkait, dan transaksi sintetis/yang telah disetujui. Jangan mengaktifkan flag modul sebelum skema dan UAT-nya siap.

## Keputusan dan pekerjaan lanjutan

- **Tidak ada keputusan untuk menerapkan migration Production pada checkpoint ini.** Tim backend/database perlu menyelesaikan full DDL comparison, mapping lineage, rehearsal, dan bukti restore sebelum menyarankan promosi.
- Inventaris triase awal 71 file yang belum tercatat—berdasarkan penanda SQL statis dan bukan daftar migration yang aman dijalankan—tersedia di [triase migrasi Production](PTSAS_PRODUCTION_PENDING_MIGRATION_STATIC_TRIAGE_2026-11-30.md). Setiap file tetap perlu dicocokkan dengan DDL aktual dan dependency sebelum rehearsal.
- Katalog ini hanya membuktikan metadata skema yang dibaca. DDL lengkap, row-level data, backup/restore, commit/runtime flag hosting, login, dan UAT semua modul tetap belum dibuktikan.
- Project belum dapat dinyatakan sepenuhnya cutover ke Supabase atau siap go-live berdasarkan hasil ini. Pemeriksaan source Firebase-free dan CI lokal/isolated adalah bukti berbeda dari kesiapan schema Production.
- Tidak ada operasi manual yang diminta dari pemilik selama mode istirahat.

## Revalidasi katalog baca-saja MCP — 30 November 2026

Konektor Supabase yang tersedia pada sesi ini berhasil membaca kedua target: Production PTSAS `ptsasgdvgrbdtgyqieie` dan staging VQE `vqemuyzveuirlkvdggjd`, keduanya berstatus `ACTIVE_HEALTHY`. Pemeriksaan ini memakai daftar migration dan metadata tabel `public` saja; tidak membaca nilai baris aplikasi.

- Ledger kembali menunjukkan **100 migration Production** sampai `20270316000000`, dengan 3 nama kosong; **171 migration VQE** cocok seluruhnya dengan 171 file lokal hingga `20270409000000`. Dari source, 71 versi belum tercatat di Production dan tidak ada versi Production tambahan di luar source. Ini tetap rekonsiliasi ledger, bukan bukti bahwa SQL belum pernah diterapkan manual.
- Metadata tabel kembali menunjukkan 162 tabel Production dan 188 tabel staging; seluruh tabel Production juga ada pada staging, dengan 26 tabel staging-only. RLS aktif pada 162/162 dan 188/188 tabel yang dikembalikan.
- Perbandingan kolom dan constraint source→target menemukan 8 tabel bersama dengan perbedaan metadata: 10 kolom staging-only pada 7 tabel, satu perbedaan nullability `cooperative_sale_items.cost_price`, tiga ekspresi `CHECK` yang lebih longgar/berbeda di staging, serta satu FK tambahan pada `tahfidz_records.surah_number → quran_surahs.surah_number`. Daftar kolom tambahan sudah dicatat di atas; FK Tahfidz datang dari `20270320000000_tahfidz_quran_surah_catalog.sql`.
- Sumber paling relevan untuk triase drift yang terlihat: [`20261230000000_cooperative_financial_legacy_import.sql`](../../../supabase/migrations/20261230000000_cooperative_financial_legacy_import.sql), [`20270109000000_boarding_room_history_baseline.sql`](../../../supabase/migrations/20270109000000_boarding_room_history_baseline.sql), dan [`20270320000000_tahfidz_quran_surah_catalog.sql`](../../../supabase/migrations/20270320000000_tahfidz_quran_surah_catalog.sql). Ketiganya tidak tercatat dalam ledger Production. Ini petunjuk sumber perubahan, bukan bukti bahwa migration tersebut aman dijalankan ulang.

Pembacaan ini tidak menguji trigger/index/function/view, isi policy, Storage, route hosting, transaksi, backup/restore, atau beban/ukuran tabel. Tidak ada perubahan skema, data, feature flag, credential, PR, commit, push, atau deployment.

## Fingerprint tambahan katalog PostgreSQL — 30 November 2026

Untuk memperjelas drift tanpa menyentuh data aplikasi, kueri `SELECT` baca-saja membandingkan metadata schema `public` dan `private` di kedua project. Kueri menghitung signature/hash definisi fungsi serta `SECURITY DEFINER`, konfigurasi, dan ACL; definisi trigger, policy (role/command/mode dan hash ekspresi), constraint, indeks, serta jenis relasi/RLS/FORCE RLS/ACL. Tidak ada isi tabel aplikasi yang dibaca.

| Katalog | PTSAS Production | VQE staging | Hanya Production | Hanya staging | Berbeda pada nama bersama |
|---|---:|---:|---:|---:|---:|
| Fungsi/prosedur | 244 | 303 | 7 | 66 | 70 |
| Trigger non-internal | 83 | 98 | 0 | 15 | 1 |
| Policy `public`/`private` | 5 | 6 | 0 | 1 | 5 |
| Constraint | 1.554 | 1.766 | 2 | 214 | 3 |
| Indeks | 611 | 725 | 4 | 118 | 0 |
| Relasi (tabel/partisi, sequence, view/materialized view) | 164 | 191 | 0 | 27 | 1 |

Angka keseluruhan constraint dan indeks staging mencakup objek pada relasi staging-only, sehingga bukan berarti seluruh selisih berada pada tabel yang sama. Fingerprint ini juga belum menyamakan objek berdasarkan makna bila nama/signature berbeda; empat helper inti role/tenant (`current_app_role`, `current_tenant_id`, `has_module_access`, `is_tenant_admin`) berada di schema `public` pada Production dan mempunyai counterpart di schema `private` pada VQE. Secara keseluruhan ada 7 signature fungsi Production-only dan 66 staging-only. Contoh lain: `add_lms_learning_record` memakai signature berbeda antar-environment. Ini konsisten dengan migration drift, bukan izin untuk menyalin atau menjalankan semua migration sekaligus.

Untuk lima policy `SELECT` yang namanya sama, predicate Production memanggil helper tanpa kualifikasi schema (yang di-resolve ke helper `public`), sedangkan VQE memanggil helper `private` di dalam scalar subquery. Kondisi tingkat tingginya masih memeriksa tenant aktif serta role/akses modul yang sama; namun hash predicate berbeda dan kesetaraan keamanan belum dapat disimpulkan tanpa membandingkan definisi helper, ACL/`search_path`, dan seluruh jalur API. VQE juga mempunyai policy tambahan `ALL` untuk role database `postgres` pada `tahfidz_student_ayah_progress`.

Objek bersama `public.ppdb_onboarding_events` memperlihatkan perbedaan ACL: PTSAS hanya memberi ACL yang tercatat untuk `postgres`, sementara VQE juga mencatat `SELECT` bagi `service_role`. Kedua tabel mengaktifkan dan memaksa RLS. Efek operasional grant tersebut perlu dicocokkan dengan RPC/route yang memakainya sebelum rencana promosi dibuat.

Fingerprint adalah alat inventaris dan triase, **bukan full DDL diff atau bukti restore**. Cakupannya tidak memasukkan definisi view, schema `auth`/`storage`, policy Storage/bucket, environment/flag Hostinger, row aplikasi, atau perilaku runtime. Hasil ini memperkuat keputusan untuk tidak menjalankan migration Production sebelum backend owner menyelesaikan DDL lengkap, compatibility review, rehearsal pada clone, dan bukti backup/restore.
