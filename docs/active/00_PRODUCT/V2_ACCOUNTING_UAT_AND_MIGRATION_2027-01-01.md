# Verifikasi migrasi dan UAT Accounting V2 — 1 Januari 2027

## Hasil

- Migrasi source: **341/341** versi tercatat pada VQE dan PTSAS; tidak ada versi source yang tertinggal.
- VQE staging: semua versi dan nama migrasi cocok dengan file source.
- PTSAS: semua versi cocok dengan source. Tiga baris lama tidak memiliki nama ledger (`20261205000000`, `20261206000000`, `20270118000000`); tidak ada migrasi yang tertinggal. Metadata nama tidak diperbaiki karena tidak menghalangi status versi atau runtime.
- UAT Accounting sintetis lulus pada server lokal mode production dan preview Hostinger VQE. API UAT juga lulus.

## Cakupan UAT sintetis

Runner `scripts/uat-accounting-vqe.mjs` membuat tenant terpisah dan pengguna pembuat, pemeriksa, serta pengguna tenant lain. Skenario memeriksa penolakan akses, posting dan pembalikan jurnal, dimensi, pajak, dana terbatas, pengeluaran, persediaan sarana, koperasi, sumber transaksi, dan laporan. Browser menjalankan ruang kerja Accounting serta perbandingan laporan dan mengunduh PDF/Excel sintetis untuk memastikan format berkas terbentuk.

Pengujian browser dijalankan dua kali terhadap aplikasi: middleware Vite lokal dengan HMR dinonaktifkan, lalu Hostinger `lightgreen-jay-425688.hostingersite.com`. Runner memvalidasi URL dan flag Accounting VQE, fingerprint source/aplikasi/migrasi/konfigurasi, serta tab Accounting. Pemeriksaan lanjutan memakai NPM Hostinger 10.9.9 pada salinan disposable `package.json`, `package-lock.json`, dan `bun.lock`; perintah `npm install --package-lock-only` menghasilkan fingerprint Hostinger secara persis. Graph tetap berisi 669 paket yang sama, tanpa tambahan/penghapusan serta tanpa perubahan versi, resolved, atau integrity. Dengan demikian warning awal terbukti sebagai normalisasi lockfile NPM, bukan perbedaan dependency.

Setelah skenario selesai, blok `finally` mematikan server lokal dan mengisolasi tenant sintetis serta akun uji: tenant/profil ditangguhkan dan pengguna Auth diblokir. Data uji tidak dicampur ke tenant operasional VQE. PTSAS tidak menerima data UAT ini dan tidak ada transaksi aplikasi Production yang dijalankan.

## Perbaikan runner

Runner sebelumnya meluncurkan Vite dalam mode development dengan HMR aktif; Chrome mencatat penutupan WebSocket HMR sebagai exception, walaupun alur API sudah lulus. Runner kini mempertahankan middleware development agar CI lokal tetap menyajikan halaman sistem, tetapi menetapkan `DISABLE_HMR=true` sesuai konfigurasi Vite repository. Jika exception penutupan tetap dikeluarkan saat teardown, hanya pesan persis `Error: WebSocket closed without opened.` dari script Vite lokal `/@vite/client` yang diabaikan. Exception lain, sumber lain, dan respons API gagal tetap menggagalkan tes; pesan singkat serta URL sumber dicatat untuk diagnosis.

## Batas hasil

- UAT ini adalah pengujian teknis sintetis, bukan penerimaan oleh akuntan atau lembaga.
- UAT pada Hostinger memakai VQE. Sesuai keputusan pemilik produk, skenario transaksi tidak digandakan di PTSAS; PTSAS diverifikasi melalui ledger migrasi baca-saja.
- Tiga nama ledger PTSAS tetap kosong secara historis; versi migrasinya cocok dan metadata tersebut tidak perlu ditulis ulang.
- Fingerprint lockfile berbeda antara Hostinger dan checkout lokal karena Hostinger memakai NPM 10.9.9 untuk menormalisasi lock saat install. Reproduksi mengonfirmasi graph dan artefak paket tetap sama. Tidak ada perubahan lockfile source yang diperlukan.

## Bukti

- Runner: `scripts/uat-accounting-vqe.mjs`, `scripts/accounting-browser-uat.mjs`.
- Ledger dan postflight migrasi: [VQE/PTSAS postflight](../06_DATABASE/VQE_PTSAS_MIGRATION_POSTFLIGHT_2027-01-01.md).
- Register goal dan audit navigasi: [V2 acceptance register](V2_ACCEPTANCE_REGISTER.md), [audit navigasi dan operasi](V2_NAVIGATION_AND_OPERATIONS_AUDIT_2027-01-01.md).
