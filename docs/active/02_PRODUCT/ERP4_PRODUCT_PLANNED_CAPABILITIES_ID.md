# Peta status dan kapabilitas rencana ERP4 Pesantren V2

- **Tanggal:** 28 Desember 2026
- **Source kandidat:** PR #623, kode fungsional head `62b7cce3a20395069a95fc8f34954ce540bc80f7`. PR masih draft dan belum masuk `main`.
- **Pendamping katalog:** [Katalog kemampuan produk](ERP4_PRODUCT_CAPABILITY_CATALOG_ID.md)
- **Acuan:** [PRD V2](PRD_V2_COMPETITIVE_GAP.md), [Goal V2](../00_PRODUCT/GOAL_V2_COMPETITIVE_ADVANCEMENT.md), [register penerimaan](../00_PRODUCT/V2_ACCEPTANCE_REGISTER.md)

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
| Integrasi pembayaran dan pelaporan resmi | Tagihan, loket, simulator dan adapter Virtual Account tersedia pada jalur terkait. Integrasi provider nyata dikeluarkan dari rilis awal dan harus tetap fail-closed. | Provider nyata pada tahap terpisah, serta pertukaran data pajak atau pemerintah sesuai format resmi. | Persetujuan cakupan terpisah, pilihan provider/format, perjanjian, kredensial lingkungan yang tepat, sandbox, validasi notifikasi, rekonsiliasi dan tinjauan petugas. |
| Identitas dan LMS eksternal | Akun ERP4, kelas, peserta dan LMS internal tersedia. | SSO serta sinkronisasi Moodle atau sistem eksternal lain. | Tetapkan pemilik identitas, pemetaan akun/peran/kelas, siklus cabut akses, konflik, serta uji tenant. |
| Perangkat ujian dan gerbang | CBT dan presensi per domain memiliki alur di aplikasi. | Mode ujian yang mengikat perangkat atau jaringan lokal dan koneksi perangkat gerbang. | Pilih perangkat, uji kapasitas dan waktu, kegagalan koneksi, duplikasi, keamanan serta rekonsiliasi. |
| Operasi tanpa jaringan | Beberapa antrean dan mekanisme pemulihan koneksi tersedia untuk alur tertentu. | POS luring dan sinkronisasi lintas perangkat dengan penyelesaian konflik. | Batasi jenis transaksi, uji replay idempoten, keamanan perangkat, konflik, rekonsiliasi dan pemulihan. |
| Dokumen dan tanda tangan | Pusat Dokumen, berkas privat, review, templat surat dan keluaran cetak tersedia. | OCR, pencarian isi dokumen, retensi otomatis dan integrasi tanda tangan elektronik tersertifikasi. | Tetapkan dasar kebijakan, privasi, masa simpan, akurasi OCR, pemilihan penyedia dan validasi dokumen. |
| Marketplace | Katalog, stok dan pesanan memiliki dasar implementasi. | Multi-penjual dan komisi. | Pemilik produk menetapkan model bisnis, peran penjual, biaya, penyelesaian, retur dan pembatalan. |
| Kepatuhan dan privasi | Tiket bantuan dengan riwayat status, audit dan pencatatan permintaan tertentu tersedia. | Otomasi jadwal retensi dan pemenuhan permintaan hak data secara end-to-end. | Setujui kebijakan lembaga, dasar hukum, verifikasi pemohon, penanggung jawab, bukti audit dan mekanisme pemulihan. |
| Pemasangan mandiri | Source memuat konfigurasi deployment yang dikelola pelanggan. | Kesiapan operasional untuk instalasi lokal atau jaringan tertutup. | Buktikan backup/restore, pembaruan, observabilitas, keamanan, kapasitas dan dukungan pada profil deployment yang dipilih. |

