# Pengadaan Sarana dan Prasarana

Permintaan dapat memuat barang inventaris atau jasa. Pilih badan hukum dan barang dari katalog inventaris untuk menautkan penerimaan ke stok. Barang atau jasa lain dicatat melalui uraian.

1. Pemohon mengajukan permintaan beserta baris dan jumlah.
2. Pemeriksa yang berbeda memilih pemasok badan hukum dan harga setiap baris. Persetujuan membuat draf pesanan. Penolakan memerlukan alasan.
3. Petugas menerbitkan pesanan, lalu mencatat penerimaan penuh atau sebagian. Barang yang terhubung ke inventaris menambah stok secara atomik. Jasa dicatat sebagai penerimaan tanpa mutasi stok.
4. Pesanan yang belum menerima barang dapat dibatalkan dengan alasan. Riwayat tindakan tetap tersimpan.

Pemasok menggunakan daftar bersama utang Accounting. Penambahan dari Pengadaan memerlukan izin pengelolaan Accounting dan izin pemeriksaan pengadaan. Penerimaan barang memerlukan izin mutasi stok. Harga memerlukan izin kolom pengadaan.

Penerimaan tidak otomatis membuat tagihan, pembayaran, atau jurnal. Catat kewajiban melalui Accounting setelah dokumen pemasok diperiksa untuk mencegah pencatatan ganda.

Migrasi `20270802000000_ga_procurement_workflow.sql` bersifat tambahan. Uji permintaan dua petugas, penolakan, penerimaan sebagian, pengulangan, batas tenant dan pembatalan pada staging sebelum rilis. Konfigurasi General Affairs yang sudah ada tetap berlaku.
