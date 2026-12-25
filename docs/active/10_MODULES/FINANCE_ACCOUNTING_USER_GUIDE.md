# Panduan pengguna Keuangan dan Akuntansi

Panduan ini mengikuti alur kerja petugas keuangan dan akuntan. Menu yang terlihat
bergantung pada izin akun dan konfigurasi lembaga. Gunakan data uji untuk
berlatih dan ikuti kebijakan persetujuan lembaga sebelum mencatat transaksi riil.

## Tagihan dan penerimaan

1. Pada Keuangan dan Tagihan, pastikan jenis tagihan dan santri tersedia di
   referensi yang sesuai. Pilih Terbitkan tagihan untuk satu atau banyak santri.
2. Pilih jenis, periode, nominal dan jatuh tempo. Jika ada potongan atau
   beasiswa, isi nominalnya dan periksa tagihan bersih sebelum menerbitkan.
3. Untuk cicilan, pilih Terbitkan cicilan, isi total dan tanggal jatuh tempo
   tiap bagian. Periksa pembagian nominal sebelum menyimpan.
4. Pada loket, pilih beberapa tagihan milik santri yang sama, periksa total
   dan uang tunai, lalu simpan pelunasan. Unduh kuitansi setelah pembayaran
   tercatat. Periksa daftar sebelum mengulangi permintaan yang terputus.
5. Gunakan laporan umur piutang untuk meninjau tunggakan dan laporan potongan
   untuk memeriksa pembebasan serta beasiswa. Laporan tersedia sesuai izin.
   Pengingat dalam aplikasi mengikuti status tagihan. Pengiriman email
   memerlukan konfigurasi penyedia yang disetujui lembaga.

## Pembayaran Virtual Account

1. Buka Gateway Pembayaran dan pilih simulator untuk mencoba bank dan nominal
   sintetis. Simulasi tidak menerbitkan tagihan atau menghubungi bank.
2. Jika integrasi merchant sudah disiapkan, pilih tagihan belum dibayar,
   bank, lalu buat pembayaran. Gunakan nomor VA yang tampil setelah status
   terverifikasi. Periksa status sebelum mencoba kembali.
3. Pembayaran yang ditandai perlu ditinjau harus diperiksa terhadap catatan
   bank dan buku kas. Jangan mencatat pelunasan kedua sebelum selisih selesai.
   Lihat [panduan konfigurasi gateway](PAYMENT_GATEWAY_VIRTUAL_ACCOUNT.md)
   untuk persyaratan pengelola sistem.

## Buku besar dan persetujuan

1. Pada Akuntansi → Bagan Akun & Periode, pilih badan hukum dan siapkan akun,
   periode, serta dana sesuai kebijakan lembaga. Gunakan pusat biaya atau
   proyek bila diperlukan.
2. Pada Jurnal, buat rancangan dengan akun debit dan kredit yang seimbang.
   Cantumkan dasar transaksi. Pengguna lain yang berizin meninjau dan menyetujui
   sebelum jurnal dibukukan.
3. Gunakan Neraca Saldo dan Buku Besar untuk memeriksa jurnal terposting.
   Koreksi jurnal terposting melalui pembalikan berreferensi dan jurnal baru.
   Riwayat jurnal tetap dipertahankan.
4. Untuk SPP, pengeluaran dan donasi, tinjau aturan pemetaan serta pratinjau
   sumber pada tab terkait. Periksa rancangan yang dihasilkan sebelum
   persetujuan. Cocokkan transaksi lama agar sumber yang sama tidak dicatat dua kali.
5. Gunakan Pencocokan Bank untuk mencocokkan mutasi rekening dengan jurnal.
   Selisih dan transaksi tanpa pasangan perlu ditinjau sebelum penutupan.

## Laporan dan perpajakan

Pratinjau laporan menampilkan penghasilan dan beban bulanan dari jurnal terposting
dalam periode, badan hukum, unit, dan dana yang dipilih. Buka **Rincian bulanan**
untuk melihat nominal setiap bulan. Total bulanan dicocokkan dengan total laporan.
PDF dan Excel menyertakan rincian ini untuk laporan yang memiliki data bulanan.
Laporan lama yang telah disetujui tetap menggunakan snapshot saat diterbitkan.

Pratinjau yang terbuka diperbarui otomatis sekitar 30–36 detik saat koneksi
normal. Saat koneksi gagal, aplikasi memperjarang percobaan hingga lima menit
dan mencoba lagi ketika halaman kembali aktif. Periksa waktu pembacaan terakhir
dan gunakan **Perbarui laporan** untuk mencoba segera. Cetak, unduh, dan simpan
menunggu pembacaan yang berhasil setelah kegagalan.

1. Pada Laporan Keuangan, pilih templat yang disetujui, periode, unit dan dana.
   Periksa keseimbangan, pemetaan serta arus kas pada pratinjau. Isi catatan
   pendukung, simpan laporan, lalu minta pengguna lain menyetujuinya.
2. Pilih laporan yang telah disetujui untuk mengunduh PDF atau Excel.
   Perbandingan memerlukan dua periode dengan templat, unit dan dana yang sama.
   Untuk nonlaba, pilih kebijakan kategori yang disetujui guna melihat rincian
   operasi, investasi dan pendanaan beserta pembatasan dana.
