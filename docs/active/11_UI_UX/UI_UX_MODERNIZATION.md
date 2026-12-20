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

## Aset banner

`src/assets/pesantren-campus-banner.jpg` dibuat dengan alat imagegen bawaan dan dikompresi ke JPEG untuk penggunaan web. Prompt yang digunakan

> Use case: photorealistic-natural. Asset type: wide website hero background for an Indonesian pesantren education management platform. Create a premium editorial architectural photograph of a contemporary Indonesian Islamic boarding school campus, elegant warm sandstone and cream plaster, shaded arched colonnade and restrained Islamic architectural details, lush tropical garden and a subtle distant courtyard, soft early morning sunlight, calm professional atmosphere, realistic natural photography. Wide horizontal panoramic composition, architecture and foliage concentrated toward the right half, left half softly lit and visually quiet with subtle architectural depth for overlay text. No people, no lettering, no logos, no text, no interface, no watermark. High-end architectural magazine photography, natural muted forest-green and warm cream palette.
