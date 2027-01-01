# Goal Pengembangan ERP4 Pesantren V2

**Status** Seluruh 29 gerbang pengembangan V2 lulus pada Supabase lokal terisolasi dan CI pasca-merge PR #623. Sesuai keputusan pemilik produk 1 Januari 2027, goal mencakup implementasi, verifikasi teknis lokal/Hostinger, lalu push dan merge ke `main`; pilot dan penerimaan formal lembaga dilakukan setelah serah terima dan tidak menjadi gerbang atau penyebut progres goal. Goal tetap **berjalan** sampai penutupan bukti lintas-environment: 341/341 versi migrasi source sudah tercatat pada VQE dan PTSAS, dan UAT Accounting sintetis lulus pada middleware lokal dengan HMR nonaktif serta preview Hostinger VQE, termasuk laporan, perbandingan, PDF dan Excel. Tiga nama migrasi historis PTSAS kosong, tetapi versi-versinya cocok. Sidik lockfile Hostinger dan lokal masih berbeda dan belum direkonsiliasi.

**Tanggal** 21 Desember 2026

**Acuan** [PRD V2 dan analisis gap](../02_PRODUCT/PRD_V2_COMPETITIVE_GAP.md)

**Bukti terkini** [Register penerimaan V2](V2_ACCEPTANCE_REGISTER.md), [audit navigasi dan runtime](V2_NAVIGATION_AND_OPERATIONS_AUDIT_2027-01-01.md), [postflight migrasi VQE/PTSAS](../06_DATABASE/VQE_PTSAS_MIGRATION_POSTFLIGHT_2027-01-01.md), dan [hasil UAT Accounting/migrasi](V2_ACCOUNTING_UAT_AND_MIGRATION_2027-01-01.md). PR #623 digabung pada commit `afb73d1a516a7c0e86393af515cf7d565e1ab21a`; seluruh workflow pasca-merge sukses pada [CI run 53050723937](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/53050723937). PR #640 mencatat postflight dan audit awal; pembaruan UAT Accounting ini melanjutkan buktinya.

**Baseline historis** `f9571785568b11ec97d9ad249841cf435986f3f5`. Head `main` saat hasil awal Goal V2 dicatat adalah `afb73d1a516a7c0e86393af515cf7d565e1ab21a` (31 Desember 2026); head `main` yang diaudit pada 1 Januari adalah `7cd65581ce344727e98a707e19130b2199aa81a9`.

## 1. Hasil akhir

ERP4 menampilkan laporan keuangan yang mudah ditelusuri dan mengikuti transaksi terposting, menyediakan rapor serta dokumen cetak dengan identitas lembaga yang konsisten, dan menutup gap operasional terpilih pada PRD V2. Seluruh kemampuan existing, transaksi, relasi dan pembatasan akses tetap terjaga.

Keberhasilan teknis dinilai dari alur yang dapat dibangun dan diuji pada environment lokal terisolasi serta preview Hostinger, termasuk data kosong/terisi, penolakan akses, dan pratinjau atau ekspor cetak. Keberadaan kode atau migrasi saja belum memenuhi goal. Uji penerimaan/pilot oleh lembaga berada setelah serah terima.

## 2. Kondisi awal dan verifikasi

| Area | Bukti sumber existing | Hal yang perlu dibuktikan |
|---|---|---|
| COA dan jurnal | `src/components/AccountingWorkspace.tsx`, tab Bagan Akun & Periode dan Jurnal, serta `src/server/supabaseAccounting.ts` | Badan hukum, periode, COA dan pemetaan tersedia untuk akun uji. Jurnal disetujui dan terposting sebelum masuk laporan. COA disiapkan melalui bagan akun. |
| Laporan | `FinancialReports` pada `AccountingWorkspace.tsx`, `src/utils/accountingReportExport.ts`, [panduan akuntansi](../10_MODULES/FINANCE_ACCOUNTING_USER_GUIDE.md) | Pratinjau memerlukan templat disetujui dan periode. Pemetaan dan klasifikasi kas memengaruhi kelengkapan posisi keuangan, kinerja serta arus kas. Periksa juga izin dan flag runtime. |
| Pembaruan laporan | `accountingSnapshot`, `accountingLedger`, `FinancialReports`, `src/lib/accountingReportUpdates.ts` dan `src/lib/accountingReportRefresh.ts` | Pratinjau otomatis saat entitas/templat/periode lengkap, notifikasi pembaruan lintas tab, polling saat tab aktif (30 detik dengan backoff sampai 5 menit), waktu baca, serta status stale/error telah diterapkan. `npx tsx scripts/test-accounting-report-refresh.ts` dan `node scripts/test-financial-report-freshness-browser.mjs` lulus lokal terhadap API sintetis pada viewport 1100 dan 600 px. Pada 1 Januari, `scripts/uat-accounting-vqe.mjs` lulus terhadap fixture sintetis VQE: posting jurnal, laporan dan perbandingan; browser di middleware lokal dengan HMR nonaktif dan di Hostinger VQE memeriksa bagian laporan, lalu menghasilkan PDF dan Excel yang valid. Ini mengonfirmasi alur teknis dari transaksi sintetis ke laporan pada staging; bukan bukti isi atau penerimaan laporan tenant operasional/Production. Penerimaan lintas peran lembaga tetap berada di fase pilot pasca-goal. |
| Rapor | `src/server/supabaseAcademic.ts` dan `supabase/migrations/20270309000000_academic_report_card.sql` | Alur validasi dan publikasi tersedia di sumber. Uji nilai sumber, komentar, izin, keluaran cetak dan akses wali/santri. |
| Cetakan | `src/utils/printReport.ts`, `src/components/PPDBReceiptModal.tsx`, `src/components/FinanceBillReceipt.tsx` | Ada fasilitas cetak dan kop pada keluaran tertentu. Periksa cakupan identitas lembaga, pilihan templat, kartu santri, alumni dan dompet sebelum menambah layanan baru. |