Daftar ini mengembangkan area kandidat yang dijelaskan lebih lengkap dalam [matriks gap PRD V2](PRD_V2_COMPETITIVE_GAP.md#4-matriks-kemampuan-dan-gap). Keberadaan fondasi yang berdekatan tidak berarti seluruh perluasan sudah selesai.

## Perluasan Rencana V2 yang belum tersedia sebagai kemampuan umum

Perluasan pada tabel berikut boleh dimasukkan ke website, flyer, poster, atau konten media sosial pada bagian yang jelas diberi label **Rencana V2**. Beberapa area sudah memiliki kemampuan dasar di ERP4, tetapi perluasan yang tercantum belum siap digunakan sebagai kemampuan umum. Jangan menampilkannya sebagai menu aktif, fitur yang sudah dapat didemokan, atau layanan yang tersedia untuk dibeli. Status ini tidak menjanjikan tanggal rilis.

| Area atau modul | Penempatan yang direncanakan | Kemampuan yang dipertimbangkan | Batas status |
|---|---|---|---|
| Pengadaan terpadu | Facilities, terhubung ke Finance dan Accounting | Permintaan pembelian, pemeriksaan anggaran, vendor, pesanan pembelian, penerimaan barang, pencocokan tagihan, dan jejak persetujuan. | Dasar permintaan, PO dan penerimaan tersedia. PR #628 menambahkan tautan PO yang diterima ke rancangan utang pemasok Accounting; jurnal tetap menunggu pemeriksaan dan posting manual. Alur PR–PO–penerimaan–faktur–pembayaran secara utuh masih memerlukan UAT proses dan akuntan. |
| Konseling dan pendampingan rahasia | Pendampingan & Konseling di Academic & Boarding | Catatan sesi rahasia, petugas yang ditugaskan, persetujuan, ringkasan terpilih, asesmen digital/PMB, buku pribadi siswa, deteksi dini, program layanan, janji, mediasi, kunjungan rumah, dan rujukan. | Source berisi sesi privat, penugasan konselor, persetujuan, ringkasan terpilih, koreksi append-only, audit bulanan, lampiran privat, asesmen AKPD dan **Penelusuran Minat dan Bakat (PMB)**, program/layanan, janji, status kasus/rujukan terstruktur, klasifikasi individu/mediasi/kunjungan rumah per santri, laporan beban agregat, serta perubahan baru untuk buku pribadi lintas modul dan laporan deteksi dini. Buku pribadi hanya menyajikan bidang yang diizinkan; ringkasan kasus tidak mencakup catatan mentah, diagnosis, atau kontak wali. Indikator risiko memakai ambang transparan untuk peninjauan manusia dan bukan diagnosis atau keputusan otomatis. Semua 352 migrasi source hingga `20271006000000` tercatat cocok di VQE/PTSAS; perubahan baru tidak memerlukan migrasi skema. **PPDB** tetap penerimaan peserta didik baru. Kebijakan lembaga: konselor yang ditugaskan per kasus serta Admin/SuperAdmin berizin tenant boleh membaca catatan mentah; Santri dan Wali terpilih harus menyetujui sebelum sesi dan hanya menerima ringkasan pilihan; retensi belum ditentukan sehingga tidak ada penghapusan otomatis; kunci dikelola Admin/SuperAdmin; kasus mendesak memakai kanal eksternal. Runtime tetap nonaktif. UAT portal dan pemulihan kunci operasional belum terbukti. Berita acara mediasi bersama lintas santri dan integrasi end-to-end tracer karier masih perlu ditinjau. Jangan pasarkan sebagai fitur siap pakai sebelum runtime dan UAT disetujui. |
| Reservasi kunjungan asrama | Asrama | Pilihan waktu dan kapasitas kunjungan, pemeriksaan konflik, persetujuan dan status kedatangan. | Penempatan dan kunjungan memiliki dasar; pengaturan slot kapasitas serta UAT pengasuh masih menjadi rencana/gerbang penerimaan. |
| Menu sesuai kebutuhan diet dan alergi | Kitchen | Informasi kebutuhan diet yang disetujui lembaga, peringatan saat memilih menu, peninjauan petugas dan riwayat perubahan. | Saat ini resep dapat mencatat daftar alergen umum dan status tinjauan manual. Sistem belum memiliki profil kebutuhan diet santri, pencocokan menu, verifikasi kandungan atau kontrol kontaminasi silang. Perlu kebijakan data sensitif, persetujuan, pemilik data, hak akses, proses pembaruan dan batas tanggung jawab sebelum dikembangkan atau dipasarkan. |
| Dasbor kustom dan laporan terjadwal | Dashboard, Finance dan Accounting | Widget menurut peran, laporan berkala, penerima, waktu pengiriman, status berhasil/gagal, dan pengiriman ulang yang tidak menggandakan hasil. | Dasbor, widget, ekspor dan laporan keuangan sudah memiliki dasar. Penjadwalan/pengiriman dan konfigurasi lanjutan tidak boleh disebut siap sebelum diuji. |
| Pajak dan pelaporan resmi | Accounting dan HCM | Validasi format pertukaran resmi, ringkasan rekonsiliasi, serta dukungan alur pajak yang disepakati. | Register dan alat bantu perhitungan tertentu ada. Kesesuaian aturan serta format resmi harus dikonfirmasi oleh petugas berwenang untuk periode berlaku. |
| Penyedia pembayaran tambahan | Finance dan Accounting | Tambahan metode/penyedia pembayaran, verifikasi notifikasi, pencocokan transaksi, dan rekonsiliasi. | Adapter yang ada tidak membuktikan akun merchant atau koneksi bank aktif. Penyedia, biaya, kontrak dan sandbox menunggu keputusan. |
| SSO dan Moodle | Pengguna, LMS dan kelas | Login terpusat serta sinkronisasi identitas, kelas, pengajar dan peserta dengan sistem eksternal yang dipilih. | LMS internal sudah ada. Integrasi Moodle/SSO belum boleh dipresentasikan sebagai tersedia tanpa pemetaan peran, pencabutan akses dan uji sinkronisasi. |
| CBT dengan perangkat atau jaringan terbatas | CBT | Mode ujian pada jaringan lokal atau perangkat tertentu, pemulihan koneksi dan perlindungan terhadap pengulangan jawaban. | CBT online sudah ada. Penguncian perangkat, LAN, kapasitas serentak dan pemulihan gangguan perlu rancangan serta uji tersendiri. |
| Integrasi perangkat gerbang | Presensi akademik, pegawai atau asrama sesuai kebutuhan | Pengambilan catatan perangkat, pencocokan identitas, deteksi duplikasi, dan rekonsiliasi dengan presensi aplikasi. | Presensi per domain sudah memiliki dasar. Tidak ada janji dukungan perangkat tertentu sebelum pemilihan dan pengujian perangkat. |
| POS tanpa jaringan | Koperasi dan kantin | Antrean transaksi lokal yang terbatas, sinkronisasi terurut, kontrol saldo/stok dan penanganan konflik. | Bukan fitur POS offline yang siap dipakai. Kebijakan transaksi sensitif, keamanan perangkat, batas saldo, idempotensi dan rekonsiliasi harus disetujui serta diuji dahulu. |
| OCR, pencarian dokumen dan tanda tangan elektronik | Dokumen digital dan surat | Ekstraksi teks untuk peninjauan, pencarian isi berkas, masa retensi otomatis dan integrasi penyedia tanda tangan yang dipilih. | Pusat dokumen, surat dan cetak tersedia. OCR memerlukan evaluasi ketepatan/privasi; tanda tangan tersertifikasi bergantung pada penyedia dan prosedur yang disetujui. |
| Pengelolaan talenta | HCM dan penggajian | Perluasan direktori pegawai ke rekrutmen, sasaran kerja dan penilaian kinerja. | Jabatan, pegawai dan beberapa alur HRIS sudah ada. Cakupan rekrutmen/KPI dan kebijakan penilaian perlu dikonfirmasi pemilik proses. |
| Marketplace multi-penjual | Marketplace | Akun penjual, katalog per penjual, komisi, penyelesaian dana, retur dan pembatalan. | Katalog dan pesanan memiliki dasar. Model bisnis dan tanggung jawab operasional belum diputuskan. |
| Pengelolaan privasi dan retensi | Dokumen, komunikasi dan administrasi | Jadwal retensi, permintaan akses/koreksi/penghapusan yang terverifikasi, pelacakan keputusan dan audit. | Tiket dan audit yang ada bukan bukti bahwa seluruh kewajiban privasi sudah otomatis terpenuhi. Kebijakan lembaga dan penanggung jawab diperlukan. |
| Instalasi lokal atau jaringan tertutup | Deployment dan operasi TI lembaga | Paket instalasi yang dapat dipelihara, pemulihan, pemantauan dan pembaruan untuk kebutuhan lingkungan khusus. | Source berjalan pada arsitektur web saat ini. Kesiapan dukungan on-premise harus dibuktikan lewat backup/restore, keamanan, kapasitas dan prosedur pembaruan. |

**Aturan penamaan:** sebut baris di atas sebagai *rencana*, *kandidat* atau *sedang dikaji* sesuai bukti. Jangan menggambarkan alur disiplin yang ada sebagai konseling rahasia, daftar pilihan penyedia sebagai integrasi aktif, atau antrean luring terbatas sebagai POS offline siap operasional.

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

