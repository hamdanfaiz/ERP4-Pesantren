# Navigasi modul responsif

Sidebar menampilkan modul utama. Di dalam modul, kelompokkan fungsi terkait sebagai submodul dan tampilkan kategori aktif di area kerja.

- Pada layar lebar, pilihan submodul berada di bagian atas dan kategori di sisi area kerja.
- Pada layar sempit, gunakan pilihan submodul dan kategori secara berurutan. Area kerja menggunakan lebar yang tersedia.
- Modul dengan satu kelompok cukup menampilkan kategori. Pertahankan nama fungsi, status pilihan, dan urutan yang masuk akal.
- Tampilkan hanya bagian yang diizinkan bagi pengguna. Pergantian submodul mengingat kategori terakhir selama halaman terbuka.

Accounting dan Finance & Billing menggunakan pengelompokan sesuai fungsi. Pola bersama juga digunakan pada modul lain seperti Akademik, Tahfidz, HRIS, Dokumen Digital, dan Asrama. Dapur dan Pengadaan memakai navigasi yang sama.

Verifikasi tata letak dan perpindahan kategori dengan `node scripts/test-hierarchical-navigation-browser.mjs`. Pemeriksaan izin dan alur transaksi tetap mengikuti pengujian masing-masing modul.
