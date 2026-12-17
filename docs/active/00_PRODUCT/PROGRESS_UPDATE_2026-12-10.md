# Status Kesiapan ERP4 Pesantren — 10 Desember 2026

Dokumen ini mencatat bukti kemajuan untuk tim backend. Persentase adalah perkiraan terpisah, bukan sertifikasi Go Live.

## Progress

- **Source/runtime: 86%**
- **UAT, handoff, dan cutover: 62%**
- Persentase tetap: CI berhasil, tetapi UAT pada build PR yang sama dan rekonsiliasi Production belum terbukti.

## Source, Firebase, dan CI

PR #320 tetap **open/draft** pada branch `codex/rbac-screen-field-20261128`. Kode pada head `5af178ae6d98a6b4aff9aed102f3f3847e256a1a` lulus CI run `48384182339` **3/3 job**. Head dokumentasi `0618ef0187b4c167f6e886e5a0ff1bfa2dc55632` juga lulus run `48387304069` **3/3 job**: instalasi NPM pelanggan; build frontend dan guard runtime Firebase; serta migrasi, API auth/tenant, pgTAP, Storage, dan backup/restore lokal terisolasi.

Pemeriksaan lokal pada worktree audit `0799ea2` lulus untuk `npm run lint`, `npm run build`, `test:supabase-runtime-no-firebase`, `test:rbac-permissions`, `test:api-route-auth-policy`, dan `test:auth-recovery-redirect`. Build masih menampilkan peringatan anotasi Zod upstream dan chunk `react-pdf.browser` sekitar 1,46 MB.

Runtime aktif lulus pemeriksaan graph: 194 modul aktif, 276 berkas source tanpa import paket Firebase, dependency Firebase tidak terpasang, helper kompatibilitas Firestore fail-closed tanpa jalur persistence, 26 route Supabase, dan 26 route migrasi lama tertutup. Ini membuktikan runtime aktif memakai Supabase. Penamaan/artefak historis masih ada pada repo; klaim bahwa semua teks/kode legacy telah dihapus belum terbukti.

Worktree audit memiliki perubahan lokal belum di-commit. HEAD lokal `0799ea2`; ref lokal `origin/pr-320-current` tertinggal dari head PR saat diperiksa. Perubahan lokal dipertahankan; jangan melakukan reset, checkout yang menimpa, atau push langsung dari checkout tersebut sebelum sinkronisasi dan review diff.

## Migrasi dan kondisi database

Perbandingan metadata baca-saja terhadap source head PR:

| Lingkungan | Ledger | Catatan |
|---|---:|---|
| VQE staging | 174 | Cocok 174/174 versi dan nama source sampai `20270412000000` |
| PTSAS Production | 100 | 74 versi source belum tercatat, 0 versi ledger ekstra, 0 nama non-kosong yang berbeda, 3 nama ledger kosong |

Ledger kosong pada Production berada di `20261205000000`, `20261206000000`, dan `20270118000000`. Perbedaan ledger saja tidak membuktikan DDL belum pernah diterapkan.

Rekonsiliasi katalog sebelumnya menunjukkan 162 tabel publik di Production dan 188 di VQE; 26 hanya ada di VQE dan 32 tabel bersama memiliki satu atau lebih perbedaan metadata. Semua tabel pada kedua proyek mengaktifkan RLS dan FORCE RLS, tetapi hal ini tidak membuktikan seluruh policy, routine, grant, atau API aman.

Pembacaan katalog Production tanggal 10 Desember mengonfirmasi sembilan prasyarat fungsi yang dibutuhkan guard RBAC belum tersedia: `private.has_module_access(text)`; lima fungsi Marketplace (`assert_marketplace_writer`, `manage_marketplace_product_pre_payload_guard`, `adjust_marketplace_stock_pre_payload_guard`, `create_marketplace_order_pre_payload_guard`, `transition_marketplace_order_pre_payload_guard`); `save_cbt_tenant_settings`; tanda tangan enam argumen `grade_lms_submission`; dan `upsert_alumni_tracer_response`. Dua trigger source untuk imutabilitas unit pada Finance juga tidak ditemukan pada katalog Production. Ini temuan katalog baca-saja, bukan perbandingan DDL penuh.

