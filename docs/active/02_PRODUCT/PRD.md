# Product Requirements Document (PRD) - PesantrenOS Enterprise

> [Penelusuran penerimaan tujuan](../00_PRODUCT/GOAL_ACCEPTANCE_2026-12-20.md) menghubungkan kebutuhan, bukti implementasi, dan batas verifikasi.

> Panduan operasional [Keuangan dan Akuntansi](../10_MODULES/FINANCE_ACCOUNTING_USER_GUIDE.md) mencakup tagihan, loket, VA, jurnal, laporan dan peninjauan pajak. Penyajian kategori nonlaba membandingkan dua laporan yang disetujui memakai satu kebijakan kategori. Pemilihan kebijakan dan pelaporan resmi memerlukan peninjauan pihak berwenang.

> Penelusuran pengembangan dibandingkan Akademu tersedia dalam [audit kemampuan dan panduan operasional 17 Desember 2026](../00_PRODUCT/AKADEMU_CAPABILITY_AUDIT_2026-12-17.md). Gunakan bukti implementasi dan batas verifikasi pada audit tersebut untuk menyusun manual pengguna.

> Tagihan cicilan membagi total per santri ke tanggal jatuh tempo yang dipilih, dengan penerbitan atomik dan pemeriksaan konflik tagihan lama.

> Laporan umur piutang menyajikan saldo menurut kelompok keterlambatan dan mendukung ekspor PDF serta Excel sesuai izin. Posisi historis memerlukan akses buku besar dan rekonsiliasi penerimaan dengan saldo tagihan.

> Laporan penerimaan tagihan menyajikan transaksi buku kas menurut rentang tanggal dan jenis tagihan dengan ekspor PDF serta Excel.

> Peringkat Tahfidz dapat diunduh dalam PDF dan Excel sesuai cakupan akun dan izin ekspor, hingga 5.000 peserta. Ekspor menolak hasil yang tidak lengkap.

> E-Rapor Akademik terbit mendukung ekspor per santri dan rekap per kelas dalam format PDF dan Excel. Rekap kelas memerlukan izin ekspor tersendiri dan mengikuti cakupan wali kelas serta semester terbuka. Hanya rapor terbit yang masih sesuai kelas publikasinya yang disertakan.

> Laporan arus kas tidak langsung untuk profil nonlaba dimulai dari surplus atau defisit operasi menurut kebijakan penyajian. Penyesuaian nonkas, modal kerja, dan reklasifikasi dicatat dengan referensi, dicocokkan dengan arus kas operasi terklasifikasi, dan disetujui pengguna lain. Ekspor PDF dan Excel memakai laporan yang disetujui pada periode tertutup.

> Akuntansi mencakup program Tabungan Santri dengan persetujuan terpisah, setoran per kelas, aturan saldo minimum dan bulan penarikan, serta jurnal berpasangan. Saldo awal historis memerlukan rekonsiliasi sebelum dimasukkan.

Pratinjau seleksi PPDB menghitung peringkat per jenjang aktif berdasarkan bobot ujian, wawancara, dan penilaian keagamaan yang dipilih pengguna. Pencarian memakai relasi ID jenjang aktif. Nilai seri mendapat peringkat yang sama. Kuota pada pratinjau tidak menetapkan keputusan penerimaan. Nilai yang belum lengkap ditandai untuk ditinjau.
> Donasi dan Wakaf menyediakan simulasi zakat mal untuk emas, tabungan, dan perdagangan dengan konfirmasi haul serta harga emas acuan. Pencatatan penerimaan tetap melalui formulir transaksi berizin.

> **Dokumen historis—bukan sumber ruang lingkup rilis atau materi penawaran.** Naskah ini memuat aspirasi awal seperti SaaS, aplikasi seluler, AI, dan fitur yang belum tentu tersedia. Untuk kontrak produk, batas rilis, serta kemampuan berdasarkan bukti, gunakan [Kesiapan Komersial](../00_PRODUCT/COMMERCIAL_READINESS.md). Untuk urutan kerja tim backend, gunakan [Titik Mulai Tim Backend](../00_PRODUCT/BACKEND_TEAM_START_HERE.md).

## 1. Product Vision

Mewujudkan ekosistem digital cerdas terpadu untuk lingkungan pesantren, sekolah berasrama, dan yayasan Islam di Indonesia (dan global), di mana orang tua, guru, musyrif/musyrifah, asatidz, dan manajemen saling terkoneksi dalam sebuah arsitektur SaaS (Software as a Service) yang transparan, modern, terintegrasi AI, dan scalable.

