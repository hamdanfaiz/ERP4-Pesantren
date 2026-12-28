# Modul Marketplace ERP4 Pesantren

> **Status runtime (13 Nov 2026):** katalog, stok, pesanan, dan kategori referensi `marketplace_product_category` aktif di Supabase Production PTSAS; UI inventaris mendukung create/update/arsip produk. Rating/area-chart aspiratif belum wajib. Checkpoint Relasi: [CHECKPOINT_2026-11-13_RELASI_EKOSISTEM_OPENWA.md](../00_PRODUCT/CHECKPOINT_2026-11-13_RELASI_EKOSISTEM_OPENWA.md).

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
   - Kategori produk disalin ke baris order ketika pesanan runtime dibuat. Riwayat impor lama tanpa salinan kategori tetap tidak diklasifikasi ulang. Conversion rate masih memerlukan sumber trafik yang disepakati, sedangkan multi-penjual dan komisi memerlukan persetujuan model bisnis. Jangan menampilkan angka hasil perkiraan sebagai metrik nyata.

4. **Inventory dan pencatatan stok**
   - Admin dengan izin Marketplace mendaftarkan produk dan mencatat penyesuaian stok. Setiap perubahan dicatat ke ledger stok tenant melalui transaksi server.


## Runtime dan kondisi awal

- Runtime Marketplace membaca dan menulis data dari Supabase per tenant. Tenant baru boleh memulai dengan katalog kosong; ketiadaan batch impor arsip tidak memblokir tampilan maupun transaksi.
- Admin mengisi produk pertama secara manual melalui tab Persediaan. Pesanan dan perubahan stok menggunakan RPC tenant-scoped dengan idempotensi dan transaksi stok.
- Impor katalog/riwayat lama merupakan jalur opsional yang terpisah, berada di balik feature flag khusus, dan tidak wajib untuk mengaktifkan runtime.
- Data Firestore tidak disalin. Pengujian memakai tenant dan produk sintetis, lalu membersihkan fixture setelah pengujian.
