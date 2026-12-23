# Prasyarat migrasi VQE, 24 Desember 2026

Target pemeriksaan `vqemuyzveuirlkvdggjd` pada sumber `32f746bdee1c136c67f91cb9b466e91be5327cbf`. SQL [preflight](VQE_PENDING_MIGRATIONS_READ_ONLY_PREFLIGHT.sql) dijalankan melalui koneksi TLS dengan CA Supabase dan transaksi `READ ONLY`. Hasil hanya memuat agregat dan keberadaan objek. Tidak ada perubahan staging atau Production.

| Pemeriksaan | Hasil |
|---|---|
| Ledger migrasi | 283 versi |
| Referensi kategori inventaris tanpa pasangan pada tenant yang sama | 0 |
| Referensi kategori inventaris dengan domain selain `ga_inventory_category` | 0 |
| Tenant dengan admin aktif | 1 |
| Bucket desain kartu sudah terbuka untuk publik | Tidak |
| Tabel penempatan ruang kunjungan, bahan dapur, pengadaan, perjalanan armada, dan pustaka desain kartu | Belum ada |

Tabel yang belum ada berasal dari rangkaian migrasi tertunda. Konflik nama ruang dan pengadaan bahan dapur perlu diuji setelah migrasi pendahulunya tersedia pada salinan terisolasi. Hasil nol pada referensi inventaris belum membuktikan seluruh data aman dimigrasikan.

Jalankan [SQL](VQE_PENDING_MIGRATIONS_READ_ONLY_PREFLIGHT.sql) pada proyek VQE melalui SQL Editor dalam transaksi `BEGIN READ ONLY` dan `ROLLBACK`, atau gunakan klien PostgreSQL dengan TLS terverifikasi. Jika suatu kolom atau tabel prasyarat tidak ada, hentikan pemeriksaan dan tinjau perbedaan skema. Simpan hanya hasil agregat.

Sebelum penerapan, tinjau seluruh 38 migrasi tertunda, cadangkan dan uji pemulihan VQE pada lingkungan terisolasi yang disetujui, kemudian jalankan urutan migrasi pada salinan tersebut. Periksa konflik pengadaan aktif, indeks unik, kategori dan batas akses. Ulangi preflight tepat sebelum penerapan. Penerapan ke VQE memerlukan persetujuan tersendiri. Pemeriksaan ini tidak mencakup perubahan Production atau pembuktian pemulihan.
