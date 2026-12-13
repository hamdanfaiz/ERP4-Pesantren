# Rekonsiliasi katalog PTSAS Production dan VQE — 13 Desember 2026

## Ringkasan

Audit ini membandingkan metadata katalog PostgreSQL yang dibaca langsung dari PTSAS Production dan VQE staging pada 13 Desember 2026. Pembacaan hanya menggunakan katalog PostgreSQL (bukan isi record aplikasi); tidak ada SQL tulis, migrasi, perubahan konfigurasi, feature flag, Auth, Storage, atau deployment.

| Pemeriksaan schema `public` | PTSAS Production | VQE staging |
| --- | ---: | ---: |
| Tabel/partisi | 162 | 191 |
| Kolom pada tabel/partisi | 1.896 | 2.161 |
| Constraint | 1.554 | 1.789 |
| Foreign key | 515 | 601 |
| Indeks | 611 | 736 |
| Trigger non-internal | 83 | 99 |
| Fungsi | 244 | 302 |
| Policy RLS | 5 | 6 |
| View | 0 | 0 |
| Tabel dengan RLS aktif dan FORCE RLS | 162/162 | 191/191 |

VQE memiliki 29 tabel yang tidak ada di PTSAS; tidak ditemukan tabel PTSAS-only. Jumlah saja tidak menyatakan apakah tiap perubahan aman untuk diterapkan.

## Selisih struktur

- **Kolom:** 265 kolom hanya ada di VQE; tidak ada kolom PTSAS-only. Satu definisi kolom pada tabel bersama berbeda: `public.cooperative_sale_items.cost_price` adalah `NOT NULL` di Production tetapi nullable di VQE.
- **Constraint:** 237 hanya di VQE, 2 hanya di Production, serta 5 constraint bersama dengan definisi berbeda. Perbedaan definisi berada pada role profiles, event/change-source riwayat penempatan kamar, serta entry type ledger Koperasi. Dua constraint Production-only adalah `cooperative_wallet_ledger_check` dan `guardian_user_accounts_tenant_id_user_id_key`.
- **Indeks:** 129 hanya di VQE dan 4 hanya di Production: `document_records_tenant_document_number_uq`, `guardian_user_accounts_tenant_id_user_id_key`, `library_books_isbn_uq`, dan `students_tenant_name_idx`. Indeks yang hanya di Production perlu dicocokkan dengan consumer dan constraint sebelum dipertahankan atau dihapus.
- **Policy RLS:** kelima policy Production yang memiliki nama pasangan berbeda pada ekspresi `USING`; VQE juga memiliki policy `tahfidz_student_ayah_progress_owner_all`. Kedua environment mengaktifkan FORCE RLS pada semua tabel public, tetapi angka itu tidak membuktikan policy memiliki semantik sama.
- **Trigger:** 16 trigger non-internal hanya ada di VQE. Definisi `finance_expenses_link_category` berbeda pada tabel bersama.
- **Fungsi/RPC:** PTSAS memiliki 7 signature yang tidak ada di VQE; VQE memiliki 65 signature yang tidak ada di PTSAS. Pada 87 signature bersama, fingerprint definisi/config/izin berbeda. Dalam perbandingan ini, 12 memiliki konfigurasi fungsi berbeda dan satu berbeda pada hak `EXECUTE` service_role. Ini perlu dipetakan terhadap seluruh route dan consumer sebelum fungsi lama diganti atau dicabut.
- **Privilege tabel:** hanya ditemukan satu perbedaan pada matriks `anon`, `authenticated`, dan `service_role` untuk SELECT/INSERT/UPDATE/DELETE. `service_role` memiliki SELECT pada `public.ppdb_onboarding_events` di VQE, tetapi tidak di PTSAS. Dampaknya pada alur audit PPDB belum diuji terhadap deployment Production.

Empat fungsi helper yang hanya ada di PTSAS (`current_app_role()`, `current_tenant_id()`, `has_module_access(text)`, dan `is_tenant_admin()`) berstatus SECURITY DEFINER, dapat dieksekusi oleh `authenticated`, tidak oleh `anon`, dan mematok `search_path=pg_catalog, public`. Helper ini mungkin menopang policy atau consumer lama. Jangan menghapus atau mencabut akses sebelum dependensi RLS dan API ditelusuri.

## Ledger migrasi

Pembacaan daftar migration dan file source pada branch PR #320:

- Source PR: **177** file migration.
- VQE: **177/177** versi dan nama sama dengan source.
- PTSAS: **100** versi; **77 versi source belum ada** berdasarkan nomor versi. Tidak ada versi ledger PTSAS di luar set source.
- Tiga versi yang ada di ledger Production tidak mengembalikan nama: `20261205000000`, `20261206000000`, dan `20270118000000`. Versi-versi tersebut cocok dengan file source berdasarkan versinya, tetapi nama ledger tetap perlu dicatat/direkonsiliasi.

Perbandingan ledger tidak membuktikan bahwa DDL Production identik dengan migration source atau bahwa semua migration dapat diterapkan dalam urutan linear tanpa dampak pada data.

## Metode dan batas bukti

