# Kapasitas ruang kunjungan

Admin dapat mengatur nama, kapasitas, dan status ruang pada Asrama → Kunjungan Wali. Kapasitas menghitung satu santri dan seluruh nama pengunjung. Pengajuan menunggu persetujuan, disetujui, dan sedang berlangsung memakai kapasitas selama rentang waktunya.

Tanpa ruang terkonfigurasi, alur kunjungan lama tetap berjalan. Ruang pertama mengaktifkan pemilihan ruang untuk semua pengajuan baru. Selesaikan atau batalkan kunjungan mendatang yang belum memiliki ruang sebelum menambahkan ruang pertama. Pengurangan kapasitas dan penonaktifan ruang ditolak selama masih ada reservasi mendatang yang aktif.

Perubahan ruang memerlukan izin pengelolaan ruang dan akses kontak kunjungan. Pemeriksaan kapasitas dilakukan di database untuk semua jalur pengajuan, termasuk jalur lama. Penguncian per pesantren mencegah reservasi bersamaan melampaui kapasitas. Riwayat perubahan ruang menyimpan identitas pelaku dan kunci permintaan.

## Rilis dan verifikasi

Terapkan migrasi `20270801000000_boarding_visit_space_capacity.sql` sebelum menjalankan versi aplikasi ini. Tidak ada pengisian ruang atau perubahan reservasi lama secara otomatis. Uji pengajuan bersamaan, batas kapasitas, pembatalan, hak Wali dan Admin, serta isolasi antar-pesantren di lingkungan uji sebelum aktivasi ruang. Bila aplikasi perlu dikembalikan, pertahankan migrasi dan selesaikan reservasi aktif sebelum merencanakan perubahan skema lanjutan.
