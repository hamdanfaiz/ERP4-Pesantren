# Navigasi modul V2

## Perubahan

- Menu Accounting memakai nama baru pada sidebar. ID modul dan izin tetap sama.
- Accounting menampilkan bagian buku, laporan, pengaturan dan jurnal lintas modul dalam navigasi vertikal sesuai izin. Bagian anggaran tetap dapat diakses dari navigasi yang sama.
- Finance & Billing memisahkan daftar tagihan, loket, pembebasan, umur tagihan, potongan dan beasiswa, mutasi per santri, pengingat, laporan penerimaan dan pengaturan referensi.
- Akademik, SDM dan Tahfidz memakai navigasi bagian yang sama. Layar kecil memakai pilihan bagian.
- Tidak ada perubahan skema, transaksi, konfigurasi runtime atau izin.

## Verifikasi

Pemeriksaan TypeScript dan build dilakukan secara lokal. Pengujian navigasi browser diperluas untuk memeriksa perpindahan bagian dan pilihan sesuai izin di lingkungan uji. Hasil CI PR menjadi bukti tambahan sebelum penggabungan.

## Sisa Goal V2

Lanjutkan pengujian alur cetak dan integrasi laporan, lalu tinjau gap operasional PRD V2 berdasarkan kebutuhan pilot. Pengujian produksi dan penerbitan skema tetap memerlukan prosedur rilis tersendiri.