## 2. Fitur Utama & Modul (Berdasarkan Rilis Terakhir)

Kami telah sukses bertransisi dari fase fundamental menuju Enterprise Architecture dengan lebih dari 30+ modul aktif.

### 2.1 Core Academic & EdTech System
- **PPDB (Digital Admissions)**: Alur penerimaan siswa/santri baru (pipeline tracking), evaluasi kandidat, dan dashboard analitik.
- **Digital LMS & Learning**: Modul ekstensif untuk _hybrid learning_. Menyediakan Dashboard Analytics (Engagement & Scores), Course Manager, Enterprise Video Library (simulasi Adaptive Bitrate Streaming / ABS), dan sistem evaluasi (Assessments).
- **CBT System (Computer Based Test)**: Ujian jarak jauh dengan live supervision (CBT Manager) dan interface akses siswa yang aman.
- **Tahfidz System**: Sistem manajemen hafalan Quran. Melacak progres hafalan harian, tajwid, dan kelancaran.
- **Library & E-References**: Manajemen sirkulasi buku cerdas, pengelolaan denda otomatis, scanner RFID/QR-code, dan portal perpustakaan digital dengan Dashboard Trends (Fisik vs Digital).

### 2.2 Human Resources (HRIS)
- **Attendance Kiosk & Geofencing**: Absensi real-time menggunakan `navigator.geolocation`.
- **Live Maps Tracking**: Peta visual (menggunakan _leaflet_) untuk melacak posisi kehadiran pegawai.
- **Leave Request & Time Off**: Alur pengajuan dan persetujuan pengajuan cuti secara digital.
- **Performance Scorecard**: Evaluasi pegawai berbasis data dengan komponen Radar Chart Visual.
- **Shift Planner**: Manajemen jadwal dan _shift_ kerja otomatis serta manual.

### 2.3 Administration & AI-Powered Document Management
- **E-Document Manager**: Menangani alur surat menyurat digital (Surat Masuk, Surat Keluar), E-Approval dengan tanda tangan elektronik / QR Code, dan Arsip Digital.
- **AI Document OCR**: OCR ditenagai oleh Gemini API untuk ekstraksi metadata secara cerdas dari berkas pendaftaran maupun tagihan/invoice via _drag-and-drop_.

### 2.4 Operations & Boarding (Asrama)
- **Boarding Manager**: Tracking kedisiplinan dan mutabaah yaumiyah (aktivitas ibadah/harian) untuk asrama, serta feedback parents to musyrif.
- **Asset Manager**: Pencatatan siklus hidup aset, pelabelan menggunakan cetak dinamis QR code barcode, status serah terima, log perbaikan, dan manajemen pemeliharaan (LogMaintenanceModal).
- **Laundry & Cooperative (Koperasi)**: Sistem kontrol tagihan _laundry_, batasan beban, inventori koperasi (POS System).
- **Healthcare Manager (UKS)**: Pencatatan rekam medis harian, pemeriksaan fasilitas dan rawat jalan/inap bagi santri.
- **Procurement Manager**: Siklus penuh pengadaan barang. Mencakup pembuatan _Purchase Requests_ (PR), Approval menjadi _Purchase Orders_ (PO), melacak direktori Vendor dengan sistem penilaian bintang _(rating)_, auto-generasi draft PO.

### 2.5 Finance, CRM & Extended Enterprise
- **Finance Manager**: Buku besar (general ledger), laporan arus kas, pembukuan komprehensif, dan pengaturan tagihan SPP santri.
- **Ecosystem & PPOB (roadmap lanjutan, bukan rilis awal)**: Rencana pengelolaan tabungan masa depan, tagihan pulsa/listrik, dan donasi ZISWAF setelah provider serta kontrol transaksi disepakati.
- **Marketplace**: Fitur *E-commerce Storefront* untuk seragam dan wirausaha pesantren, mengelola order dengan status, dan modul analitik pendapatan (Revenue/AOV Dashboard).
- **Parent CRM & Alumni Directory**: Manajemen siklus pelanggan komprehensif, pendaftaran direktori silaturahmi alumni, Tracer Study, dan alat interaksi kampanye (Broadcast Engine).
- **Executive Intelligence Center**:
  - Pemanfaatan dashboard "Level C" untuk *Anomaly Detection*.
  - **AI Tahfidz Engine**: Simulasi penilaian berbasis biometrik-suara untuk Makhraj dan kelancaran membaca secara _real-time_.
  - **Predictive Analytics**: Ramalan tren pendaftar dan risiko keterlambatan SPP.
  - **Knowledge Hub**: AI pencari SOP internal menggunakan paradigma _Retrieval-Augmented Generation_ (RAG).

