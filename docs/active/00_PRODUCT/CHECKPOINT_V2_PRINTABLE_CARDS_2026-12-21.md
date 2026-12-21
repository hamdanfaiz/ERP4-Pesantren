# Checkpoint V2 — cetak kartu

- Pratinjau kartu santri, alumni dan dompet menggunakan identitas lembaga serta data yang sudah tercatat. Dua pilihan warna memakai ukuran kartu 85,6 × 54 mm.
- Cetak santri mendukung profil dan halaman daftar. Alumni mendukung hasil pencarian hingga 100 kartu. Kartu dompet memilih dompet aktif.
- QR dompet hanya berisi referensi dompet untuk memilih dompet pada POS berizin. Pemindaian tidak memproses pembayaran atau mengubah saldo.
- Izin cetak terpisah mengikuti izin tab dan kolom identitas. Tidak ada perubahan data atau migrasi database.
- TypeScript, pengujian RBAC dan cetak Chrome sintetis diperiksa lokal. Uji cetak fisik, foto berizin dan penerbitan kartu dengan riwayat masih memerlukan peninjauan.
