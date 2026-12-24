# Peta status dan kapabilitas rencana ERP4 Pesantren V2

**Tanggal:** 24 Desember 2026  
**Pendamping katalog:** [Katalog kemampuan produk](ERP4_PRODUCT_CAPABILITY_CATALOG_ID.md)  
**Acuan:** [PRD V2](PRD_V2_COMPETITIVE_GAP.md), [Goal V2](../00_PRODUCT/GOAL_V2_COMPETITIVE_ADVANCEMENT.md), [register penerimaan](../00_PRODUCT/V2_ACCEPTANCE_REGISTER.md)

Dokumen ini membantu tim produk dan konten membedakan kemampuan ERP4 yang sudah ditemukan dalam source, pekerjaan yang membutuhkan aktivasi atau konfigurasi, dan rencana pengembangan. Katalog utama menjelaskan modul serta alur yang sudah ada. Dokumen ini hanya merangkum bagian yang belum layak dipasarkan sebagai kemampuan umum.

## Cara membaca status

| Status | Makna | Cara menyebut di materi publik |
|---|---|---|
| Ada di source | UI, API, skema atau dokumentasi menunjukkan kemampuan sejenis. Ini belum membuktikan fitur aktif pada setiap instalasi atau telah diterima pengguna. | Tunjukkan melalui demo yang sudah diuji. Hindari klaim kesiapan luas tanpa bukti runtime dan penerimaan. |
| Bergantung konfigurasi | Memerlukan flag runtime, migrasi, data referensi, izin, kredensial atau penyedia eksternal. | Jelaskan prasyaratnya. Tampilkan sebagai kemampuan tersedia setelah konfigurasi dan pengujian. |
| Rencana / kandidat | Perluasan belum memiliki bukti kemampuan ujung ke ujung atau masih menunggu keputusan proses/pilot. | Sebut sebagai arah pengembangan. Jangan sajikan sebagai menu aktif atau fitur yang dapat dibeli sekarang. |
| Perlu keputusan | Kebijakan, penyedia, perangkat, cakupan privasi atau model bisnis belum diputuskan. | Jangan menjanjikan jadwal, vendor atau perilaku sampai keputusan dicatat. |

Pemisahan ini menjaga agar daftar roadmap tidak membuat menu rencana terlihat seolah-olah sudah dibangun. Jangan menambahkan placeholder navigasi hanya demi menampilkan roadmap.

## Kapabilitas rencana

| Area rencana | Kemampuan ERP4 yang sudah menjadi dasar | Perluasan yang masih direncanakan atau perlu diverifikasi | Syarat sebelum dipasarkan sebagai tersedia |
|---|---|---|---|
| Laporan dan analitik lanjutan | Ringkasan, tren, laporan keuangan, ekspor dan preferensi widget memiliki dasar pada source. | Pengiriman laporan terjadwal serta proyeksi atau analitik prediktif yang lebih luas. | Uji sumber angka, cakupan izin, jadwal, kegagalan pengiriman, akurasi dan kebutuhan beban. |
| Integrasi pembayaran dan pelaporan resmi | Tagihan, loket, adapter Virtual Account, simulasi dan beberapa register pajak tersedia pada jalur terkait. | Penyedia pembayaran tambahan dan pertukaran data pajak atau pemerintah sesuai format resmi. | Pilih penyedia dan format, selesaikan perjanjian, sandbox, validasi notifikasi, rekonsiliasi dan tinjauan petugas. |
| Identitas dan LMS eksternal | Akun ERP4, kelas, peserta dan LMS internal tersedia. | SSO serta sinkronisasi Moodle atau sistem eksternal lain. | Tetapkan pemilik identitas, pemetaan akun/peran/kelas, siklus cabut akses, konflik, serta uji tenant. |
| Perangkat ujian dan gerbang | CBT dan presensi per domain memiliki alur di aplikasi. | Mode ujian yang mengikat perangkat atau jaringan lokal dan koneksi perangkat gerbang. | Pilih perangkat, uji kapasitas dan waktu, kegagalan koneksi, duplikasi, keamanan serta rekonsiliasi. |
| Operasi tanpa jaringan | Beberapa antrean dan mekanisme pemulihan koneksi tersedia untuk alur tertentu. | POS luring dan sinkronisasi lintas perangkat dengan penyelesaian konflik. | Batasi jenis transaksi, uji replay idempoten, keamanan perangkat, konflik, rekonsiliasi dan pemulihan. |
| Dokumen dan tanda tangan | Pusat Dokumen, berkas privat, review, templat surat dan keluaran cetak tersedia. | OCR, pencarian isi dokumen, retensi otomatis dan integrasi tanda tangan elektronik tersertifikasi. | Tetapkan dasar kebijakan, privasi, masa simpan, akurasi OCR, pemilihan penyedia dan validasi dokumen. |
| Marketplace | Katalog, stok dan pesanan memiliki dasar implementasi. | Multi-penjual dan komisi. | Pemilik produk menetapkan model bisnis, peran penjual, biaya, penyelesaian, retur dan pembatalan. |
| Kepatuhan dan privasi | Audit dan pencatatan permintaan tertentu tersedia. | Otomasi jadwal retensi dan pemenuhan permintaan hak data secara end-to-end. | Setujui kebijakan lembaga, dasar hukum, verifikasi pemohon, penanggung jawab, bukti audit dan mekanisme pemulihan. |
| Pemasangan mandiri | Source memuat konfigurasi deployment yang dikelola pelanggan. | Kesiapan operasional untuk instalasi lokal atau jaringan tertutup. | Buktikan backup/restore, pembaruan, observabilitas, keamanan, kapasitas dan dukungan pada profil deployment yang dipilih. |

