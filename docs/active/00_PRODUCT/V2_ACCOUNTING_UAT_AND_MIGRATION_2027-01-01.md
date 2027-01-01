# Verifikasi migrasi dan UAT Accounting V2 — 1 Januari 2027

## Hasil

- Migrasi source: **341/341** versi tercatat pada VQE dan PTSAS; tidak ada versi source yang tertinggal.
- VQE staging: semua versi dan nama migrasi cocok dengan file source.
- PTSAS: semua versi cocok dengan source. Tiga baris lama tidak memiliki nama ledger (`20261205000000`, `20261206000000`, `20270118000000`); tidak ada migrasi yang tertinggal. Metadata nama tidak diperbaiki karena tidak menghalangi status versi atau runtime.
- UAT Accounting sintetis lulus pada server lokal mode production dan preview Hostinger VQE. API UAT juga lulus.

## Cakupan UAT sintetis

Runner `scripts/uat-accounting-vqe.mjs` membuat tenant terpisah dan pengguna pembuat, pemeriksa, serta pengguna tenant lain. Skenario memeriksa penolakan akses, posting dan pembalikan jurnal, dimensi, pajak, dana terbatas, pengeluaran, persediaan sarana, koperasi, sumber transaksi, dan laporan. Browser menjalankan ruang kerja Accounting serta perbandingan laporan dan mengunduh PDF/Excel sintetis untuk memastikan format berkas terbentuk.

Pengujian browser dijalankan dua kali terhadap aplikasi: server lokal dengan `NODE_ENV=production`, lalu Hostinger `lightgreen-jay-425688.hostingersite.com`. Runner memvalidasi URL dan flag Accounting VQE, fingerprint source/aplikasi/migrasi/konfigurasi, serta tab Accounting. Sidik lockfile Hostinger berbeda dari checkout lokal; runner mencatatnya sebagai peringatan karena Hostinger dapat menulis ulang metadata instalasi. Kesesuaian instalasi Hostinger terhadap lockfile tetap belum dibuktikan.

Setelah skenario selesai, blok `finally` mematikan server lokal dan mengisolasi tenant sintetis serta akun uji: tenant/profil ditangguhkan dan pengguna Auth diblokir. Data uji tidak dicampur ke tenant operasional VQE. PTSAS tidak menerima data UAT ini dan tidak ada transaksi aplikasi Production yang dijalankan.

## Perbaikan runner

Runner sebelumnya meluncurkan Vite dalam mode development. Chrome kemudian mencatat penutupan WebSocket HMR sebagai exception, walaupun alur API sudah lulus. Runner kini memakai mode production yang sesuai dengan build yang diuji. Pemeriksaan exception browser juga mencantumkan pesan singkat pertama agar kegagalan berikutnya dapat ditelusuri.

## Batas hasil

- UAT ini adalah pengujian teknis sintetis, bukan penerimaan oleh akuntan atau lembaga.
- UAT pada Hostinger memakai VQE. Sesuai keputusan pemilik produk, skenario transaksi tidak digandakan di PTSAS; PTSAS diverifikasi melalui ledger migrasi baca-saja.
- Tiga nama ledger PTSAS tetap kosong secara historis; versi migrasinya cocok dan metadata tersebut tidak perlu ditulis ulang.
- Perbedaan fingerprint lockfile Hostinger/lokal masih perlu penjelasan jika keseragaman dependensi instalasi menjadi syarat rilis.

## Bukti

- Runner: `scripts/uat-accounting-vqe.mjs`, `scripts/accounting-browser-uat.mjs`.
- Ledger dan postflight migrasi: [VQE/PTSAS postflight](../06_DATABASE/VQE_PTSAS_MIGRATION_POSTFLIGHT_2027-01-01.md).
- Register goal dan audit navigasi: [V2 acceptance register](V2_ACCEPTANCE_REGISTER.md), [audit navigasi dan operasi](V2_NAVIGATION_AND_OPERATIONS_AUDIT_2027-01-01.md).
