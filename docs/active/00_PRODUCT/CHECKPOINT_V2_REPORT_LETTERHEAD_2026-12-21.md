# Checkpoint V2 — kop laporan

## Cakupan

- Menambahkan kop teks dari profil lembaga pada cetak dan PDF laporan halaman, rapor terbit, rekap rapor kelas serta kuitansi tagihan. Laporan keuangan memakai nama badan hukum yang dipilih. Kontak profil lembaga digunakan bila namanya cocok.
- Identitas diambil dari pengaturan lembaga yang sudah ada. Templat surat khusus pengguna, logo, versi templat, kartu dan penerbitan kelompok masih memerlukan pengerjaan berikutnya.
- Tidak ada perubahan skema, transaksi, izin atau konfigurasi lingkungan.

## Verifikasi

- `npm run lint`, `npm run test:accounting-report-export` dan `npm run build` lulus lokal.
- `node scripts/test-report-download-browser.mjs` lulus pada Chrome headless dengan profil sementara. Uji memeriksa kop pada pratinjau cetak, metadata PDF, serta unduhan laporan sintetis.
- UAT dengan data dan pengaturan lembaga pada staging masih diperlukan.

## Kelanjutan

1. Integrasikan logo yang disetujui pada templat surat, rapor dan kartu. Periksa kewenangan pengirim serta ukuran cetak.
2. Lengkapi alur penerbitan dan versi templat, lalu jalankan pengujian hak akses dan keluaran per lembaga.
3. Lanjutkan gerbang Goal V2 untuk laporan, gap operasional, regresi dan UAT.
