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

Ringkasan Marketplace menghitung rata-rata nilai pesanan selesai dari total order berstatus `delivered`. Migrasi berikutnya menambahkan snapshot kode/nama kategori pada baris pesanan runtime baru, lalu UI menampilkan jumlah unit, nilai, dan jumlah pesanan selesai per kategori. Impor lama tidak diklasifikasi ulang karena sumber historisnya tidak menjamin kategori saat pembelian. Agregat hanya tersedia dengan izin status, nilai, dan barang; izin nilai tanpa izin status tidak mengungkap agregat berbasis status. Uji RBAC memeriksa hasil kategori, izin parsial, dan kondisi kosong. UAT HTTP sintetis memeriksa snapshot baru, kategori impor yang tetap kosong, isolasi tenant, dan API.

Local RBAC test, lint, build, serta pemeriksaan sintaks JavaScript lulus. Build tetap melaporkan anotasi Zod dan chunk PDF.js besar yang sudah ada. UAT HTTP belum dapat dijalankan di mesin lokal karena Supabase CLI tidak terpasang; CI pada head baru harus menjalankannya menggunakan Supabase lokal terisolasi. Marketplace tetap parsial sampai CI dan penerimaan organisasi terbukti.
