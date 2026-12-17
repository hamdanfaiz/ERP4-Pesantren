# Audit kesetaraan fitur PPDB dan Keuangan — 14 Desember 2026

## Ruang lingkup dan batas bukti

Audit statis ini membandingkan layar prototipe lama dengan implementasi Supabase aktif pada source PR #320. Source kode yang dibandingkan berada pada `c1124028fe9b1dade10cb3b61d472d7f5a6f4fde`; head branch PR sesudahnya memuat pembaruan dokumentasi saja sampai `7f117ab65f3a12b6ff60d62bff8e045c7c510425`.

Pemetaan ini bukan UAT visual dan bukan bukti bahwa setiap alur berhasil pada tenant staging. Layar lama memakai adapter Firestore yang telah dinonaktifkan, sehingga keberadaan handler di layar lama tidak membuktikan operasi itu pernah tersimpan secara andal. Tidak ada perubahan database atau data pada VQE maupun PTSAS.

## PPDB

| Kemampuan | Status | Temuan |
|---|---|---|
| Daftar, cari, paginasi, tahap seleksi, detail calon | Already Implemented | Runtime memakai `/api/ppdb/candidates/search`; tahapan serta filter tetap dikelola di Supabase. |
| Nilai ujian, wawancara, Al-Qur’an/Tahfidz, catatan | Already Implemented | Form detail menerapkan izin untuk nilai, field sensitif, dan tindakan. |
| Jadwal wawancara individual | Already Implemented / Needs Validation | Jadwal memakai direktori pegawai aktif HRIS, perubahan status, dan endpoint berotorisasi. Ketersediaan layar mengikuti flag runtime. UAT alur jadwal pada preview head terbaru belum terkonfirmasi. |
| Berkas pendaftar | Already Implemented / Needs Validation | Status berkas dan unduh melalui endpoint berotorisasi tersedia; unggah memakai Storage privat. UAT end-to-end pada build terbaru masih perlu dilakukan. |
| Impor CSV | Already Implemented | Templat, parsing, pratinjau konflik, dan penyimpanan batch tersedia. Tes parsing CSV dan kelayakan onboarding lulus pada pemeriksaan lokal hari ini. |
| Onboarding calon diterima menjadi santri | Already Implemented / Needs Validation | Alur menghubungkan kandidat, kelas, kamar, wali, dan nomor induk melalui endpoint transaksi. UAT dengan tenant/role pada build head masih diperlukan. |
| Tagihan pendaftaran terhubung ke Finance | Needs Integration / Already Implemented behind flags | Komponen kandidat dapat menerbitkan tagihan ke Finance bila flag dan izin terkait aktif. Penerbitan belum diverifikasi pada preview head. |
| Papan tahap, perubahan massal, ekspor CSV | Implemented / Needs UI UAT | Runtime menyediakan papan dengan seret atau pilihan tahap, konfirmasi perubahan, dan ekspor CSV sesuai izin. Perubahan massal memakai endpoint kandidat yang sudah dijaga, maksimal 100 per tindakan. |
| Promosi otomatis berdasarkan nilai, penjadwalan otomatis, pengaturan kuota | Needs Extension / Requires Product Validation | Terdapat pada panel pintar layar lama, tetapi belum dipetakan ke aturan seleksi dan kapasitas Supabase yang dapat diaudit. Jangan menyalin algoritme lama tanpa memvalidasi aturan pesantren. |
| Sinkronisasi cepat PPDB → CBT | Needs Integration | Tombol lama merujuk ke integrasi CBT, tetapi runtime PPDB Supabase belum memiliki aksi sinkronisasi tersebut. Perlu menetapkan sumber kebenaran dan aturan kelayakan CBT sebelum membangun alur. |
| Kartu ujian, surat hasil, kuitansi/undangan WhatsApp | Needs Extension / Requires Product Validation | Aksi cetak/PDF/WhatsApp ada di prototipe lama; jalur Supabase aktif belum menyediakan padanannya. Format dan sumber nomor/hasil perlu ditentukan sebelum implementasi. |
| Penyuntikan contoh data dari layar | Not Applicable | Data demo layar lama bukan kemampuan operasional yang perlu dipindahkan; fixture sintetis sebaiknya tetap berada pada jalur uji terpisah. |

