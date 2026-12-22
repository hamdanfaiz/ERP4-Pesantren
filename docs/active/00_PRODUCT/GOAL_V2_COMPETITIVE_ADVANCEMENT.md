# Goal Pengembangan ERP4 Pesantren V2

**Status** Goal untuk pelaksanaan bertahap setelah persetujuan prinsip PRD V2

**Tanggal** 21 Desember 2026

**Acuan** [PRD V2 dan analisis gap](../02_PRODUCT/PRD_V2_COMPETITIVE_GAP.md)

**Bukti terkini** [Penerimaan per area V2](V2_ACCEPTANCE_EVIDENCE_2026-12-22.md) mencatat hasil pengembangan dan pemeriksaan yang masih terbuka.

**Baseline penilaian** `f9571785568b11ec97d9ad249841cf435986f3f5`. Periksa ulang `main` dan worktree sebelum setiap tahap.

## 1. Hasil akhir

ERP4 menampilkan laporan keuangan yang mudah ditelusuri dan mengikuti transaksi terposting, menyediakan rapor serta dokumen cetak dengan identitas lembaga yang konsisten, dan menutup gap operasional terpilih pada PRD V2. Seluruh kemampuan existing, transaksi, relasi dan pembatasan akses tetap terjaga.

Keberhasilan dinilai dari alur yang dapat digunakan dan diuji pada staging terisolasi, termasuk data kosong, data terisi, penolakan akses dan hasil cetak. Keberadaan kode atau migrasi saja belum memenuhi goal.

## 2. Kondisi awal dan verifikasi

| Area | Bukti sumber existing | Hal yang perlu dibuktikan |
|---|---|---|
| COA dan jurnal | `src/components/AccountingWorkspace.tsx`, tab Bagan Akun & Periode dan Jurnal, serta `src/server/supabaseAccounting.ts` | Badan hukum, periode, COA dan pemetaan tersedia untuk akun uji. Jurnal disetujui dan terposting sebelum masuk laporan. COA disiapkan melalui bagan akun. |
| Laporan | `FinancialReports` pada `AccountingWorkspace.tsx`, `src/utils/accountingReportExport.ts`, [panduan akuntansi](../10_MODULES/FINANCE_ACCOUNTING_USER_GUIDE.md) | Pratinjau memerlukan templat disetujui dan periode. Pemetaan dan klasifikasi kas memengaruhi kelengkapan posisi keuangan, kinerja serta arus kas. Periksa juga izin dan flag runtime. |
| Pembaruan laporan | `accountingSnapshot`, `accountingLedger` dan `FinancialReports` | Permintaan baca dan pratinjau mengambil data sesuai cakupan. Belum ada bukti pembaruan otomatis lintas sesi dari penelusuran ini. Laporan tersimpan mengikuti aturan snapshot dan persetujuan. |
| Rapor | `src/server/supabaseAcademic.ts` dan `supabase/migrations/20270309000000_academic_report_card.sql` | Alur validasi dan publikasi tersedia di sumber. Uji nilai sumber, komentar, izin, keluaran cetak dan akses wali/santri. |
| Cetakan | `src/utils/printReport.ts`, `src/components/PPDBReceiptModal.tsx`, `src/components/FinanceBillReceipt.tsx` | Ada fasilitas cetak dan kop pada keluaran tertentu. Periksa cakupan identitas lembaga, pilihan templat, kartu santri, alumni dan dompet sebelum menambah layanan baru. |

Belum dilakukan uji runtime pada tahap penyusunan goal. Penyebab tampilan yang belum terlihat pada akun pengguna perlu dibuktikan melalui konfigurasi, izin, data, dan jalur UI. Data contoh dapat membantu menampilkan laporan, tetapi tidak menjamin seluruh visualisasi atau templat sudah tersedia.

## 3. Sasaran laporan keuangan

