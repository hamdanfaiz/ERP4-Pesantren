# Modul Marketplace ERP4 Pesantren

> **Status:** katalog, stok, pesanan dan kategori referensi `marketplace_product_category` memakai runtime Marketplace yang sudah ada. Etalase publik dan permintaan produk sedang dikembangkan pada PR #623; perubahan source ini belum berarti migrasi/deployment Production sudah dilakukan. Rating dan sistem multi-penjual/komisi tidak termasuk cakupan ini.

## Tujuan
Menyediakan portal e-commerce mutakhir yang menghubungkan entitas wali santri, jejaring alumni, maupun masyarakat publik (Public) menuju produk-produk kewirausahaan santri (Student Biz), penjualan seragam, hingga merchandise resmi institusi asrama. Modul ini bertujuan menanamkan kemandirian ekonomi pesantren lewat otomatisasi pemesanan (Order Tracking).

## Fitur Utama

1. **E-Commerce Storefront (Katalog)**
   - View e-commerce interaktif yang dibekali placeholder gambar dinamis (mengadaptasi emoji/icon) untuk setiap komoditas: **Uniforms, Books, Student Biz, dan Merchandise**.
   - Sistem *Rating* produk dan identifikasi label "Seller" (contoh: Koperasi, Kantin Kls 12, Pustaka As-Salam).
   - Fitur Filter cerdas berbasis kategori.

2. **Order Management Board**
   - Tab khusus manajerial berisi perincian `Recent Orders` dari para pembeli dengan rujukan identifikasi lengkap (Order ID).
   - Label metrik customer ter-ekstraksi (contoh: Parent, Public, Alumni).
   - Indikator status pesanan reaktif (*Pending*, *Processing*, *Ready to Ship*, *Delivered*) untuk menjamin pemenuhan standar (fulfilment).

3. **Analytics & Performance Tracking**
   - Ringkasan runtime menghitung jumlah, nilai, dan rata-rata transaksi selesai, nilai/unit/jumlah pesanan selesai per kategori, perbandingan tujuh hari terakhir dengan tujuh hari sebelumnya, pesanan yang menunggu tindakan, serta nilai stok aktif. Perbandingan memakai tanggal kalender tenant dan tanggal pesanan; order dengan tanggal impor yang tidak diketahui dikecualikan. Metrik mengikuti izin membaca status, nilai, dan barang. Angka Marketplace adalah metrik pesanan operasional, bukan pendapatan atau jurnal terposting Accounting.
   - Kategori produk disalin ke baris order ketika pesanan runtime dibuat. Riwayat impor lama tanpa salinan kategori tetap tidak diklasifikasi ulang. Etalase publik opsional menambah hitungan sesi anonim dan sesi yang mengirim permintaan produk selama 30 hari. Angka ini bukan kunjungan orang unik, pesanan terkonfirmasi, atau pembayaran. Multi-penjual dan komisi tetap di luar cakupan karena belum ada model bisnis yang disetujui.

4. **Inventory dan pencatatan stok**
   - Admin dengan izin Marketplace mendaftarkan produk dan mencatat penyesuaian stok. Setiap perubahan dicatat ke ledger stok tenant melalui transaksi server.


## Runtime dan kondisi awal

- Runtime Marketplace membaca dan menulis data dari Supabase per tenant. Tenant baru boleh memulai dengan katalog kosong; ketiadaan batch impor arsip tidak memblokir tampilan maupun transaksi.
- Admin mengisi produk pertama secara manual melalui tab Persediaan. Pesanan dan perubahan stok menggunakan RPC tenant-scoped dengan idempotensi dan transaksi stok.
- Impor katalog/riwayat lama merupakan jalur opsional yang terpisah, berada di balik feature flag khusus, dan tidak wajib untuk mengaktifkan runtime.
- Data Firestore tidak disalin. Pengujian memakai tenant dan produk sintetis, lalu membersihkan fixture setelah pengujian.

## Etalase publik dan permintaan produk

- SuperAdmin mengaktifkan program **Toko Pesantren** melalui pengaturan konten portal publik. Nilai bawaan tetap nonaktif; publik tidak melihat katalog sebelum portal diterbitkan dan program dinyalakan.
- Etalase hanya mengembalikan produk aktif dan tersedia dari tenant yang ditentukan oleh konfigurasi portal. Field internal seperti penjual dan saldo stok tidak dikirim ke browser publik.
- Pengunjung dapat mengirim nama, nomor telepon dan barang yang dipilih. Persetujuan tindak lanjut wajib ditegakkan oleh server/database dan disimpan bersama waktu serta versi teks persetujuannya; formulir menjelaskan pemakaian kontak dan status permintaan.
- Permintaan tidak menahan stok atau memproses pembayaran. Admin berizin meninjau permintaan; tindakan **Terima & cadangkan stok** memeriksa kembali harga dan ketersediaan lalu memanggil transaksi Marketplace yang sudah ada. Jika harga berubah, penerimaan ditolak agar staf menghubungi pembeli lebih dahulu. Permintaan dapat ditutup tanpa mengubah persediaan.
- Metrik hanya menyimpan agregat harian. Kunci deduplikasi sesi berupa UUID acak, tidak memuat IP atau data kontak, dan dibersihkan setelah 31 hari. Kontak pada permintaan tetap disimpan tanpa penghapusan otomatis sampai lembaga menetapkan kebijakan retensi.
- Feature flag Marketplace server tetap menjadi gate. Pembayaran daring, integrasi payment gateway, multi-penjual dan komisi tidak diaktifkan oleh alur ini.