**Bukti utama:** `src/pages/SupabasePpdbManager.tsx` (daftar/pencarian, nilai, dokumen, CSV, onboarding, wawancara, tagihan); `server.ts` rute PPDB sekitar baris 1351–1597; `src/pages/PPDBManagerLegacy.tsx` handler lama `handleQuickSyncCBT`, `handlePrint`, `handleExecuteSmartPromote`, `handleExecuteSmartSchedule`, `handleBulkUpdate`, dan `handleBulkExportCsv`.

## Keuangan, laporan, dan dompet

| Kemampuan | Status | Temuan |
|---|---|---|
| Tagihan, unggah bukti, verifikasi/tolak, pengeluaran, persetujuan, kunci buku, ekspor buku kas | Already Implemented | Runtime memakai endpoint Finance Supabase dan memeriksa hak per tab/tindakan/field. |
| Ringkasan dan filter unit | Already Implemented | Ringkasan mengikuti data tenant dan unit yang dikembalikan API. |
| Laporan keuangan dan buku multi-unit | Needs Integration / Already Implemented in Keuangan & Anggaran | Fungsi laporan sekarang ditempatkan di modul ERP `Keuangan & Anggaran`, dengan tampilan laporan keuangan, buku multi-entitas, realisasi, dan proyeksi. Jangan menggandakan tab laporan di Keuangan & Tagihan sebelum memastikan kebutuhan berbeda. |
| Analisis arus kas multi-periode | Needs Extension | Tab `Analisis Arus Kas` pada modul ERP menyatakan analisis multi-periode belum tersedia. Ini gap yang nyata. Gunakan data Finance yang sudah ada dan jangan menafsirkan saldo kas sebagai General Ledger berpasangan. |
| Bagan komposisi penerimaan/pengeluaran lama | Not Applicable as-is / Needs Optimization | Layar lama menampilkan persentase tetap (82/12/6 dan 45/35/15/5), bukan komposisi yang dibuktikan dari transaksi. Jangan memulihkan angka ini; laporan baru harus dihitung dari catatan sumber yang memiliki cakupan/periode jelas. |
| E-wallet uang saku lama | Not Applicable as a Finance feature; Needs Role Validation | Komponen lama secara eksplisit menyatakan saldo, top-up, dan blokir kartu belum aktif. Runtime saat ini memiliki dompet, batas, blokir, top-up, transaksi koperasi, dan posting ke buku kas pada modul Koperasi. Ini menghindari duplikasi ledger Finance. |
| Pantauan saldo oleh Wali/Santri | Unknown / Requires Verification | Katalog UI memiliki tab dompet dan pantauan wali, tetapi kebijakan role saat ini memberi tab tersebut ke Admin/SuperAdmin. Belum ada bukti jalur self-service Wali/Santri. Konfirmasi kebutuhan produk dan privasi relasi sebelum memperluas RBAC. |
| Akuntansi double-entry / General Ledger | Unknown / Requires Separate Assessment | `finance_ledger` adalah buku kas/operasional dengan consumer lintas modul. Keberadaannya dan tab buku multi-entitas belum membuktikan jurnal debit-kredit, chart of accounts, trial balance, atau penutupan periode akuntansi. Pertahankan semua consumer `finance_ledger`; jangan menggantinya sebelum assessment akuntansi tersendiri selesai. |

**Bukti utama:** `src/pages/SupabaseFinanceManager.tsx`; `server.ts` rute Finance sekitar baris 3270–3498; `src/pages/SupabaseFinanceBudgetManager.tsx` khususnya tab laporan dan analisis arus kas; `src/pages/FinanceManagerLegacy.tsx` sekitar baris 1189–1387; `src/pages/SupabaseCooperativeManager.tsx`; `src/rbac.ts` kebijakan `cooperative.tab.wallets` dan `cooperative.tab.parent-monitoring`; migrasi `20261202000000_cooperative_runtime.sql` dan `20261203000000_cooperative_finance_posting.sql`.