## 3. User Personas

1. **Executive (Ketua Yayasan/Mudir)**: Membutuhkan laporan intelijen holistik level korporasi, pendeteksi anomali (Executive Center).
2. **Admin/Operator Pusat**: Mengendalikan pendaftaran (PPDB), keuangan, arsip dokumen, dan procurement logistik.
3. **Musyrif/Musyrifah (Pembina Asrama)**: Mengontrol asrama, kegiatan harian, catatan setoran hafalan, kedisiplinan, dan interaksi wali santri.
4. **Guru (Teacher)**: Membuat course LMS, menguji via CBT, menilai tugas.
5. **Wali Santri (Parents)**: Mengecek mutabaah ibadah, akademik anak, serta memberikan feedback secara real-time via aplikasi HP.
6. **Santri/Siswa**: Meminjam buku, mengambil materi video, mengikuti CBT, berinteraksi di library, Koperasi & Laundry.

## Cakupan akuntansi dan pelaporan operasional

Akuntansi mempertahankan transaksi operasional dan buku besar berpasangan. Laporan periode tertutup, rekonsiliasi, register pajak, serta peninjauan dan persetujuan terpisah dijelaskan dalam [Panduan Akuntansi](../10_MODULES/ACCOUNTING_REPORTS_AND_TAX.md). Saldo awal dan penyesuaian historis memerlukan rekonsiliasi sebelum dicatat.

Simulasi PPh 21 bulanan dan setahun, PPh 23, serta PPN membantu pemeriksaan perhitungan dalam cakupan yang dijelaskan pada panduan. Hasil simulasi tidak membuat jurnal, memotong gaji, atau mengirim pelaporan pajak. Petugas pajak menetapkan perlakuan transaksi dan memeriksa hasil.

Simulasi PPh 23, PPh final sewa dan PPN dapat menyiapkan nominal pada formulir register pajak bagi pengguna berizin. Untuk PPN, pengguna memilih masukan atau keluaran. Penyimpanan tetap memerlukan kebijakan yang disetujui, baris jurnal terposting, tanggal dan bukti, serta persetujuan terpisah.

Register penggajian dapat menyimpan rincian iuran pemberi kerja per pegawai. Jumlah rincian harus sama dengan total iuran dan tidak mengurangi gaji bersih. Register PDF dan Excel menampilkan rincian bila tersedia. Riwayat lama tetap mempertahankan totalnya tanpa pembagian otomatis.

Laporan realisasi anggaran dapat diunduh sebagai PDF dan Excel untuk rencana unit yang dipilih, sesuai izin ekspor dan akses nominal. Sisa dihitung dari alokasi dikurangi realisasi tercatat.

Arus kas tercatat 12 bulan dapat diunduh sebagai PDF atau Excel sesuai izin ekspor, akses buku dan nominal. Dana titipan masuk dan pelepasannya ditampilkan terpisah untuk menghindari penghitungan ganda.

Laporan umur piutang, penerimaan tagihan, peringkat Tahfidz, rapor terbit, dan kehadiran asrama mendukung ekspor PDF dan Excel sesuai cakupan akses. Daftar tindak lanjut tagihan menampilkan tunggakan yang belum lunas dan mengecualikan pembayaran yang sedang menunggu verifikasi.

Paket laporan nonlaba komparatif dapat diunduh dalam PDF atau Excel dari dua laporan yang disetujui dengan templat, unit, dan dana yang sama. Paket mencakup posisi keuangan, kinerja, perubahan aset neto, arus kas langsung, dan catatan kedua periode. Penyajian serta pengungkapan tetap memerlukan penelaahan akuntan.

Untuk entitas yang memenuhi syarat, templat SAK EMKM memetakan aset, liabilitas, ekuitas, pendapatan, dan beban secara terpisah. Paket PDF/Excel mencakup posisi keuangan, laba rugi, catatan serta perbandingan laporan yang telah disetujui. Pemilihan standar dan pengungkapan memerlukan penelaahan penyusun laporan.

Profil SAK Entitas Privat mendukung posisi keuangan, laba rugi dan penghasilan komprehensif lain, perubahan ekuitas, arus kas, catatan dan komparatif PDF/Excel. Templat dan laporan memerlukan persetujuan terpisah. Kelayakan standar, klasifikasi dan pengungkapan perlu ditinjau akuntan. Rincian alur dan batas penggunaan ada pada panduan akuntansi.

Petugas dapat menyiapkan hingga 25 rancangan jurnal SPP dari sumber terpilih dengan aturan yang disetujui. Proses berhenti saat sumber gagal dan posting tetap memerlukan persetujuan terpisah.

