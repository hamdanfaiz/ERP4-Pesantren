# Indeks Modul ERP4 Pesantren

Indeks ini mengikuti susunan sidebar aktif di `src/components/Sidebar.tsx`. Nama menu menunjukkan area kerja; akses tiap modul, tab, field, dan tindakan tetap mengikuti RBAC akun. Ketersediaan runtime juga dapat bergantung pada konfigurasi tenant. Karena itu, daftar menu tidak dengan sendirinya membuktikan bahwa suatu layanan aktif pada lingkungan tertentu.

## Modul utama

| Kelompok sidebar | Menu | Cakupan |
|---|---|---|
| Core Modul | Dashboard | Ringkasan data terotorisasi, widget, tren dan keluaran laporan. Detail: [Dashboard](DASHBOARD.md). |
| Core Modul | Master Data | Entitas, struktur, referensi bersama, penomoran, dan audit. |
| Core Modul | Users | Akun, role, izin modul, tab, field dan tindakan. |
| Core Modul | Pengaturan | Profil lembaga dan pengaturan tenant yang tersedia. Detail provider: [Integrasi Layanan](INTEGRATION_SETTINGS.md). |
| Academic & Boarding | PPDB | Pendaftaran, seleksi, dokumen, jadwal wawancara dan onboarding. Detail: [PPDB](PPDB.md). |
| Academic & Boarding | CBT | Bank soal, penugasan ujian, attempt, jawaban dan hasil. |
| Academic & Boarding | Tahfidz | Halaqah, setoran, target, penilaian, jadwal, portal wali dan leaderboard sesuai data serta izin. |
| Academic & Boarding | Boarding | Penempatan, izin, kedisiplinan, presensi dan fasilitas asrama. Detail: [Log gerbang](BOARDING_GATE_EVENTS.md). Log pindai CSV tetap terpisah dari status Kehadiran Malam. |
| Academic & Boarding | Academic | Kalender, kelas, kurikulum, penilaian dan rapor. |
| Academic & Boarding | LMS | Kelas, materi dan penugasan pembelajaran. |
| Academic & Boarding | Library | Katalog, peminjaman, pengembalian, denda dan integrasi tagihan sesuai kebijakan. |
| Operations | Finance | Tagihan, pembayaran, loket, pembebasan, beasiswa, mutasi dan laporan tagihan. Detail: [Loket](FINANCE_CASHIER.md), [Portal tagihan](FINANCE_BILL_PORTAL.md), [Pengingat](FINANCE_BILL_EMAIL.md). |
| Operations | Accounting | COA, jurnal, buku besar, laporan keuangan, pajak, dana dan rekonsiliasi. Detail: [Panduan Accounting](FINANCE_ACCOUNTING_USER_GUIDE.md) dan [Laporan](ACCOUNTING_REPORTS_AND_TAX.md). |
| Operations | Communications | Pengumuman, pengiriman, komunikasi wali dan permintaan privasi. |
| Operations | Clinic | Catatan kunjungan, tindak lanjut dan persediaan kesehatan berizin. |
| Operations | Canteen | Katalog penjualan, stok dan transaksi koperasi/kantin sesuai izin. |
| Operations | Laundry | Layanan dan status cucian santri. |
| Operations | Kitchen | Menu, resep, bahan habis pakai, kebutuhan produksi dan tinjauan alergen. Bahan dapur dipisahkan dari stok Facilities. Detail: [Perencanaan Kitchen](GA_KITCHEN_PLANNING.md) dan [stok Kitchen serta artwork kartu](KITCHEN_STOCK_AND_CARD_ARTWORK.md). |
| Operations | Fleet & Logistics | Kendaraan, logistik, perjalanan dan pemeliharaan dengan akses khusus. |
| Resource Management | Multi-unit | Unit lembaga, batas data dan konsolidasi yang diizinkan. |
| Resource Management | HCM | Pegawai, referensi jabatan, jadwal, presensi dan pengelolaan SDM. Detail: [HCM](HRIS.md). |
| Resource Management | Facilities | Aset, peralatan, persediaan housekeeping, pemeliharaan dan pemesanan fasilitas. Detail: [Aset](ASSET_MANAGER.md) dan [Pengadaan](PROCUREMENT.md). Peralatan dapur dapat dikelola sebagai aset; bahan makanan dan bahan habis pakai tetap pada Kitchen. |
| Resource Management | E-Document | Surat masuk/keluar/internal, alur telaah, templat, arsip dan lampiran privat. Detail: [Dokumen Digital](DOCUMENT_MANAGER.md). Tab berkas saat ini menampilkan PDF untuk telaah manual; ekstraksi OCR otomatis belum tersedia. Persetujuan workflow bukan tanda tangan elektronik tersertifikasi. |
| Relation & Ecosystem | Alumni | Direktori, tracer study, kegiatan dan kartu alumni. |
| Relation & Ecosystem | Donor | Relasi dan pengelolaan dukungan donor sesuai izin. |
| Relation & Ecosystem | ZIZWAF | Penerimaan, kampanye, penyaluran, bukti dan rekonsiliasi sesuai kebijakan. |
| Relation & Ecosystem | Marketplace | Katalog, stok dan pesanan tenant. Model multi-penjual dan komisi memerlukan keputusan bisnis tersendiri. Detail: [Marketplace](MARKETPLACE.md). |
| Analytics | Research Center | Ringkasan dan analitik tenant-scoped. Prediksi AI tidak boleh dianggap aktif atau akurat tanpa pilot serta evaluasi yang disetujui. Detail: [Intelligence](EXECUTIVE_INTELLIGENCE.md). |

## Arsitektur dan cara membaca status

- Aplikasi memakai frontend React/TypeScript dan API server pada `server.ts`; integrasi operasional aktif beralih ke Supabase. Detail sistem yang direncanakan dan sudah tersedia ada pada [Katalog kemampuan produk](../02_PRODUCT/ERP4_PRODUCT_CAPABILITY_CATALOG_ID.md) serta [kapabilitas yang direncanakan](../02_PRODUCT/ERP4_PRODUCT_PLANNED_CAPABILITIES_ID.md).
- API memeriksa sesi, tenant dan izin sebelum membaca atau menulis. RLS, fungsi database dan pemeriksaan aplikasi saling melengkapi; label menu bukan batas keamanan.
- Jangan menyimpulkan fitur siap digunakan dari komponen UI atau file migrasi saja. Periksa [matriks runtime](../00_PRODUCT/MODULE_RUNTIME_FLAG_MATRIX.md), bukti tes, status migrasi pada lingkungan tujuan, dan hasil UAT yang sesuai.
- Fixture dan data sintetis dipakai untuk pengujian. Jangan menyajikannya sebagai data lembaga sebenarnya.
- Dokumen ini bukan klaim bahwa seluruh modul telah diterapkan di Production atau diterima pengguna.