## Rekomendasi perubahan minimal

1. Tutup UAT Supabase PPDB yang sudah ada lebih dulu: pencarian dan paginasi, penilaian, unggah/unduh dokumen privat, jadwal wawancara, impor CSV, onboarding, serta tagihan dengan izin role berbeda.
2. Validasi kebutuhan PPDB yang masih belum memiliki padanan runtime, termasuk promosi otomatis, kuota/jadwal otomatis, sinkronisasi CBT, serta dokumen/notifikasi cetak dan WhatsApp. Terapkan hanya setelah aturan proses dan audit trail jelas.
3. Pertahankan laporan pada modul Keuangan & Anggaran. Tambahkan analisis arus kas multi-periode dari sumber transaksi yang ada bila sudah ada kontrak periode, satuan unit, dan definisi saldo yang konsisten.
4. Putuskan apakah Wali/Santri perlu melihat saldo dan transaksi dompetnya sendiri. Bila ya, buat permission self-service dengan pembatasan relasi wali-santri dan endpoint server; jangan membuka daftar dompet seluruh pesantren.
5. Jangan menambah migration untuk memperbaiki perbedaan tampilan ini. Minta perubahan skema hanya jika spesifikasi mengungkap data/relasi yang memang belum tersedia.

## Validasi yang dilakukan

- `test:ppdb-csv-import`: lulus.
- `test:ppdb-onboarding-rooms`: lulus.
- `test:supabase-runtime-no-firebase`: lulus; memeriksa 194 modul aktif, 276 source files, 26 rute modul Supabase, dan menolak rute migrasi lama. Artinya graph runtime tidak menggunakan Firebase; teks dan importer legacy belum dihapus.
- Run CI head PR `7f117ab` nomor `49154322165`: sukses.
- Build lokal dan tes RBAC/Finance terkait belum dapat dimulai pada checkout ini karena dependency lokal tidak lengkap (`@tailwindcss/vite`, `@supabase/supabase-js`, dan `tsx` tidak tersedia di lokasi proyek). Run CI sukses menjadi bukti build/test terpisah; kegagalan setup lokal bukan kegagalan assertion kode.

## Gerbang yang tidak berubah

PR #320 tetap Draft sampai UAT preview head selesai. Production PTSAS tidak disentuh: ledger Production memiliki 100 versi dibanding 177 source/VQE, termasuk gap sebelum high-water; urutan 77 versi belum direkonsiliasi dan restore backup Production belum dibuktikan. Dokumen ini bukan rencana migrasi dan tidak mengizinkan penerapan ke Production.

## Pembaruan 15 Desember 2026

- Papan tahap mengelompokkan data yang sudah dimuat dan menampilkan kartu bertahap. Pemindahan memerlukan izin perubahan tahap dan konfirmasi.
- Perubahan massal memakai PATCH kandidat yang sama dengan formulir individual. Aturan kesiapan dan riwayat audit tetap dijalankan di database. Setiap kandidat disimpan terpisah, sehingga hasil dapat sebagian berhasil. Permintaan yang belum terkonfirmasi tidak dicoba ulang otomatis.
- Build lokal, TypeScript, RBAC, dan pemeriksaan runtime tanpa Firebase lulus. Tes pengelompokan, batas jumlah dan konkurensi, penanganan kegagalan, serta tampilan papan baca-saja dan dapat diedit tersedia di `scripts/test-ppdb-bulk-stage.ts`. UAT interaksi pada tenant staging masih diperlukan.
- Integrasi CBT, promosi otomatis, kuota, penjadwalan otomatis, dan keluaran surat tetap memerlukan validasi kebutuhan. Tidak ada migrasi atau perubahan database Production dalam perubahan ini.