Kuitansi pelunasan PDF tersedia untuk tagihan lunas dengan nomor kuitansi dan izin baca yang sesuai. Kuitansi menunjukkan total tagihan lunas serta tanggal pelunasan.

Pengumuman terjadwal dapat diulang harian, mingguan, atau bulanan hingga 11 penerbitan tambahan. Hak penerbit dan penerima diperiksa saat jadwal dijalankan. Pembatalan jadwal berikutnya menghentikan pengulangan. Slot yang terlewat saat layanan berhenti dilewati agar pesan lama tidak terkirim bertubi-tubi.

Sertifikat Tahfidz bernomor diterbitkan secara eksplisit untuk hasil ujian lulus oleh Admin atau Ustadz berizin. Nomor mengikuti seri penomoran tenant dan tetap sama saat dicetak ulang. Ustadz hanya dapat menerbitkan untuk halaqah aktif yang diampunya. Hasil lama tetap tersimpan dan memerlukan penerbitan nomor sebelum sertifikat bernomor dapat dicetak.

Wali melihat pengingat dalam aplikasi untuk tagihan terhubung yang jatuh tempo dalam tiga hari, hari ini, atau telah menunggak. Tagihan lunas dan pembayaran yang menunggu verifikasi dikecualikan. Pengingat menggunakan tanggal pesantren dan muncul saat halaman keuangan dimuat. Pengiriman terjadwal melalui kanal eksternal memerlukan integrasi tersendiri.

Donasi dan Wakaf menyediakan simulasi zakat mal dan zakat fitrah dalam uang. Simulasi fitrah memakai jumlah jiwa dan nilai per jiwa yang ditetapkan amil setempat. Penerimaan diperiksa sebelum disimpan melalui formulir transaksi berizin.

Laporan penerimaan donasi mengelompokkan transaksi terkonfirmasi menurut bulan dan jenis dana. Pengguna dengan izin ekspor dan akses nominal dapat mengunduh PDF atau Excel tanpa identitas donatur.

CBT menyediakan kartu peserta yang dapat dicetak atau disimpan sebagai PDF dari penugasan yang dipilih pada hasil ujian. Kartu memuat nama, kelas dan judul ujian. Izin cetak dapat dibatasi bersama akses daftar peserta dan hasil. Pilihan dibatasi pada 100 penugasan pertama yang dimuat dan dapat dipersempit melalui pencarian.

## Penggunaan saat koneksi terputus

Tahfidz, kehadiran Asrama, dan pencatatan awal kehadiran pegawai mendukung antrean lokal pada perangkat tepercaya yang diaktifkan oleh pengguna berizin saat daring. Referensi yang telah dimuat disimpan terenkripsi dengan masa berlaku empat jam. Sesi yang masih berlaku diperlukan. Saat koneksi pulih, catatan dikirim ulang dengan identitas permintaan yang sama. Server memeriksa kembali izin, penugasan, dan referensi. Kehadiran yang bertentangan dengan catatan terbaru ditahan untuk ditinjau. Perubahan kehadiran pegawai yang sudah tercatat memerlukan koneksi. Modul lain memerlukan koneksi sampai dukungan masing-masing diterapkan dan diuji. Rincian ada pada [Panduan mode luring](../05_ARCHITECTURE/OFFLINE_RESILIENCE.md).

Izin Asrama baru mencatat tanggal dan jam kembali sesuai zona waktu pesantren. Saat petugas mencatat keluar dan kembali, sistem menyimpan waktu server serta menghitung keterlambatan dari waktu kembali yang disetujui. Izin lama tanpa jam tetap dapat diproses dan tidak diberi angka keterlambatan.

Jadwal Akademik dapat dibaca dari salinan terakhir yang tersedia. Jurnal KBM dapat dicatat melalui antrean terenkripsi dengan referensi kelas, mata pelajaran, dan pengajar yang telah dimuat saat daring. Salinan dibatasi menurut akun, pesantren, unit, izin dan masa berlaku empat jam. Server memeriksa ulang cakupan saat sinkronisasi. Formulir Akademik memakai kembali identitas permintaan ketika penyimpanan dicoba ulang setelah respons hilang.

Katalog Perpustakaan dapat dibaca dari salinan terakhir hingga 500 judul pada perangkat tepercaya. Petugas berizin dapat mengantrekan peminjaman dan pengembalian menggunakan salinan sirkulasi terenkripsi yang terpisah, hingga 500 santri dan 500 pinjaman aktif. Berkas digital tidak disimpan. Server memeriksa ulang izin, tenant, dan ketersediaan saat sinkronisasi. Perubahan katalog memerlukan koneksi.