1. Sediakan navigasi yang jelas dari Bagan Akun & Periode ke Jurnal, Neraca Saldo, Buku Besar, dan Laporan Keuangan. Jelaskan tindakan yang diperlukan ketika COA, templat, pemetaan, periode atau jurnal terposting belum tersedia.
2. Tampilkan posisi keuangan, kinerja/laba rugi sesuai profil entitas, perubahan aset neto atau ekuitas, arus kas, serta catatan pendukung sesuai templat yang disetujui. Sertakan filter badan hukum, unit, dana dan periode sesuai izin.
3. Tampilkan ringkasan visual yang dapat ditelusuri ke akun dan jurnal sumber. Grafik dan angka menggunakan cakupan, tanggal batas, serta status posting yang sama. Hindari angka contoh yang menyerupai transaksi nyata.
4. Setelah posting berhasil, penyegaran laporan menampilkan perubahan pada cakupan yang sama tanpa penghitungan ganda. Jika pembaruan otomatis dibutuhkan, tetapkan interval dan batas beban lewat pengujian. Tampilkan waktu pembaruan serta status saat data gagal dimuat.
5. Pertahankan snapshot laporan yang disetujui. Perubahan sumber menghasilkan pratinjau baru dan alur persetujuan yang berlaku. PDF dan Excel sesuai angka, filter, versi templat dan status laporan.

## 4. Sasaran rapor, surat dan cetakan

| Keluaran | Perilaku yang diharapkan |
|---|---|
| Rapor otomatis | Ambil nilai dan identitas dari data akademik yang sah. Dukung periode, kelas dan santri, komentar, validasi, penguncian serta publikasi. Pratinjau dan cetak satuan atau kelas sesuai izin. Tampilkan data yang belum lengkap sebelum penerbitan. |
| Surat menyurat | Gunakan templat yang dapat dikelola lembaga dengan kop, logo, alamat, nomor surat, tanggal, tujuan, isi dan penandatangan sesuai kebutuhan. Dukung pilihan header pengirim sesuai profil pengguna dan kewenangan unit. Simpan versi serta riwayat penerbitan. |
| Kartu santri dan alumni | Gunakan identitas, foto yang diizinkan dan nomor unik dari sumber terkait. Dukung templat kartu, pratinjau, ukuran cetak dan pencetakan kelompok sesuai izin. Status alumni mengikuti data alumni. |
| Kartu dompet santri | Tampilkan identitas dan pengenal kartu yang aman untuk alur dompet/kasir existing. Hindari menaruh saldo atau data sensitif dalam kode yang dapat dibaca umum. Penerbitan atau penggantian kartu tidak mengubah saldo. |
| Cetakan lain | Tinjau kuitansi, bukti pembayaran, formulir PPDB dan laporan operasional yang sudah ada. Gunakan kembali fasilitas cetak dan ekspor, lalu lengkapi keluaran yang belum setara. |

### Standar templat

- Prioritaskan komponen cetak existing. Sediakan identitas lembaga dan unit yang konsisten, dengan pengaturan yang hanya dapat diubah oleh pengguna berizin. Penandatangan dipilih sesuai kewenangan.
- Templat memiliki pratinjau dan versi. Cetakan lama harus dapat ditelusuri ke versi serta data penerbitannya sesuai kebijakan retensi.
- Uji PDF dan cetak fisik dengan ukuran kertas atau kartu yang disepakati, margin, pemenggalan halaman, logo, keterbacaan, serta hasil tanpa data atau foto.
- Penerbitan kelompok memeriksa izin tiap record. Uji isolasi lembaga, pembatasan akses santri/wali, dan pencegahan nomor ganda saat pengulangan.

## 5. Urutan pelaksanaan

