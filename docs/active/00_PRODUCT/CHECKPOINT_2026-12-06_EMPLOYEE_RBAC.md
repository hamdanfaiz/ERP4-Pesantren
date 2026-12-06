# Checkpoint — 6 Desember 2026: RBAC Pegawai dan kesiapan rilis

## Posisi saat ini

- Repo resmi: `hamdanfaiz/ERP4-Pesantren`. PR #320 masih **open/draft** pada branch `codex/rbac-screen-field-20261128`. Kode PR tersinkron pada `9252443a6ede3c4b7f9f95d5035701a58039c2d5`; pembaruan setelah sinkronisasi itu hanya mengubah dokumentasi status.
- CI PR #320 run `47629770286` pada head terbaru **lulus 3/3 job**: replay migrasi/API auth/pgTAP pada Supabase lokal terisolasi, build dan Firebase guard, serta instalasi NPM. Tes API lintas modul, Storage, dan backup/restore lokal juga lulus; database staging dan Production tidak diubah.
- PR #319 sudah digabung pada commit `f07d362e7989b3278661c4094688fe62b6458200`; pemilik menyatakan berhasil mengganti sandi dan masuk kembali.
- Checkout kerja lokal: `erp4-employee-role-20261206`, commit lokal `db01edf`. Jangan masukkan `.supabase-cli-home/` atau file `.env` ke Git.
- UAT UI Pegawai pada preview yang menyajikan head terbaru belum terverifikasi. Belum ada akun atau fixture Pegawai baru yang dibuat dalam checkpoint ini.

## Perubahan RBAC Pegawai

- Role Pegawai mulai dengan akses kosong. Modul HRIS, Koperasi, Laundry, dan Donasi/Wakaf hanya bisa diberikan secara eksplisit; tab, tindakan, serta kelompok data juga dibatasi per akun.
- Batas ditegakkan di UI, API, helper RLS, dan fungsi mutasi. Finance dan Settings tetap di luar batas Pegawai. Perilaku Admin dipertahankan.
- Migrasi `20270410000000_pegawai_operational_rbac.sql` memiliki 24 assertion pgTAP. Perbaikan terakhir menyederhanakan pemeriksaan JSONB HRIS agar PostgreSQL dapat mem-parse guard; Admin tetap menerima pesan lama dan Pegawai tanpa grant tetap ditolak.
- Fungsi guard di schema `public` yang diverifikasi tidak dapat dieksekusi langsung oleh `anon` atau `authenticated`. Helper RLS di schema `private` memakai fixed `search_path`, dapat digunakan oleh `authenticated`, dan tidak oleh `anon`.

## Verifikasi VQE staging

- Target telah dicocokkan sebelum perubahan: ref `vqemuyzveuirlkvdggjd`, pooler `aws-0-ap-northeast-1.pooler.supabase.com`.
- Dry-run CLI 2.122.0 menunjukkan tepat satu migration yang akan diterapkan. Setelah itu `db push --skip-vault` menerapkan migration yang sama; tidak mengubah Vault secrets.
- Ledger baca-saja kini berisi **172 versi** dan cocok 172/172 dengan file source, terakhir `20270410000000`; role constraint `public.profiles` juga menerima `pegawai`.
- Tidak ada data, Auth, Storage, feature flag, atau Production yang diubah. Tidak ada fixture sintetis baru dibuat.

## Tes yang lulus

- CI run `47608862830`: seluruh job selesai sukses, termasuk replay baseline, database tests/pgTAP, build frontend dan Docker, Firebase runtime guard, serta install NPM.
- Tes lokal: `test:migration-preflight`, `test:rbac-permissions`, `test:ci-coverage`, `test:hris-shift-scheduling`, `test:hris-job-title-catalog`, `test:supabase-runtime-no-firebase`, dan `test:api-route-auth-policy`.
- Guard Supabase-only: 193 modul aktif, 275 file source tanpa impor Firebase, 26 route Supabase, tanpa dependency Firebase, dan tidak ada penulisan `localStorage` aktif.
- Perintah test API tenant penuh hanya mendukung Supabase lokal, bukan VQE; test tersebut tidak dijalankan terhadap data staging.

## Production dan kesiapan

- PTSAS Production **tidak disentuh**. Snapshot baca-saja terakhir menunjukkan ledger 100 entri, 97 pasangan cocok, 72 versi source yang belum tercatat, dan 3 versi tanpa nama; kesetaraan DDL penuh dan bukti backup/restore belum tersedia.
- Pemilik memeriksa hPanel dan mengonfirmasi staging utama berada di `main`, commit `f07d362`; ini tidak memuat perubahan PR #320. Preview PR dikelola di dashboard website Node.js yang sama → **Deployments → Open pull requests**, bukan sebagai website terpisah. Hostinger bot masih menunjukkan preview commit `0618053`, sementara PR head `a2f3960`; domain preview terakhir gagal dengan `ERR_HTTP2_PROTOCOL_ERROR`. UAT UI Pegawai belum terverifikasi. Computer-use runtime gagal diinisialisasi (`failed to write kernel assets: The system cannot find the path specified. (os error 3)`), jadi belum ada pengaturan hosting yang diubah.
- Progress estimasi berbobot: **source/runtime sekitar 85%**; **UAT, handoff, dan kesiapan cutover sekitar 60%**. Ini bukan persentase jumlah fitur dan bukan klaim siap go-live.
- Produk belum dinyatakan siap Go Live.

## Langkah berikutnya

1. Pada dashboard Node.js staging, buka **Deployments → Open pull requests** dan periksa build/log/link preview PR #320; perbaiki preview yang belum menyajikan head terbaru, tanpa mengganti branch staging `main`.
2. Setelah preview pulih, UAT sebagai Pegawai untuk akses kosong, grant HRIS/operasional, penolakan Finance/Settings, dan batas API.
3. Lanjutkan audit interaksi role/tenant dan simpan-baca seluruh modul.
4. Rekonsiliasi DDL dan ledger PTSAS, urutan migrasi, serta bukti backup/restore sebelum perubahan Production. Jangan memakai `db push` terhadap Production sampai semua prasyarat itu terbukti.
5. Tinjau perubahan lokal yang belum di-commit pada worktree RBAC (`scripts/test-api-auth-tenant.mjs`) dan snapshot ledger sebelum membersihkan atau mendorongnya.

