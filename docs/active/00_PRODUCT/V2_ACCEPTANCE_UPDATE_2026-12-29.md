# Pembaruan penerimaan Goal V2 — 29 Desember 2026

## Cakupan dan sumber bukti

Workflow CI yang dicatat pada snapshot sebelumnya berjalan pada head PR #623 `01dd6eda45e09c74c181d58795776fdc71cb59f8` di branch `codex/v2-confidential-counseling-20261224`. Perubahan source dan migration di dalam run CI memakai Supabase lokal yang terisolasi dengan fixture sintetis. Tidak ada database VQE atau PTSAS, data aplikasi, feature flag, atau deployment yang diubah.

- [Supabase database tests — run 52235192319](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52235192319): semua job NPM, migrasi/API/pgTAP, dan frontend/build selesai sukses.
- [Synthetic ledger replay diagnostic — run 52235192329](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52235192329): replay sumber, rehearsal katalog, urutan migrasi terpin, backup/restore sintetis, dan suite database setelah simulasi drift selesai sukses. Ini bukan pemeriksaan DDL atau pemulihan Production.

## Area 13 — Perpustakaan: lulus gerbang pengembangan

`scripts/test-library-finance-uat-http.mjs` memeriksa katalog dan sirkulasi pinjam-kembali, retry, serta isolasi tenant. UAT denda memeriksa kebijakan nonaktif secara default; penyimpanan dan pembacaan konfigurasi berversi; role yang tidak berhak ditolak; masa tenggang, tarif harian dan batas maksimum; serta penilaian denda ketika koleksi terlambat dikembalikan.

Alur pengelolaan denda membuktikan nilai penilaian dibekukan, role Ustadz tidak menerima rincian nominal, pembebasan tersimpan dan idempoten sebelum tagihan diterbitkan, dan penerbitan membuat tagihan standar tanpa mencatat pembayaran atau jurnal otomatis. Penyelesaian melalui alur Finance yang sudah ada kemudian memposting satu entri ledger, termasuk saat request diulang. Fixture tenant lain tidak dapat membaca penilaian. Uji Storage privat dan replay migration ikut lulus pada run CI yang sama.

Ini memenuhi gerbang pengembangan. Tarif, data dan kebijakan aktual milik lembaga, UAT pada VQE/Hostinger, serta persetujuan petugas tetap terbuka. Status ini tidak menyatakan modul sudah diterima untuk pemakaian lembaga.

## Area 28 — Analitik dan AI: tetap parsial

UAT sintetis terbaru membandingkan snapshot dashboard terhadap fixture terukur: jumlah PPDB dan status seleksi, pendapatan ledger terposting, serta data tenant pembanding. Lima tampilan analitik mengembalikan sumber agregat yang diharapkan. Tes memeriksa pembatasan role, tab, field dan ekspor, serta simpan-baca preferensi susunan widget untuk beberapa akun dan tenant. Langkah **Verify local synthetic UAT Analitik dan batas izin** pada database/API CI berhasil.

Area tetap parsial karena bukti tersebut tidak menilai akurasi dan asal setiap indikator bersama pilot lembaga, dan tidak membuktikan layanan AI/prediksi yang dapat diterima. UAT hosting dan penerimaan lembaga masih diperlukan.

## Snapshot

Pengembangan Goal V2 berstatus **22/29 area lulus gerbang pengembangan (75,9%)**, dengan **7/29 area masih parsial**. Penerimaan lembaga tetap **0/29**. Persentase ini menghitung gerbang per area, bukan baris kode, kesiapan deployment, atau seluruh sisa pekerjaan. Gerbang lintas area dan UAT pada environment tujuan tetap terbuka.

PR #623 masih terbuka sebagai draft. Tidak ada perubahan live database atau deployment dalam verifikasi ini.

## Area 21 — Ringkasan nilai pesanan Marketplace

Ringkasan Marketplace menambahkan rata-rata nilai pesanan selesai yang dihitung dari total order berstatus `delivered`. Nilai total dan rata-rata transaksi selesai hanya dikirim jika pengguna mempunyai izin membaca status serta nilai pesanan; izin nilai tanpa izin status tidak mengungkap agregat berdasarkan status. Tanpa transaksi selesai, rata-rata tidak dibuat. UI menyebutnya nilai pesanan, bukan pendapatan Accounting. Uji RBAC mencakup dua pesanan selesai, satu pesanan belum selesai, izin parsial, dan tenant kosong. UAT HTTP sintetis diperluas untuk menguji alur sampai `delivered`, total dan rata-rata dari API, serta nilai rata-rata kosong pada tenant pembanding.

`npm run test:rbac-permissions`, `npm run lint`, `npm run build`, `npm run test:ci-coverage`, `node --check scripts/test-inventory-marketplace-uat-http.mjs`, dan pemeriksaan diff lokal lulus. Build tetap melaporkan chunk PDF.js besar dan anotasi dependency Zod. UAT HTTP Marketplace pada Supabase lokal terisolasi menunggu CI head ini; Marketplace tetap parsial sampai gerbang lainnya serta UAT organisasi terbukti.