Daftar ini mengembangkan area kandidat yang dijelaskan lebih lengkap dalam [matriks gap PRD V2](PRD_V2_COMPETITIVE_GAP.md#4-matriks-kemampuan-dan-gap). Keberadaan fondasi yang berdekatan tidak berarti seluruh perluasan sudah selesai.

## Ruang lingkup yang sudah tercakup katalog utama

Kemampuan Accounting, laporan keuangan, rapor, surat, kartu santri/alumni, Kitchen, Fleet & Logistics, Facilities, HRIS dan modul pendidikan dijelaskan di katalog utama berdasarkan source yang tersedia. Pekerjaan yang masih diperlukan pada area tersebut dicatat sebagai penyempurnaan dan gerbang penerimaan, bukan sebagai modul baru yang terpisah.

Contoh batas yang perlu dipertahankan:

- Desain kartu dapat disediakan lembaga untuk kemudian ditempeli identitas dari sistem; pilihan unggah desain bukan layanan desain kartu.
- Bahan makanan dan barang habis pakai Kitchen mengikuti inventaris dapur. Barang housekeeping tetap di Facilities, sementara peralatan dapur dicatat sebagai aset.
- Fleet & Logistics memakai register aset yang ada. Pengelompokan menu tidak mengubah kepemilikan atau pencatatan aset.
- Laporan Accounting harus dapat ditelusuri ke jurnal sumber dan tidak boleh mengubah transaksi Finance yang sudah berjalan.
- Navigasi ringkas pada modul bertab panjang adalah penyempurnaan UX lintas modul, bukan perubahan model bisnis atau hak akses.

## Batas klaim dan pemutakhiran

Sebelum menerbitkan website, flyer, poster atau konten sosial media:

1. Cocokkan fitur dengan cabang dan build yang akan ditampilkan.
2. Periksa runtime flag, migrasi, permission, data prasyarat dan integrasi environment tersebut.
3. Pastikan screenshot berasal dari skenario yang benar-benar dijalankan menggunakan data sintetis.
4. Gunakan kata “rencana” untuk kemampuan di tabel roadmap sampai penerimaan membuktikan kesiapan.
5. Perbarui status setelah PR terintegrasi dan skenario terkait lulus. Catat bukti pada [register penerimaan V2](../00_PRODUCT/V2_ACCEPTANCE_REGISTER.md).

Materi promosi tidak menyatakan bahwa semua 29 area PRD, setiap integrasi, sertifikasi, perangkat atau kebijakan tersedia di semua lembaga. Tahap deployment serta UAT lembaga tetap mengikuti pemilik environment dan pengguna yang berwenang.