| Tahap | Pekerjaan | Gerbang penerimaan |
|---|---|---|
| 0 · Verifikasi | Cocokkan PRD dengan `main` terkini. Inventaris UI, API, izin, templat, dan data prasyarat. Catat kesenjangan tiap keluaran. | Setiap gap punya bukti, pemilik, prioritas dan skenario uji. Tidak ada perubahan transaksi. |
| 1 · Keuangan | Perbaiki keterlihatan dan prasyarat COA, jurnal, laporan, visualisasi serta ekspor yang terbukti kurang. Siapkan skenario sintetis terisolasi. | Posting seimbang tercermin dalam neraca saldo dan laporan. Uji pembalikan, filter, data kosong, hak akses, PDF dan Excel. |
| 2 · Dokumen | Lengkapi rapor, surat dan kartu dengan identitas serta templat yang dipakai bersama sejauh sesuai. | Pratinjau dan cetakan cocok dengan sumber. Uji penerbitan, versi, izin, duplikasi, ukuran dan batas halaman. |
| 3 · Gap operasional | Tinjau sisa 29 area PRD V2. Dahulukan pengingat, portal dan reservasi; integrasi, dapur, kepatuhan serta luring mengikuti kebutuhan yang disetujui. | Setiap perubahan memiliki skenario ujung ke ujung, uji penolakan akses dan kriteria penerimaan per area. |
| 4 · Penutupan V2 | Jalankan regresi lintas modul, uji beban sesuai profil lembaga pilot, dokumentasikan konfigurasi dan hasil UAT. | Semua sasaran yang disetujui lulus atau tercatat eksplisit sebagai ditunda/tidak berlaku oleh pemilik produk. Tidak ada temuan kritis terbuka. |

## 6. Skenario penerimaan minimum

- Gunakan data sintetis pada lingkungan uji terisolasi. Siapkan badan hukum, periode, COA, pemetaan, templat, jurnal dan akun pemeriksa. Jalankan transaksi seimbang, koreksi melalui pembalikan, dan rekonsiliasi angka laporan dengan jurnal terposting.
- Uji laporan pada dua cakupan dan dua periode, termasuk akun tanpa pemetaan. Pastikan rancangan dan data lembaga lain tidak masuk laporan. Uji hak melihat, mengelola, menyetujui, dan mengekspor.
- Uji rapor dari nilai sumber sampai publikasi untuk santri/wali yang tepat. Uji surat dan kartu dengan identitas unit berbeda, nomor unik, foto kosong, cetak kelompok dan percobaan ulang.
- Simpan bukti commit, lingkungan, hasil otomatis dan UAT, serta contoh keluaran yang bebas data pribadi. Laporkan kendala dan hasil aktual pada setiap checkpoint.

## 7. Batas dan keputusan

- Gunakan kembali `finance_ledger`, jurnal dan konsumen existing. Tidak ada posting ulang histori otomatis. Perubahan skema harus kompatibel, ditinjau dan diuji di staging sebelum peluncuran.
- Data sintetis hanya untuk lingkungan uji yang disetujui. Tidak mengisi, menghapus, atau mengubah data Production untuk membuat layar terlihat penuh.
- Pilihan desain terperinci dapat diputuskan lewat contoh cetakan yang disamarkan. Akses akun kompetitor belum diperlukan untuk memulai inventaris. Jika contoh visual tertentu perlu dicocokkan, minta demo atau contoh yang diizinkan.
- Pengaturan pajak, profil laporan dan kebijakan penandatangan perlu dikonfirmasi pemilik proses. Sertifikasi, koneksi penyedia eksternal dan peluncuran memerlukan persetujuan tersendiri.

## 8. Pelaporan kemajuan

[Register penerimaan V2](V2_ACCEPTANCE_REGISTER.md) menetapkan skenario minimum dan pemisahan bukti pengembangan dari penerimaan lembaga.

Pada tiap checkpoint laporkan tahap, bukti yang lulus, temuan terbuka, dan persentase berdasarkan kriteria penerimaan yang selesai. Pisahkan kemajuan pengembangan dari UAT dan peluncuran. Bekukan daftar kriteria per tahap sebelum menghitung persentase agar perubahan cakupan tercatat.
