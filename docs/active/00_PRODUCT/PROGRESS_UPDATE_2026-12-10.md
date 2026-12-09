# Status Kesiapan ERP4 Pesantren — 10 Desember 2026

Dokumen ini mencatat kemajuan pemeriksaan teknis untuk tim backend. Persentase adalah perkiraan terpisah, bukan sertifikasi Go Live.

## Progress

- **Source/runtime: 86%**
- **UAT, handoff, dan cutover: 62%**
- Tidak ada kenaikan persentase pada pemeriksaan ini karena belum ada UAT pada build PR yang sama maupun rekonsiliasi Production yang lengkap.

## Source, Firebase, dan CI

PR #320 tetap **open/draft** pada head `7e6f958d8a91a0bcf552c27147f3d589e73e9240`. Tiga job CI pada head tersebut selesai sukses: pemasangan NPM pelanggan, migration/API auth/pgTAP, dan build frontend/Firebase runtime guard. PR belum digabung.

Pemeriksaan lokal pada worktree audit `0799ea2` lulus untuk `npm run lint`, `npm run build`, `test:supabase-runtime-no-firebase`, `test:rbac-permissions`, `test:api-route-auth-policy`, dan `test:auth-recovery-redirect`. Build masih menampilkan peringatan anotasi Zod upstream dan chunk `react-pdf.browser` sekitar 1,46 MB.

Runtime aktif lulus pemeriksaan graph: 194 modul aktif, 276 berkas source tanpa import paket Firebase, dependency Firebase tidak terpasang, helper Firestore kompatibilitas fail-closed tanpa jalur persistence, 26 route Supabase, dan 26 route migrasi lama ditutup. Ini membuktikan runtime aktif memakai Supabase; artefak/penamaan historis di repository masih ada dan tidak digunakan sebagai runtime.

Worktree audit memiliki perubahan lokal belum di-commit, 2 commit lokal di depan dan 16 di belakang ref PR. Perubahan lokal dipertahankan; jangan melakukan reset atau push langsung dari checkout tersebut sebelum sinkronisasi dan review diff.

## Migrasi dan kondisi database

Perbandingan metadata baca-saja terhadap source head PR:

| Lingkungan | Ledger | Catatan |
|---|---:|---|
| VQE staging | 174 | Cocok 174/174 versi dan nama source sampai `20270412000000` |
| PTSAS Production | 100 | 74 versi source belum tercatat, 0 versi ledger ekstra, 0 nama non-kosong yang berbeda, 3 nama ledger kosong |

Ledger kosong pada Production berada di `20261205000000`, `20261206000000`, dan `20270118000000`. Perbedaan ledger saja tidak membuktikan DDL belum pernah diterapkan.

Rekonsiliasi katalog sebelumnya menunjukkan 162 tabel publik di Production dan 188 di VQE; 26 hanya ada di VQE dan 32 tabel bersama memiliki satu atau lebih perbedaan metadata. Semua tabel pada kedua proyek mengaktifkan RLS dan FORCE RLS, tetapi hal ini tidak membuktikan seluruh policy, routine, grant, atau API aman.

Pembacaan katalog Production tanggal 10 Desember mengonfirmasi 9 prasyarat/helper yang dibutuhkan guard RBAC belum tersedia: `private.has_module_access(text)`; lima fungsi Marketplace (`assert_marketplace_writer`, `manage_marketplace_product_pre_payload_guard`, `adjust_marketplace_stock_pre_payload_guard`, `create_marketplace_order_pre_payload_guard`, `transition_marketplace_order_pre_payload_guard`); `save_cbt_tenant_settings`; tanda tangan enam argumen `grade_lms_submission`; dan `upsert_alumni_tracer_response`. Migration guard RBAC tidak boleh dipromosikan langsung sebelum dependency ini dicocokkan.

Pada Finance, katalog Production tidak menunjukkan trigger source `finance_expenses_unit_immutable` dan `finance_ledger_unit_immutable` dari migration `20270131000000_finance_legacy_unit_assignment.sql`. Jangan mengganti atau membangun ulang `finance_ledger`; validasi perlakuan transaksi lama dan pemetaan unit pada salinan pemulihan lebih dahulu.

Jangan menjalankan `db push` massal hanya untuk menyamakan ledger. Tim backend perlu menyelesaikan perbandingan DDL aktual per objek, dependency/order migration, rehearsal dari baseline yang mewakili Production, dan bukti backup yang berhasil direstore sebelum perubahan Production.

## Staging dan UAT

Staging Hostinger terakhir menyajikan `main` pada commit `f07d362e`, bukan head PR #320. Sebelas flag server yang diaudit dan delapan belas flag publik terdaftar aktif; flag bukan bukti bahwa seluruh route atau skenario modul berfungsi. Preview PR #320 belum tersedia stabil, sehingga UAT UI dan simpan-baca pada head PR belum dapat dinyatakan lulus.

UAT role/RBAC yang belum terbukti pada head yang sama meliputi penyimpanan override admin melalui UI, penyembunyian tab setelah izin dicabut, dan penolakan endpoint setelah override disimpan. Pengujian API otomatis lulus, tetapi tidak menggantikan UAT antarmuka.

## Perubahan pada sesi ini

- Pemeriksaan database dan GitHub hanya membaca metadata/katalog serta status CI; tidak membaca baris data aplikasi.
- Tidak ada perubahan Production/VQE, Auth, Storage, ledger migrasi, feature flag, atau deployment.
- Dokumen ini ditambahkan pada branch PR #320 agar tim backend dapat meninjau status beserta gerbang yang masih terbuka.