Metadata dikumpulkan dengan query SELECT pada `pg_class`, `pg_attribute`, `pg_constraint`, `pg_indexes`, `pg_policies`, `pg_trigger`, `pg_proc`, dan hak akses efektif untuk tiga role. Fungsi hanya dibandingkan melalui signature, konfigurasi, hak akses, dan fingerprint definisi; isi tabel aplikasi tidak dibaca. Inventaris ini tidak menilai data yang melanggar constraint baru, definisi extension, konfigurasi Auth/Storage, flag deployment, atau seluruh jalur aplikasi.

## Rekomendasi

1. Jangan menjalankan `db push` massal, mengubah ledger, atau menerapkan migration ke PTSAS hanya untuk menyamakan jumlah.
2. Kelompokkan 77 versi yang belum tercatat menurut DDL, data/seed, trigger, policy, fungsi, dan akses; hubungkan tiap file ke dependensi dan perubahan katalog di atas.
3. Untuk perubahan pada tabel yang sudah ada, periksa kompatibilitas baris Production terhadap constraint baru dan dampak pada consumer. Pertahankan fungsi dan tabel yang masih dipakai sampai migrasi pengganti serta alur transisi dibuktikan.
4. Rekonsiliasi dan tinjau policy/privilege RLS dan fungsi SECURITY DEFINER secara eksplisit; jangan menyalin hasil staging secara buta.
5. Sebelum promosi, gunakan backup Production yang dapat dipulihkan dan rehearsal pada salinan yang representatif. Setelah rehearsal, terapkan batch migration yang sudah disetujui dan verifikasi katalog serta smoke test per modul.
6. Pertahankan flag fail-closed sampai tabel, RPC/API, role/tenant, dan alur baca-simpan-baca diuji pada build yang sama.

Laporan ini tidak menyatakan Production siap cutover. Batas gerbang rilis dan riwayat validasi ada di [COMMERCIAL_READINESS.md](../00_PRODUCT/COMMERCIAL_READINESS.md) dan [gap ledger Production–source](PTSAS_PRODUCTION_MIGRATION_SOURCE_GAP_2026-12-11.md).

**Kesimpulan operasional:** VQE lulus pencocokan ledger, tetapi PTSAS berbeda secara material pada schema dan function contract. Tahap aman berikutnya adalah rekonsiliasi terarah serta rehearsal pemulihan, bukan migrasi langsung.


## Supabase Advisor baca-saja — 13 Desember 2026

Hasil security dan performance Advisor pada hari audit:

- **PTSAS security:** satu warning trigger `public.erp4_ppdb_update_updated_at_column` dengan search_path yang dapat berubah; empat helper SECURITY DEFINER lama dapat dipanggil `authenticated` (tidak `anon`); dan proteksi kata sandi bocor Supabase Auth nonaktif.
- **PTSAS performance:** dua policy RLS pada `profiles` dan `user_profiles` berulang mengevaluasi fungsi auth per baris; satu indeks duplikat pada `public.document_records`.
- **VQE:** proteksi kata sandi bocor juga nonaktif. Advisor tidak melaporkan warning mutable search_path, helper SECURITY DEFINER yang sama, atau indeks duplikat tersebut pada VQE.
- Migration source `20270209000000_harden_ppdb_trigger_search_path` dan `20270227000000_remove_redundant_document_number_index` tercatat sudah ada di VQE tetapi belum pada ledger PTSAS. Ini memberi kandidat rekonsiliasi yang spesifik, bukan izin untuk menjalankannya sebelum DDL/data/dependensi serta rencana pemulihan ditinjau.
- Advisor menandai tabel tanpa policy sebagai INFO (157 PTSAS, 185 VQE). **Koreksi audit 14 Desember:** pemeriksaan privilege efektif menemukan `authenticated` memiliki SELECT terbatas oleh policy pada lima tabel yang sama di kedua environment: `candidate_documents`, `candidates`, `profiles`, `tenants`, dan `user_profiles`; `anon` tidak memiliki SELECT. Semua 162 PTSAS dan 191 VQE tables mengaktifkan RLS serta FORCE RLS. Tabel tanpa policy tidak terbuka ke `authenticated`/`anon`, tetapi role server `service_role` memiliki SELECT pada 157/162 tabel PTSAS dan 184/191 VQE; karena role tersebut istimewa dan melewati RLS, setiap API server harus membatasi tenant/aktor sendiri. Kesimpulan lama pada audit 13 Desember bahwa `authenticated` tidak memiliki privilege langsung terlalu luas. Jangan menambahkan policy generik.
- Advisor juga memberi INFO untuk foreign key tanpa indeks yang diduga menutup FK (269 PTSAS, 281 VQE) dan indeks yang belum terpakai (89 PTSAS, 91 VQE). Cocokkan dengan indeks komposit dan pola query/beban sebelum membuat atau menghapus indeks.

Tidak ada kelompok lint berlevel CRITICAL pada hasil yang diambil. Tidak ada perubahan Auth, grants, index, schema, data, atau deployment pada proyek mana pun. Auth password-protection memerlukan keputusan/konfigurasi terpisah; tidak diaktifkan otomatis di Production atau staging.