Jangan menjalankan `db push` massal hanya untuk menyamakan ledger. Tim backend perlu menyelesaikan perbandingan DDL aktual per objek, dependency/urutan migrasi, rehearsal dari baseline yang mewakili Production, serta bukti backup Production berhasil direstore sebelum perubahan Production.

## Staging dan UAT

Staging Hostinger `lightgreen-jay-425688.hostingersite.com` menyajikan branch `main`, commit `f07d362e`. Pada panel **Deployments → Open pull requests**, daftar saat ini kosong; panel meminta PR dibuka ke `main` untuk mendapat tautan preview. Karena itu domain preview PR #320 yang pernah tercatat tidak tersedia stabil saat ini. Staging utama tidak dialihkan dari `main`.

Komentar preview Hostinger lama menyajikan commit `06180532cc21e80767d16611f002642f0bcefd78`, yang tertinggal 54 commit dari head `0618ef` dan memiliki perubahan source aplikasi serta migrasi di antaranya. Hasil UAT pada preview lama tidak memvalidasi head PR saat ini. Panel **Open pull requests** Hostinger kosong saat diperiksa; UAT visual dan simpan-baca RBAC pada head PR belum dapat dinyatakan lulus.

Sebelas flag server dan delapan belas flag publik yang diaudit sebelumnya terdaftar aktif pada staging; flag bukan bukti bahwa setiap route atau alur modul berfungsi.

UAT role/RBAC yang belum terbukti pada head yang sama meliputi penyimpanan override Admin melalui UI, penyembunyian tab setelah izin dicabut, dan penolakan endpoint setelah override tersimpan. Pengujian API otomatis lulus, tetapi tidak menggantikan UAT antarmuka.

## Perubahan dan batas pemeriksaan pada sesi ini

- Pemeriksaan Supabase Production dan VQE hanya membaca ledger serta metadata katalog; tidak membaca baris data aplikasi.
- Panel Hostinger hanya diperiksa baca-saja.
- Tidak ada perubahan database Production/VQE, Auth, Storage, feature flag, atau deployment.
- Satu-satunya PR yang terdaftar terbuka di GitHub saat pencarian adalah PR #320.



## Pemeriksaan lanjutan — 10 Desember 2026

Pemeriksaan ini memperbarui konteks operasional yang belum tercakup di catatan sebelumnya.

- PR #320 masih **open/draft** dan mergeable, pada head `2933cc6c5ac54df8632013d39a02772b8d1dd490`. CI pada head ini menunjukkan workflow **Supabase database tests** sukses (run `48389531543`). Ini belum membuktikan UAT antarmuka pada build head yang sama.
- Pemeriksaan lokal pada worktree `0799ea2` lulus lint, build, pemeriksaan runtime Firebase, dan RBAC. Worktree itu tidak identik byte-per-byte dengan head PR, sehingga hasil lokal tidak diklaim sebagai pengujian head PR.
- Hostinger staging utama masih melayani branch `main`, commit `f07d362e`, di server berlokasi **Asia (Indonesia)**. Hostinger mencantumkan lokasi Mumbai dan Jerman sebagai lokasi yang mendukung PR preview Node.js; karena itu daftar PR preview kosong pada situs ini sesuai keterbatasan lokasi, bukan bukti fitur preview dimatikan. Tidak ada pengaturan hosting yang diubah.
- Ledger Supabase yang diperiksa baca-saja: VQE 174 versi sampai `20270412000000`; PTSAS Production 100 versi sampai `20270316000000`, dengan tiga nama migrasi kosong. Selisih ledger tidak membuktikan DDL Production belum diterapkan. Rekonsiliasi DDL penuh dan urutan migrasi tetap tugas tim backend sebelum cutover.
- Penasihat Production masih melaporkan: perlindungan sandi bocor Auth nonaktif, empat fungsi `SECURITY DEFINER` dapat dipanggil role authenticated, satu fungsi dengan search path yang dapat berubah, peringatan evaluasi RLS berulang, dan indeks duplikat. Ini temuan metadata untuk ditinjau; tidak ada perubahan konfigurasi atau database.
- Tidak ada perubahan pada Production, VQE, Auth, Storage, feature flags, atau deployment.
- **Progress tidak berubah:** source/runtime **86%**; UAT, handoff, dan cutover **62%**. Gate yang belum terpenuhi tetap UAT pada build PR yang sama serta rekonsiliasi dan rehearsal Production.