Register penggajian menghubungkan pegawai SDM dengan jurnal beban dan kewajiban per unit dan bulan. Pengajuan dan persetujuan terpisah menghasilkan jurnal rancangan. Iuran pemberi kerja dicatat sebagai total terpisah tanpa mengurangi gaji bersih. Register dan slip dapat diekspor sesuai izin. Penghitungan pajak, potongan dan iuran tetap ditinjau sebelum dimasukkan.

Bantuan PPh 21 pada register dapat menerapkan estimasi TER bulanan setelah bruto pajak, PTKP dan cakupan pegawai dikonfirmasi. Masa pajak terakhir memerlukan penghitungan tersendiri.

Katalog Kursus LMS menyediakan salinan luring terenkripsi hingga 500 kursus sesuai cakupan akun. Materi, tugas, nilai dan perubahan kursus tetap memerlukan koneksi.

Pada register Desember, bantuan masa terakhir menghitung estimasi untuk pegawai tetap dalam negeri dengan satu pemberi kerja selama setahun penuh tanpa fasilitas khusus. Neto setelah pengurang yang sah dan potongan sebelumnya dimasukkan serta diperiksa pengguna. Selisih positif dapat diterapkan ke potongan register. Lebih potong memerlukan proses pengembalian terpisah.

PPDB menyimpan jalur dan kuota per jenjang serta mendukung penetapan jalur calon oleh Admin berizin. Pratinjau per jalur menggunakan kuota tersimpan dan bobot yang dipilih panitia. Nilai seri pada batas kuota memerlukan peninjauan.

## 4. Keunggulan Kompetitif
- **All-in-one Platform**: Menggabungkan fitur pendidikan (CBT, Tahfidz), operasional asrama (Laundry, Boarding), dan bisnis/enterprise (Finance, E-Commerce). PPOB merupakan roadmap lanjutan dan tidak termasuk rilis awal.
- **Smart AI Integration**: OCR untuk form, Executive AI untuk forecasting, Semantic Hub, & Tahfidz voice simulator.
- **Premium User Experience**: UI minimalis berkelas enterprise, kaya akan visual chart interaktif (Recharts).

### Potongan tagihan dan analitik arus kas

Admin berizin dapat menerbitkan tagihan baru dengan potongan tetap berupa diskon atau beasiswa. Nominal awal, potongan, alasan dan nominal bersih tersimpan untuk penelusuran. Penerbitan ulang mempertahankan transaksi lama. Rekap potongan tersedia dalam PDF dan Excel menurut tanggal penerbitan dan unit.

Pusat Data Analitik membandingkan arus kas bulanan yang telah berakhir dengan bulan sebelumnya serta rata-rata tiga bulan sebelumnya. Penanda tinjauan muncul untuk arus kas negatif atau selisih minimal 20% terhadap rata-rata. Perhitungan membantu pemeriksaan dan tidak membuat keputusan atau proyeksi otomatis. Ringkasan eksekutif tetap tersedia terpisah dari tampilan analisis.

Kualitas Data menampilkan kelengkapan jenis kelamin santri aktif, tahap pendaftaran, dan pengelompokan status tagihan terbuka sesuai izin modul. Indikator memakai agregat operasional yang tersedia. Agregat yang hilang atau tidak konsisten tidak dihitung sebagai nol. Petugas meninjau catatan pada modul sumber.

Ekspor paket laporan keuangan menyertakan rincian angka catatan per akun dari snapshot yang sama, termasuk periode pembanding. Uraian dan pengungkapan kebijakan tetap memerlukan penelaahan penyusun.

## Rekap keterlambatan Asrama

Asrama menyediakan rekap waktu kembali per santri menurut rentang tanggal pesantren. Petugas dengan akses pemrosesan dan identitas izin dapat melihat jumlah kembali, jumlah terlambat dan total menit keterlambatan. Ekspor PDF dan Excel menggunakan izin khusus. Catatan tanpa waktu lengkap dikecualikan dari perhitungan.

### Penggunaan dana per periode

Akuntansi menampilkan penghasilan, beban dan selisih menurut dana dari jurnal terposting pada templat laporan terpilih. Ekspor PDF dan Excel mengikuti izin ekspor dan tersedia setelah pencocokan total berhasil. Selisih tidak mewakili saldo kas.

### Gateway pembayaran Virtual Account

