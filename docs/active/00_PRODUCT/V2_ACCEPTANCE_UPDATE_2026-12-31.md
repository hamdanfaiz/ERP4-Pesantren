# Pembaruan verifikasi local, Hostinger, dan VQE — 31 Desember 2026

Pemeriksaan ini dilakukan sesudah source V2 digabung melalui PR #623 dan dokumentasi penerimaannya diperbarui melalui PR #634. Worktree bersih memakai `main` pada `678d78f8498be44ac4a54a9a0fa686b9ba023b7c`. Tidak ada perubahan pada PTSAS Production dan tidak ada migrasi yang diterapkan ke VQE.

## Hostinger staging

Domain `lightgreen-jay-425688.hostingersite.com` dapat dibaca melalui pemeriksaan HTTP tanpa login.

- `/health/live` mengembalikan `live` dan `/health/ready` mengembalikan `ready`.
- `/runtime-config.json` menunjukkan URL client ke proyek VQE `vqemuyzveuirlkvdggjd` dan flag client Accounting `true`. Flag client Konseling dan jadwal wawancara PPDB tidak berisi nilai. Endpoint publik ini tidak membuktikan flag server, sesi akun, izin, API transaksi, atau simpan-baca database.
- `/build-info.json` memberi source SHA-256 `e62915e10fddc5f34ad36c663b9ad6b84bb9732b24b7b8091e904cdadbc74979`, sama dengan source `main` lokal. Fingerprint komponen aplikasi (`ff5260bb51e1785a3eaa4a8af5a8b3c7a628c333b6888449bdc0881d4a108676`), migrasi (`3ae782290f315d271b417f5ba2370372a3ce0de9711642b50e83e29d08f68574`), dan konfigurasi (`cced40f51f3f3fcf2b0fcd450c755a253fb77c249469e713ad01899660a47655`) cocok dengan `main` lokal.
- Bagian lockfile berbeda: Hostinger `84956f8779ec0b1e429ff6adcad4d4e446f0716fe09e559e8e2e9065911d3265`, sedangkan source `main` lokal `ffc75d1e07ca1415eb4f0ec220b39aac3171c5720342cf0fd61f081028490483`. Source fingerprint utama tidak memasukkan lockfile; karena itu bukti cocoknya source aplikasi bukan bukti dependensi build identik.

`/health/live` hanya membuktikan proses merespons. `/health/ready` menjalankan pemeriksaan read-only terhadap `profiles` melalui `checkIdentityStoreReady` di `src/server/identityStore.ts`; ini membuktikan koneksi identity store dan tabel profil tersedia, tetapi tidak memeriksa ledger atau schema semua modul. Hasil hosting membuktikan source aplikasi/migrasi/konfigurasi cocok dengan `main`, tetapi belum membuktikan alur login atau seluruh modul bekerja pada schema VQE.

## Build local `main`

Pada checkout `main` bersih di `678d78f`:

- `npm ci` selesai: 669 paket diaudit, 0 kerentanan.
- `npm run lint` lulus.
- `npm run build` lulus.
- `node scripts/test-build-source-fingerprint.mjs` lulus.
- `node scripts/test-production-runtime.mjs` lulus: server production lokal mulai, frontend terlayani, build cocok dengan checkout, artefak server tidak terbuka ke publik, dan API terlindungi menolak request tanpa autentikasi.
- `npm run test:migration-preflight` dan `npm run test:ptsas-migration-inventory` lulus sebagai pemeriksaan statis.
- `npm run test:ptsas-data-migrations` tidak dijalankan karena memerlukan endpoint PostgreSQL Supabase lokal yang dinyatakan eksplisit, sedangkan checkout ini tidak dikonfigurasi dengan endpoint tersebut. Tidak ada koneksi database yang dicoba.

Build memperingatkan komentar anotasi dependency Zod dan chunk React PDF sekitar 1,46 MB. Peringatan tersebut tidak menggagalkan build.

## Selisih ledger VQE

Pembacaan MCP Supabase staging bersifat baca-saja dan mengembalikan 283 migrasi; versi terakhir yang tercatat `20270730000000_accounting_fixed_asset_reconciliation`. Source `main` memiliki 341 file migrasi, sampai `20270925000000_communication_ticket_assignment`. Sebanyak **58 versi source belum tercatat** di VQE, mulai `20270731000000_document_letter_versions` dan berakhir `20270925000000_communication_ticket_assignment`.

CI setelah PR #623 membuktikan replay migrasi serta pengujian database pada Supabase lokal terisolasi. Itu bukan bukti replay 58 versi tersebut di VQE. Health endpoint hosting juga tidak memeriksa ledger migrasi. Sebelum mengklaim alur backend lengkap pada Hostinger, ledger dan dependensi migrasi harus direkonsiliasi lalu UAT modul yang terdampak perlu dijalankan. Tidak ada migrasi VQE atau Production yang dijalankan dalam pemeriksaan ini.

## Status penerimaan

Register tetap **29/29 area lulus pengembangan** dan **0/29 penerimaan lembaga**. Pemeriksaan hari ini memperkuat bukti build local dan source hosting, tetapi tidak mengubah penerimaan lembaga: belum ada UAT login lintas role/tenant, transaksi modul, laporan berbasis ledger VQE, atau validasi hasil cetak pada perangkat tujuan.

