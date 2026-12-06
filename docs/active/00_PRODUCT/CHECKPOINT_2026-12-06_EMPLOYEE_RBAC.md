# Checkpoint — 6 Desember 2026: RBAC Pegawai dan verifikasi rilis

## Posisi source

- Repo resmi tetap `hamdanfaiz/ERP4-Pesantren`, branch deploy utama `main`.
- PR #320 masih **open/draft**; commit RBAC Pegawai `1574a7e3f911a071facb5b9c2259a7294399dce4` sudah dipush ke branch `codex/rbac-screen-field-20261128`; head dokumentasi setelahnya `7967e2e16032d7a67e653a4fa8b809fdf98d6021`. CI run `47605657910` menemukan sintaks fungsi Laundry pada migration, sebelum pgTAP berjalan. Perbaikan telah dibuat lokal dan menunggu push/replay ulang.
- PR #319 masih **open** pada `4899d028cbe634b9ef0bbe85d056671082a05939`; halaman commit yang dibuka hanya menampilkan perubahan kode dan tidak memerlukan tindakan manual.
- Checkout lokal untuk pekerjaan Pegawai berada di `erp4-employee-role-20261206`. Preview PR #320 belum diperbarui ke commit `1574a7e`; tunggu Hostinger menayangkan hash baru sebelum UAT.
- Jangan memasukkan `.supabase-cli-home/` atau file `.env` ke commit. `.supabase-cli-home/` adalah keadaan lokal alat, bukan bagian produk.

## Perubahan lokal yang sedang ditinjau

- Menambahkan role `Pegawai` dengan akses awal kosong. Admin dapat memberi hanya modul HRIS, Koperasi, Laundry, atau Donasi/Wakaf, lalu mengatur tab, tindakan, dan kelompok data yang diizinkan per akun.
- Menegakkan batas modul pada API server dan helper database. Modul Finance dan Settings tetap tertutup untuk role Pegawai walaupun ada permission yang tidak valid.
- Mempertahankan batas `SuperAdmin` untuk modul platform `settings`; perbaikan ini menghilangkan penolakan eskalasi palsu pada pemeriksaan role.
- Menambahkan migrasi baru `20270410000000_pegawai_operational_rbac.sql` dan pgTAP `pegawai_operational_rbac.test.sql` berisi 20 assertion. Keduanya masih lokal dan belum diterapkan ke VQE maupun Production.

## Verifikasi yang sudah dilakukan

- **76/76 tes lokal/unit** lulus, tidak termasuk tes `test:db*` dan tes API terikat target yang dijelaskan di bawah.
- `npm run lint`, `npm run build`, `test:migration-preflight`, `test:rbac-permissions`, `test:ci-coverage` (86/86 skrip package tercakup workflow Supabase DB), dan `test:supabase-runtime-no-firebase` lulus sebelum commit `1574a7e`.
- Guard runtime memeriksa 193 modul aktif, 275 file source tanpa impor paket Firebase, tanpa dependency Firebase, dan 26 route Supabase; route migrasi legacy tertutup serta kebijakan penyimpanan browser lulus. Ini memverifikasi jalur runtime source, bukan seluruh konfigurasi cloud atau penghapusan referensi historis dari dokumentasi.
- Empat tes API ber-fixture sintetis pada VQE lulus: Dokumen Digital, Finance Storage, Library Storage, dan Tahfidz Runtime. Skrip menyelesaikan pembersihan fixture. Tes `test:api:auth-tenant` berhenti sebelum membuat fixture karena hanya mendukung Supabase lokal dan CLI/Docker lokal tidak tersedia.
- Build berhasil, dengan peringatan dependency Zod dan chunk PDF sekitar 1,46 MB melewati ambang 500 KB.
- Migrasi kini memiliki 22 assertion pgTAP (`plan(22)`), termasuk guard Laundry menolak Pegawai tanpa grant dan menerima grant eksplisit. **pgTAP belum lulus** karena CI sebelumnya berhenti saat parse migration; perbaikan syntax lokal telah lolos preflight statis dan menunggu replay CI berikutnya.

## Staging dan Production

- VQE staging saat ini mencatat 171 migrasi sampai `20270409000000`; source GitHub pada PR #320 cocok 171/171. Migrasi lokal `20270410000000` belum diterapkan.
- Snapshot Production baca-saja 6 Desember mencatat 100 entri ledger, 71 versi source yang belum tercatat, serta 3 versi ledger tanpa nama. Snapshot itu membandingkan metadata katalog; kesetaraan DDL penuh dan prosedur backup/restore Production belum dibuktikan.
- Katalog terakhir menemukan 188 tabel/partisi publik pada VQE dan 162 pada PTSAS. Seluruh objek yang dihitung mengaktifkan RLS/FORCE RLS, tetapi ini tidak membuktikan kesetaraan fungsi, policy, trigger, indeks, constraint, route, atau Storage.
- Tidak ada migrasi, data aplikasi, Auth, Storage, feature flag, konfigurasi, atau deployment Production yang diubah. Jangan promosikan seluruh selisih migration ledger dengan `db push`.
- PR #319 belum punya deployment preview Hostinger yang dapat diuji; UAT reset password tetap tertunda. UAT lintas role/tenant, termasuk Pegawai baru dan penolakan API untuk semua permission turunan, belum lengkap.

## Persentase progress

- Kematangan source/runtime: **sekitar 85%**.
- Handoff, UAT, dan kesiapan cutover Go Live: **sekitar 55%** (estimasi konservatif berbobot yang sudah dipakai di `COMMERCIAL_READINESS.md`, bukan hitungan fitur lulus).
- Source/runtime Supabase-only sudah lolos guard statis. Produk **belum siap Go Live** karena UAT kandidat terbaru, replay pgTAP, rekonsiliasi skema/migrasi Production, dan bukti restore belum lengkap.

## Langkah lanjut

1. Push perbaikan syntax Laundry, lalu tunggu CI database dan pgTAP mengulang seluruh replay; jangan sertakan `.supabase-cli-home/` dalam commit apa pun.
2. Tunggu preview Hostinger menyajikan hash `1574a7e`, lalu jalankan UAT role Pegawai untuk empat modul serta penolakan akses endpoint.
3. Setelah CI dan code review migrasi lulus, lakukan rehearsal/aplikasi migrasi di VQE staging saja, lalu verifikasi ledger dan UAT simpan-baca.
4. Selesaikan preview/UAT PR #319.
5. Sebelum Production: rekonsiliasi DDL dan ledger, urutan dependensi, serta bukti backup dan restore. Tidak ada promosi Production sebelum gate tersebut terpenuhi.