Provider pembayaran nyata dan menu Gateway Pembayaran dikeluarkan dari rilis awal. Pembayaran tetap dicatat melalui alur manual Finance yang tersedia. Adapter Midtrans dan simulator berada di source untuk tahap terpisah, tetapi tidak ditawarkan atau diaktifkan pada rilis awal; konfigurasi provider memerlukan keputusan serta persetujuan tersendiri. Batas dan prosedur teknisnya tercatat di [panduan gateway](../10_MODULES/PAYMENT_GATEWAY_VIRTUAL_ACCOUNT.md).
### Rekap penggajian tahunan

Pengguna dengan izin ekspor penggajian dapat mengunduh rekap PDF dan Excel menurut badan hukum, unit dan tahun. Rekap menggabungkan penggajian yang disetujui per pegawai, termasuk bulan tercatat, komponen gaji, pajak dipotong, potongan lain dan nilai bersih. Rekap mendukung pemeriksaan internal dan tidak menerbitkan bukti potong resmi.

### Pembebasan tagihan berdasarkan kebijakan

Petugas berizin membuat kebijakan menurut jenis tagihan dan masa berlaku, mengajukan pembebasan penuh atas tagihan belum dibayar, dan pengguna lain menyetujui atau menolak dengan alasan. Tagihan dengan riwayat pembayaran, gateway, atau hubungan akuntansi tidak dapat dibebaskan melalui alur ini. Catatan tetap tersedia untuk audit dan dikeluarkan dari piutang sejak tanggal pembebasan. Pembebasan tidak membuat penerimaan kas atau jurnal otomatis. Koreksi transaksi yang telah terkait jurnal memerlukan proses akuntansi tersendiri.

### Keputusan seleksi PPDB

Pada Penerimaan Santri → Peringkat seleksi, pilih jalur aktif dan bobot, lalu tampilkan peringkat. Petugas berizin dapat mengajukan hasil diterima, cadangan bernomor, atau ditolak untuk calon pada tahap wawancara dengan nilai lengkap. Pengguna lain memeriksa dan menyetujui atau menolak usulan dengan alasan. Penerimaan mengikuti kuota jalur. Perubahan nilai atau kelompok calon mengharuskan usulan diperbarui. Cadangan dapat diusulkan kembali untuk diterima setelah kuota tersedia atau bertambah. Riwayat keputusan tetap tersimpan. Calon tanpa jalur tetap memakai alur sebelumnya.

### Lampiran pengumuman

Pengumuman mendukung satu lampiran PDF privat hingga 3 MB. Izin Lampiran pengumuman memerlukan akses penerbitan. Penerima mengunduh melalui layanan yang memeriksa tenant dan audiens aktif. Pengumuman berulang memakai lampiran yang sama. Berkas diperiksa berdasarkan ukuran, penanda PDF dan hash, dengan unduhan paksa. Pengiriman email lampiran belum tersedia.

### Kalender analitik pesantren

Ringkasan harian dan perbandingan arus kas mengikuti zona waktu pesantren. Bulan berjalan dikecualikan dari perbandingan bulan lengkap. Batas bulan mengikuti kalender lokal termasuk perubahan waktu musiman bila berlaku.

### Pengingat tagihan melalui email

Admin berizin dapat menjadwalkan pengingat untuk Wali aktif dengan relasi santri dan email terverifikasi. Fitur membutuhkan konfigurasi server dan daftar tenant yang diizinkan. Antrean memeriksa kembali status tagihan dan izin sebelum pengiriman. Status penerimaan penyedia dicatat. Lihat docs/active/10_MODULES/FINANCE_BILL_EMAIL.md untuk batasan dan pengaturan.

### Kunjungan Wali Asrama

Wali mengajukan jadwal untuk santri yang terhubung dengan akunnya dan mencantumkan satu hingga empat pengunjung. Petugas berizin menyetujui atau menolak dengan alasan, lalu mencatat kedatangan dan selesai. Jadwal yang bertumpang tindih untuk santri yang sama ditolak. Ustadz hanya memproses santri dalam penugasan aktif. Riwayat perubahan disimpan. Jadwal berlaku paling lama empat jam dan dapat diajukan hingga 90 hari sebelumnya. Pemesanan ruangan fisik belum dicakup.
> Laporan rekonsiliasi bank menyajikan saldo bank dan buku besar, mutasi belum cocok, dan selisih simulasi dalam tampilan serta ekspor PDF dan Excel. Penyesuaian memerlukan penelaahan bukti.
> Pertanggungjawaban dana terikat merangkum batas disetujui, beban terposting dan sisa batas per akun sampai tanggal pilihan. Beban tanpa aturan ditandai untuk penelaahan. Ekspor PDF dan Excel mengikuti izin khusus.
> Konsolidasi menyusun neraca saldo lintas badan hukum dalam satu organisasi dengan pemetaan akun eksplisit, eliminasi seimbang, persetujuan terpisah, pemeriksaan perubahan sumber, dan ekspor PDF/Excel.

