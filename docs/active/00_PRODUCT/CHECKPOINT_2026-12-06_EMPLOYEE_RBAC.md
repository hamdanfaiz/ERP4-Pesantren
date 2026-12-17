# Checkpoint — 6 Desember 2026: RBAC Pegawai dan kesiapan rilis

## Posisi saat ini

- Repo resmi: `hamdanfaiz/ERP4-Pesantren`. Satu-satunya PR terbuka yang terdaftar saat diperiksa adalah PR #320, masih **open/draft**, branch `codex/rbac-screen-field-20261128`. Kode RBAC terbaru ada di commit `c1d6f1ef7750086ed0b147b6c2bca15f9edcf403`, dengan base `main` di `f07d362e7989b3278661c4094688fe62b6458200`.
- CI run `47634599254` pada kode tersebut lulus **3/3 job**: build frontend dan Firebase bundle guard; instalasi paket dari lockfile; serta rehearsal migrasi, API auth/tenant, pgTAP, Storage, dan backup-restore pada Supabase lokal terisolasi.
- PR #319 sudah digabung ke `main` pada `f07d362e7989b3278661c4094688fe62b6458200`. Pemilik mengonfirmasi staging Hostinger berada pada branch `main`, commit `f07d362`.
- Komentar Hostinger pada PR #320 masih menunjuk ke preview `modular-mistyrose-heron-40.hostingersite.com` dengan commit tersaji `0618053`; pemilik melaporkan domain menghasilkan `ERR_HTTP2_PROTOCOL_ERROR` dan entri PR tidak ditemukan di hPanel. UAT UI pada head PR terbaru belum terkonfirmasi.
- Supabase Preview tidak dijalankan karena branch PR tidak tertaut ke Supabase Branch.
- Worktree lokal `erp4-employee-role-20261206` berada di commit `db01edf` dan memiliki perubahan lokal pada dokumen checkpoint serta direktori tak terlacak `.supabase-cli-home/`. Pertahankan; jangan reset, hapus, atau commit direktori itu maupun file `.env`.
- Computer-use gagal dimulai dengan `failed to write kernel assets: The system cannot find the path specified. (os error 3)`; tidak ada pengaturan Hostinger yang diubah.

## Perubahan RBAC Pegawai

- Role Pegawai mulai tanpa akses. Admin dapat memberikan akses eksplisit ke HRIS, Koperasi, Laundry, dan Donasi/Wakaf, lalu membatasi tab, tindakan, serta kelompok data per akun.
- Batas akses ditegakkan pada UI, API, helper RLS, dan fungsi mutasi. Finance dan Settings tetap di luar cakupan Pegawai; baseline role lain tetap berlaku.
- Perbaikan di `src/rbac.ts` menormalisasi override granular berdasarkan daftar izin yang valid dan batas role, bukan akses efektif bawaan. Ini memastikan grant HRIS yang sah tidak dibuang saat role Pegawai belum memiliki akses modul bawaan. Penolakan eksplisit yang valid juga dipertahankan.
- `server.ts` memakai helper tersebut pada normalisasi izin; tes kebijakan mencakup grant Pegawai serta penolakan eksplisit Ustadz.

## Verifikasi VQE staging dan Production

- VQE staging (`vqemuyzveuirlkvdggjd`) memiliki 172/172 pasangan versi/nama migration yang cocok dengan source pada snapshot baca-saja. Migration `20270410000000_pegawai_operational_rbac` diterapkan hanya di VQE setelah dry-run; ledger dan role constraint diverifikasi.
- Snapshot Production PTSAS (`ptsasgdvgrbdtgyqieie`) menunjukkan 100 entri ledger: 97 pasangan cocok, 72 versi source belum tercatat, dan 3 entri tanpa nama. Snapshot ledger tidak membuktikan kesetaraan DDL.
- PTSAS Production tidak diubah. Perbandingan DDL penuh, urutan dependensi migrasi, serta bukti backup dan restore Production masih perlu dituntaskan tim backend sebelum migrasi Production.
- Rehearsal backup-restore yang lulus di CI hanya membuktikan alur lokal terisolasi, bukan pemulihan backup Production.

## UAT yang belum selesai

1. Pulihkan preview PR #320 agar menyajikan commit terbaru tanpa mengganti staging utama dari `main`.
2. Uji sebagai Pegawai: akses awal kosong; grant yang dipilih untuk HRIS/Koperasi/Laundry/Donasi; batas Finance/Settings; tab, tindakan, data; penolakan API; dan simpan-baca override.
3. Lanjutkan UAT lintas role, tenant, relasi, serta alur simpan-baca modul. CI dan audit source tidak menggantikan UAT antarmuka.
4. Tutup gate Production setelah rekonsiliasi DDL/ledger, urutan migrasi, dan bukti backup/restore diverifikasi. Jangan menjalankan `db push` ke PTSAS hanya berdasarkan snapshot ledger.

## Progress

- Source/runtime: sekitar **85%**.
- UAT, handoff, dan kesiapan cutover: sekitar **60%**.
- Produk **belum dinyatakan siap Go Live**.

Catatan Hostinger: dokumentasi resminya menyebut preview otomatis tersedia untuk aplikasi Node.js yang terhubung langsung ke GitHub; preview terlihat di **Deployments → Open pull requests**. Hostinger menyebut ketersediaannya pada pusat data Mumbai dan Jerman. Lokasi pusat data dan status fitur untuk situs ini belum terverifikasi.