3. Pada Penyajian PSAK 118, pilih kebijakan dan periode yang sesuai. Tinjau
   pengungkapan beban menurut sifat, termasuk penyesuaian berbukti dan
   perbandingan periode. Simpan dan mintakan persetujuan sebelum mengunduh.
4. Pada Perpajakan, periksa jenis pajak, periode, bukti, dan nominal sesuai
   transaksi. Cocokkan register dengan jurnal dan dokumen pajak. Penetapan
   tarif, objek, kewajiban serta pelaporan resmi harus ditinjau petugas pajak
   yang berwenang sesuai kondisi dan aturan yang berlaku.

## Laporan operasional

Laporan piutang dan penerimaan tersedia pada Keuangan dan Tagihan. Pengguna
berizin dapat mengunduh PDF atau Excel menurut rentang dan cakupan yang
tersedia. Pada Akuntansi, gunakan Utang Pemasok, Aset Tetap, Penggunaan Dana,
RKAT vs Buku Besar, Tabungan Santri dan Jurnal Donasi sesuai tugas. Periksa
referensi sumber serta persetujuan sebelum mengandalkan ringkasan.

Pada Aset Tetap, pilih rentang untuk laporan mutasi atau tanggal batas untuk
rekonsiliasi register dengan buku besar. Tinjau setiap selisih dan periksa jurnal
terposting pada akun terkait. Laporan dapat diunduh dalam PDF atau Excel oleh
pengguna berizin. Jurnal koreksi tetap melalui persetujuan yang berlaku.

## Jika hasil belum sesuai

Periksa periode, badan hukum, unit, izin, dan status persetujuan. Jika sumber
atau pemetaan berubah, buat pratinjau baru dan tinjau perbedaannya. Hindari
mengulang pelunasan atau posting sebelum memastikan hasil permintaan sebelumnya.
Hubungi pengelola lembaga bila selisih tetap ada.

## Jika laporan kosong atau belum tampil

Gunakan urutan ini sebelum membuat transaksi baru:

1. **Pastikan menu dan izin tersedia.** Jika Accounting atau Laporan Keuangan tidak muncul, minta Admin memeriksa izin modul, tab, dan kolom data yang diperlukan serta konfigurasi runtime Accounting/Finance pada lingkungan yang sedang dipakai. Rujuk matriks [flag runtime modul](../00_PRODUCT/MODULE_RUNTIME_FLAG_MATRIX.md). Pengelola sistem harus memastikan konfigurasi browser dan server cocok, lalu memulai ulang layanan bila variabel server berubah.
2. **Periksa cakupan.** Pilih badan hukum dan periode fiskal yang benar. Mulai dengan Semua unit dan Semua dana untuk memastikan filter tidak mengecualikan transaksi; setelah itu terapkan unit atau dana yang dibutuhkan.
3. **Periksa templat.** Pilih versi templat berstatus disetujui. Jika belum ada, siapkan pemetaan akun pada templat dan minta pengguna berwenang lain menyetujuinya. Templat yang masih berupa rancangan tidak dapat dipilih untuk pratinjau.
4. **Periksa jurnal terposting.** Neraca saldo dan laporan hanya menghitung jurnal yang sudah terposting pada cakupan tersebut; rancangan jurnal belum masuk angka. Jika neraca saldo kosong, cocokkan periode dan cakupan dahulu, lalu pastikan transaksi sumber yang sah sudah ditinjau dan diposting.
5. **Periksa pemetaan.** Jika laporan menampilkan **Akun yang perlu dipetakan**, buka rincian akun dan dana, petakan setiap kombinasi ke bagian templat yang tepat, klasifikasikan akun kas untuk arus kas, lalu setujui versi templat baru. Tampilkan ulang pratinjau setelah perubahan.
6. **Periksa pembacaan terakhir.** Bila ada pesan bahwa pembaruan gagal, gunakan **Perbarui laporan** dan tunggu pembacaan berhasil sebelum menyimpan atau mengunduh. Laporan yang sudah disetujui adalah snapshot; buat pratinjau dan snapshot baru jika sumber berubah.

Laporan kosong dapat berarti belum ada jurnal terposting pada badan hukum, periode, unit, atau dana yang dipilih. Data sintetis hanya digunakan pada lingkungan uji yang terisolasi; jangan membuat transaksi dummy di Production untuk mengisi laporan.

Alur ini tercermin pada `FinancialReports` dan `ReportMappingDiagnostics` di
`src/components/AccountingWorkspace.tsx`, endpoint laporan pada
`src/server/supabaseAccounting.ts`, serta pemeriksaan runtime Accounting di
`server.ts` dan `src/publicRuntimeConfigKeys.ts`.

Rujukan lanjutan
[Laporan dan pajak](ACCOUNTING_REPORTS_AND_TAX.md),
[buku besar dan integrasi](ACCOUNTING_REPORTS_AND_TAX.md) dan
[audit kemampuan](../00_PRODUCT/AKADEMU_CAPABILITY_AUDIT_2026-12-17.md).