## Pengajuan izin Asrama secara luring

Petugas, Santri, atau Wali yang berizin dapat mengajukan izin dari daftar santri tersimpan pada perangkat tepercaya. Antrean dikirim saat koneksi pulih dan diperiksa ulang oleh server. Persetujuan dan pencatatan gerbang tetap memerlukan koneksi. Lihat [mode luring](../05_ARCHITECTURE/OFFLINE_RESILIENCE.md) untuk batas penyimpanan dan pemulihan.

### Tagihan luring

Admin dan Wali berizin dapat membaca tagihan tersimpan pada perangkat tepercaya ketika koneksi terganggu. Waktu penyimpanan dan batas daftar ditampilkan. Pembayaran dan perubahan tagihan memerlukan koneksi. Rincian ada di [mode luring](../05_ARCHITECTURE/OFFLINE_RESILIENCE.md).

### Pengumpulan tugas LMS luring

Santri berizin dapat menyimpan jawaban teks pertama dari tugas yang dimuat saat daring ke antrean terenkripsi pada perangkat tepercaya. Server memeriksa kembali pendaftaran, status tugas dan tenggat ketika sinkronisasi. Jawaban yang sudah tersimpan tidak ditimpa oleh antrean lama. Perubahan jawaban dan pengiriman tautan memerlukan koneksi.

Antrean yang masih tertunda atau memerlukan peninjauan ditampilkan kembali setelah halaman dibuka ulang. Pengiriman bersamaan dari beberapa tab pada perangkat yang sama dicegah.

### Pemulihan jawaban CBT

Ujian yang sudah dimulai secara daring dapat menyimpan draf jawaban terenkripsi pada perangkat tepercaya yang mendukung penyimpanan browser. Setelah koneksi pulih, jawaban disinkronkan selama tenggat masih berlaku. Penyimpanan dan pengumpulan membandingkan jawaban terakhir untuk mencegah tab atau perangkat lain menimpa perubahan. Konflik memerlukan peninjauan dan pemuatan jawaban server. Lihat [mode luring](../05_ARCHITECTURE/OFFLINE_RESILIENCE.md) untuk batas pemulihan.
### Penilaian Akademik luring

Petugas berizin dapat mengantrekan penilaian baru dari referensi terakhir pada perangkat tepercaya. Sinkronisasi memeriksa ulang kelas, unit, izin, ambang dan versi aturan. Penilaian sejenis yang sudah tercatat ditahan untuk ditinjau. Rincian tersedia pada [mode luring](../05_ARCHITECTURE/OFFLINE_RESILIENCE.md).

### Mutasi tagihan per santri

Admin berizin membaca dan mengekspor buku besar dapat melihat mutasi tagihan per peserta dan unit untuk rentang tanggal hingga hari ini. Laporan memuat saldo awal, penerbitan, penerimaan, pembebasan dan saldo akhir dalam PDF atau Excel. Riwayat penerimaan harus sesuai dengan saldo tagihan sebelum laporan dapat diunduh.

### Catatan kedisiplinan Asrama luring

Petugas berizin dapat mengantrekan catatan pelanggaran baru dari daftar santri terakhir pada perangkat tepercaya. Server memeriksa ulang izin dan penugasan saat sinkronisasi. Bukti, tindak lanjut, riwayat dan penyelesaian memerlukan koneksi. Batas penyimpanan dijelaskan dalam [mode luring](../05_ARCHITECTURE/OFFLINE_RESILIENCE.md).

### Tiket bantuan luring

Tiket baru dapat disimpan pada antrean terenkripsi di perangkat tepercaya dan dikirim setelah koneksi pulih. Izin serta identitas permintaan diperiksa kembali saat pengiriman. Perubahan status tetap memerlukan koneksi.

### Peninjauan konflik sinkronisasi

Panel antrean menampilkan jenis dan alasan penolakan. Pengguna dapat melihat tanggal yang tersedia serta referensi permintaan miliknya sebelum memeriksa riwayat modul, mencoba kembali, atau menghapus salinan lokal. Catatan berikutnya menunggu selama konflik belum diselesaikan.

### Kinerja nonlaba menurut kategori

Laporan keuangan menyediakan penyajian turunan dari mutasi laporan pesantren dan kebijakan kategori yang disetujui. Rekap memisahkan pembatasan dana dan memeriksa total sumber sebelum ekspor PDF atau Excel. Kebijakan dan pengungkapan tetap memerlukan penelaahan akuntan.