Uji runtime belum dilakukan saat goal pertama kali disusun. Bukti UAT terbaru berada di dokumen [UAT Accounting dan migrasi](V2_ACCOUNTING_UAT_AND_MIGRATION_2027-01-01.md). Laporan staging dapat ditampilkan ketika ada periode, templat yang disetujui, pemetaan, dan jurnal terposting; keberhasilan UAT sintetis tidak berarti tenant operasional sudah memiliki data atau prasyarat tersebut.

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
| Kartu santri dan alumni | Gunakan identitas, foto yang diizinkan dan nomor unik dari sumber terkait. Izinkan lembaga mengunggah desain kartu yang dibuat di luar sistem, menempatkan field identitas secara terukur, menyimpan versi desain, melihat pratinjau, dan mencetak satuan atau kelompok sesuai izin. Status alumni mengikuti data alumni. |
| Kartu dompet santri | Tampilkan identitas dan pengenal kartu yang aman untuk alur dompet/kasir existing. Hindari menaruh saldo atau data sensitif dalam kode yang dapat dibaca umum. Penerbitan atau penggantian kartu tidak mengubah saldo. |
| Cetakan lain | Tinjau kuitansi, bukti pembayaran, formulir PPDB dan laporan operasional yang sudah ada. Gunakan kembali fasilitas cetak dan ekspor, lalu lengkapi keluaran yang belum setara. |

### Standar templat

- Prioritaskan komponen cetak existing. Sediakan identitas lembaga dan unit yang konsisten, dengan pengaturan yang hanya dapat diubah oleh pengguna berizin. Penandatangan dipilih sesuai kewenangan.
- Templat memiliki pratinjau dan versi. Cetakan lama harus dapat ditelusuri ke versi serta data penerbitannya sesuai kebijakan retensi.
- Uji PDF dan cetak fisik dengan ukuran kertas atau kartu yang disepakati, margin, pemenggalan halaman, logo, keterbacaan, serta hasil tanpa data atau foto.
- Penerbitan kelompok memeriksa izin tiap record. Uji isolasi lembaga, pembatasan akses santri/wali, dan pencegahan nomor ganda saat pengulangan.

## 5. Urutan pelaksanaan

| Tahap | Pekerjaan | Gerbang kelulusan teknis |
|---|---|---|
| 0 · Verifikasi | Cocokkan PRD dengan `main` terkini. Inventaris UI, API, izin, templat, dan data prasyarat. Catat kesenjangan tiap keluaran. | Setiap gap punya bukti, pemilik, prioritas dan skenario uji. Tidak ada perubahan transaksi. |
| 1 · Keuangan | Perbaiki keterlihatan dan prasyarat COA, jurnal, laporan, visualisasi serta ekspor yang terbukti kurang. Siapkan skenario sintetis terisolasi. | Posting seimbang tercermin dalam neraca saldo dan laporan. Uji pembalikan, filter, data kosong, hak akses, PDF dan Excel. |
| 2 · Dokumen | Lengkapi rapor, surat dan kartu dengan identitas serta templat yang dipakai bersama sejauh sesuai. | Pratinjau dan cetakan cocok dengan sumber. Uji penerbitan, versi, izin, duplikasi, ukuran dan batas halaman. |
| 3 · Gap operasional | Tinjau sisa 29 area PRD V2. Dahulukan pengingat, portal dan reservasi; integrasi, dapur, kepatuhan serta luring mengikuti kebutuhan yang disetujui. | Setiap perubahan memiliki skenario ujung ke ujung, uji penolakan akses dan kriteria penerimaan per area. |
| 4 · Penutupan goal pengembangan | Jalankan regresi lintas modul dan build lokal/CI; cocokkan commit source preview Hostinger dan cek readiness teknis; dokumentasikan hasil serta batas yang belum diuji. | Seluruh gerbang pengembangan lulus, perubahan sudah di-merge ke `main`, dan tidak ada temuan teknis kritis terbuka. Pilot/penerimaan lembaga dilacak terpisah setelah serah terima. |

