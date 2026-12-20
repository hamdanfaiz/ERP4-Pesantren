# Navigasi, laporan, dan pertukaran data

## Navigasi dan akun

Sidebar mengambang dapat diciutkan. Preferensi tampilan disimpan di perangkat. Pada layar kecil, tombol navigasi di navbar membuka panel sementara. Nama dan peran pengguna berada di menu akun pada navbar bersama tombol keluar. Daftar modul tetap mengikuti izin pengguna.

## Koneksi dan penyimpanan

Indikator navbar memeriksa koneksi browser dan kesiapan layanan aplikasi secara berkala. Saat layanan tersedia, operasi dikirim ke server. Operasi luring yang sudah didukung dapat masuk antrean perangkat dan disinkronkan ketika layanan pulih. Penyimpanan memerlukan sesi yang masih berlaku, dukungan penyimpanan aman browser, serta referensi yang telah tersedia di perangkat. Konflik atau penolakan ditampilkan untuk ditinjau. Modul lain memerlukan koneksi untuk membaca atau menyimpan data.

## Cetak dan unduh

Pada halaman dengan tabel yang mendukung laporan, buka **Cetak & unduh halaman**. Pilih tabel bila tersedia lebih dari satu, lalu gunakan Cetak, PDF, atau Excel. Hasil mengikuti halaman dan filter yang sedang terlihat. Laporan khusus yang sudah tersedia tetap dapat digunakan melalui menu masing-masing modul.

## Impor dan ekspor Master Data

Buka **Master Data → Impor & Ekspor**. Pilih Santri, Gedung, Kamar, atau Kelas sesuai izin akun. Untuk impor, unduh templat CSV, isi kolom, lalu unggah untuk memeriksa hasil sebelum menyimpan. Setiap berkas dibatasi 250 baris. Data dengan ID yang sudah ada dilewati. Ekspor data identitas dan kontak memerlukan izin tambahan dan konfirmasi.

## Pemeriksaan pengembangan

Jalankan `npm run lint`, `npm run build`, `npm run test:ui-copy`, dan `npm run test:ui-modernization-browser`. Pengujian browser memerlukan Chrome atau Chromium. Variabel `CHROME_BIN` dapat menunjuk ke executable yang digunakan. Uji browser memakai data sintetis dan layanan kesiapan lokal.