### Pengungkapan pelepasan dana terikat

Laporan nonlaba memuat pelepasan dana terikat yang disetujui dan pembalikannya
sesuai periode serta cakupan laporan. Pengungkapan tersedia pada catatan,
perubahan aset neto, dan ekspor PDF atau Excel. Snapshot yang sudah disetujui
dipertahankan. Perubahan sumber mengharuskan peninjauan rancangan baru.

### Loket pembayaran tunai

Petugas berizin dapat memilih hingga 25 tagihan milik satu santri atau calon
santri, memasukkan uang diterima, dan melihat kembalian. Pelunasan seluruh
sisa tagihan dicatat dalam satu transaksi dengan kuitansi per tagihan.
Saldo diperiksa kembali sebelum pencatatan. Pembayaran sebagian baru
memerlukan pengembangan tersendiri. Rincian tersedia di
[Panduan loket](../10_MODULES/FINANCE_CASHIER.md).

### Kehadiran kelas

Akademik Formal menyediakan pencatatan kehadiran harian per santri dan kelas,
penugasan wali kelas, koreksi beralasan, serta penguncian oleh Admin.
Permintaan berulang dan perubahan bersamaan diperiksa di database.
[Panduan kehadiran kelas](../10_MODULES/ACADEMIC_CLASS_ATTENDANCE.md).

### Analisis capaian Tahfidz

Pusat Data Analitik membandingkan ayat Ziyadah baru dan jumlah santri yang
menyetorkannya per halaqah selama enam bulan lengkap. Peringkat santri tetap
tersedia di modul Tahfidz. Analisis menggunakan halaqah aktif dan tanggal
setoran pertama untuk setiap ayat per santri dan halaqah. Perpindahan halaqah
dapat menyebabkan ayat yang sama dihitung pada kelompok yang berbeda.
Pengguna dapat memilih halaqah untuk melihat rincian bulanan. Akses mengikuti
izin Tahfidz dan analitik yang berlaku.
# Pendaftaran LMS per kelas

Admin dapat meninjau dan mendaftarkan santri aktif dari kelas ke kursus
terbit. Aturan pilihan dapat mendaftarkan santri yang masuk atau kembali aktif
secara otomatis. Riwayat pendaftaran tetap dipertahankan. Penarikan dari
kursus lama memerlukan tindakan terpisah. Lihat
[panduan pengguna](../10_MODULES/LMS_CLASS_ENROLLMENT.md).

### Pengajuan pengeluaran saat luring

Petugas berizin pada perangkat tepercaya dapat mengajukan pengeluaran dari
pilihan unit dan kategori yang terakhir dimuat saat daring. Antrean terenkripsi
menampilkan unit, kategori, tanggal, nominal, dan status pengiriman milik akun
tersebut. Pilihan berlaku maksimal empat jam. Server memeriksa ulang izin,
unit, kategori dan periode saat pengiriman. Pengiriman ulang memakai identitas
permintaan yang sama. Persetujuan dan posting memerlukan koneksi. Lihat
[mode luring](../05_ARCHITECTURE/OFFLINE_RESILIENCE.md).

### Pemetaan akuntansi koperasi

Aturan koperasi disetujui per badan hukum, unit dan jenis transaksi. Daftar
sumber koperasi serta persediaan dapat dimuat per halaman dengan urutan stabil.
Aturan berlaku diperiksa kembali sebelum jurnal dibuat atau diposting. Sumber
lama yang tidak memiliki unit memerlukan peninjauan atribusi secara eksplisit.
Lihat [panduan akuntansi](../10_MODULES/ACCOUNTING_REPORTS_AND_TAX.md).

### Rekap kapasitas kamar Asrama

Pada Asrama → Penempatan Kamar, buka Rekap kapasitas kamar untuk melihat
kapasitas, jumlah santri aktif terdaftar, dan sisa kapasitas per kamar.
Angka negatif menunjukkan penempatan melebihi kapasitas. Santri tanpa kamar
atau dengan kamar yang belum terpetakan ditampilkan terpisah. Rekap mengikuti
cakupan akun dan mencerminkan penempatan saat ini. Unduhan PDF dan Excel
memerlukan izin Ekspor rekap kapasitas kamar. Laporan tidak memuat nama atau NIS.

### Serah terima keuangan dan akuntansi

Bukti cakupan, hasil pengujian, batas penerapan, dan tindak lanjut pengelola tersedia pada [serah terima pengembangan](../00_PRODUCT/FINANCE_ACCOUNTING_GOAL_HANDOFF.md).