## 6. Skenario verifikasi teknis minimum

Skenario di bawah adalah pemeriksaan pengembangan teknis. Skenario tidak menggantikan pilot operasional lembaga dan tidak menahan penutupan goal pengembangan.

- Gunakan data sintetis pada lingkungan uji terisolasi. Siapkan badan hukum, periode, COA, pemetaan, templat, jurnal dan akun pemeriksa. Jalankan transaksi seimbang, koreksi melalui pembalikan, dan rekonsiliasi angka laporan dengan jurnal terposting.
- Uji laporan pada dua cakupan dan dua periode, termasuk akun tanpa pemetaan. Pastikan rancangan dan data lembaga lain tidak masuk laporan. Uji hak melihat, mengelola, menyetujui, dan mengekspor.
- Uji rapor dari nilai sumber sampai publikasi untuk santri/wali yang tepat. Uji surat dan kartu dengan identitas unit berbeda, nomor unik, foto kosong, desain kartu unggahan dan versinya, cetak kelompok, serta percobaan ulang.
- Uji hierarki navigasi pada desktop dan mobile. Label sidebar harus memetakan Finance & Budget menjadi Accounting, Finance & Billing menjadi Finance, Dapur & Katering menjadi Kitchen, dan Sarana & Prasarana menjadi Facilities. Accounting berada di Operations tepat di bawah Finance; Kitchen dan Fleet & Logistics menjadi menu Operations sejajar dengan Clinic, Canteen dan Laundry; Facilities tetap di Resource Management. Tab panjang memisahkan kelompok/submodul, dapat dijangkau tanpa keluar frame, dan tetap membedakan menu utama dari submodul.
- Uji batas persediaan Kitchen dan Facilities: bahan makanan/bahan habis pakai dapur memakai kategori dan saldo Kitchen tersendiri; stok tersebut tidak tampil atau memengaruhi hitungan/mutasi Facilities. Peralatan dapur tetap dicatat sebagai aset Facilities. Uji izin lintas modul dan penolakan referensi kategori yang salah.
- Penempatan operasi mengikuti alur kerja pemakainya: Kitchen, Fleet & Logistics, Laundry, Canteen dan Clinic terlihat sebagai pintu masuk Operations; Facilities menampung aset fisik dan pemeliharaan fasilitas. Finance tetap menjadi tujuan integrasi tagihan, biaya dan pencatatan akuntansi. Tolok ukur publik mendukung pemisahan tugas ini: ePesantren menampilkan eAsset, eLaundry dan eToko sebagai layanan terpisah serta memiliki bagian akuntansi/laporan; Klasstra memisahkan Transport & GPS Fleet Management dan menghubungkannya dengan Hostel serta Inventory & Asset Management; Scool360 menyediakan Transportation dan Inventory sebagai add-on terpisah. Ini pembanding UX/katalog, bukan blueprint skema ERP4: [ePesantren](https://epesantren.co.id/semua-keunggulan/), [Klasstra Transport Management](https://www.klasstra.com/product/features/transport-management), [Scool360 Features](https://scool360.com/features).
- Simpan bukti commit, lingkungan, hasil build/CI, pemeriksaan teknis Hostinger, dan contoh keluaran sintetis yang bebas data pribadi. Catat kendala teknis dan batas yang belum diverifikasi pada setiap checkpoint.

## 7. Batas dan keputusan

- Gunakan kembali `finance_ledger`, jurnal dan konsumen existing. Tidak ada posting ulang histori otomatis. Perubahan skema harus kompatibel, ditinjau dan diuji di staging sebelum peluncuran.
- Data sintetis hanya untuk lingkungan uji yang disetujui. Tidak mengisi, menghapus, atau mengubah data Production untuk membuat layar terlihat penuh.
- Pilihan desain terperinci dapat diputuskan lewat contoh cetakan yang disamarkan. Akses akun kompetitor belum diperlukan untuk memulai inventaris. Jika contoh visual tertentu perlu dicocokkan, minta demo atau contoh yang diizinkan.
- Pengaturan pajak, profil laporan dan kebijakan penandatangan perlu dikonfirmasi pemilik proses. Sertifikasi, koneksi penyedia eksternal dan peluncuran memerlukan persetujuan tersendiri.

## 8. Pelaporan kemajuan

[Register pilot lembaga V2](V2_ACCEPTANCE_REGISTER.md) menyimpan daftar skenario untuk digunakan setelah goal pengembangan ditutup; statusnya tidak masuk denominator progres goal ini.

Pada tiap checkpoint laporkan tahap, bukti yang lulus, temuan teknis terbuka, dan persentase berdasarkan gerbang pengembangan yang selesai. Pilot lembaga dan peluncuran dilaporkan terpisah setelah serah terima, bukan sebagai pekerjaan yang tertinggal dari goal ini. Bekukan daftar kriteria pengembangan sebelum menghitung progres agar perubahan cakupan tercatat.
