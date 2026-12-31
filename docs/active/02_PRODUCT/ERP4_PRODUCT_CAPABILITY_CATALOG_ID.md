# ERP4 Pesantren — Katalog kemampuan produk

Edisi 31 Desember 2026. Source `main` pada commit `afb73d1a516a7c0e86393af515cf7d565e1ab21a`, hasil merge PR #623. Referensi penyusunan website, brosur, poster, dan konten media sosial. Katalog menjelaskan kemampuan yang tersedia pada source `main`, cara kerjanya, serta batas yang perlu diperiksa sebelum membuat klaim publik. Ketersediaan pada setiap instalasi tetap bergantung pada konfigurasi runtime, migrasi, izin, data prasyarat dan integrasi; UAT hosting dan penerimaan organisasi tetap dicatat terpisah. Rencana perluasan yang belum menjadi kemampuan umum dipisahkan dalam [Peta status dan kapabilitas rencana V2](ERP4_PRODUCT_PLANNED_CAPABILITIES_ID.md).

## Status untuk materi publik

Katalog mencatat bukti source, bukan jaminan bahwa fitur aktif di setiap instalasi. Ketersediaan dapat bergantung pada migrasi, flag runtime, izin, data prasyarat dan integrasi. Gunakan screenshot hanya dari build serta alur yang sudah diperiksa. Fitur di [peta rencana V2](ERP4_PRODUCT_PLANNED_CAPABILITIES_ID.md) masih perlu dibedakan dari fitur yang bisa didemokan sekarang.

## 1. Gambaran produk

ERP4 Pesantren menghubungkan administrasi pendidikan, kehidupan santri, keuangan, dan operasional lembaga dalam satu aplikasi web. Data induk menjadi rujukan untuk transaksi dan layanan lintas bagian. Pengguna melihat ruang kerja sesuai peran dan izin yang diberikan lembaga.

Pesan utama yang dapat digunakan sebagai dasar materi promosi adalah pengelolaan pesantren dari penerimaan hingga alumni, dengan pembukuan dan pelaporan yang dapat ditelusuri ke transaksi sumber. Ketersediaan tiap layanan mengikuti konfigurasi dan hak akses lembaga.

### Manfaat bagi pengguna

- Pimpinan memantau ringkasan aktivitas dan menelusuri laporan menurut cakupan yang diizinkan.
- Pengelola mengurangi pengisian berulang dengan memilih santri, kelas, pegawai, atau referensi dari data induk.
- Petugas memproses pekerjaan sesuai alur persetujuan dan riwayat perubahan yang tersedia.
- Wali dan santri mengakses layanan yang diterbitkan untuk akun mereka sesuai izin.

## 2. Cara kerja dan teknologi

- Aplikasi web menggunakan React, TypeScript, dan Vite. Navigasi menyesuaikan ruang kerja, tab, dan hak pengguna.
- Server Node.js menyediakan API untuk validasi, otorisasi, dan proses bisnis. Layanan memakai Supabase dan PostgreSQL untuk penyimpanan relasional, autentikasi, serta penyimpanan berkas privat pada alur yang mendukungnya.
- Data dipisahkan menurut lembaga atau tenant. Pemeriksaan akses di server dan kebijakan basis data membatasi akses sesuai identitas, peran, dan izin rinci.
- Transaksi memakai referensi data induk dan status proses. Pada akuntansi, jurnal yang disetujui dan dibukukan menjadi dasar buku besar dan laporan.
- Cetakan dan ekspor menggunakan data sesuai cakupan izin. Format PDF dan Excel tersedia pada laporan yang menyediakan tindakan ekspor. Identitas lembaga dapat digunakan pada keluaran yang mendukung kop.
- Integrasi eksternal memerlukan konfigurasi penyedia dan pengujian tersendiri. Pengingat email, pembayaran, dan layanan pesan mengikuti kebijakan serta konfigurasi lembaga.

Sumber teknis utama ialah `src/App.tsx`, `src/rbac.ts`, `server.ts`, `src/server/`, `supabase/migrations/` dan [matriks runtime](../00_PRODUCT/MODULE_RUNTIME_FLAG_MATRIX.md). Teknologi ini tidak dengan sendirinya membuktikan kapasitas, sertifikasi, atau kesiapan semua integrasi di setiap instalasi.

## 3. Katalog modul dan alur

### Ringkasan dan analitik

Ringkasan menampilkan indikator dan tren dari data yang tersedia bagi akun. Pimpinan memilih cakupan atau periode yang didukung untuk meninjau aktivitas, termasuk ringkasan keuangan. Angka bergantung pada transaksi dan hak akses. Analitik lanjutan memerlukan pemeriksaan kecukupan data dan hasil.

Sumber `src/pages/SupabaseDashboardOverview.tsx`, `src/server/supabaseDashboard.ts`, `src/utils/dashboardFinanceTrend.ts`.

### Master Data

Kelola identitas santri, struktur kelas, gedung, kamar dan referensi yang digunakan modul terkait. Pilih kategori, periksa relasi, lalu simpan perubahan dengan izin yang sesuai. Templat impor dan ekspor membantu persiapan data manual. Aturan penomoran membantu menghasilkan kode yang konsisten, termasuk NIS pada alur yang dikonfigurasi.

Sumber `src/pages/MasterDataManager.tsx`, `src/server/supabaseReferenceCatalog.ts`, `src/server/supabaseNamingSeries.ts`, `src/components/MasterDataExchange.tsx`.

### Penerimaan santri

Kelola periode dan jalur pendaftaran, kandidat, dokumen, seleksi serta onboarding. Petugas meninjau berkas dan tahap kandidat sebelum menetapkan hasil. Pendaftaran publik dan unggahan berkas memerlukan pengaturan yang sesuai. Penerbitan tagihan kandidat mengikuti integrasi keuangan yang diaktifkan.

Sumber `src/server/supabasePpdb.ts`, `src/server/supabasePublicPpdb.ts`, [panduan PPDB](../10_MODULES/PPDB.md).

### Akademik dan Diniyah

Kelola kelas, jadwal, kehadiran dan penilaian. Rapor dapat disiapkan dari nilai serta identitas akademik yang tercatat untuk pratinjau per santri atau kelas. Petugas meninjau kelengkapan, komentar dan validasi sebelum publikasi. Rapor yang berhak dilihat dapat diekspor ke PDF atau dicetak dengan identitas lembaga sesuai pengaturan. Otomatis di sini berarti merangkai data akademik yang telah dimasukkan, bukan memberi nilai tanpa peninjauan.

Sumber `src/server/supabaseAcademic.ts`, `src/pages/SupabaseAcademicReportPanel.tsx`, `src/components/DiniyahRuleSettings.tsx`.

### Tahfidz dan Tahsin

Kelola halaqah, penugasan pencatat, target hafalan, setoran dan penilaian. Pilih surat serta rentang ayat dari referensi yang tersedia. Ringkasan dan peringkat mengikuti setoran yang memenuhi cakupan dan periode. Rapor, pencapaian serta alur penilaian mengikuti izin pengguna.

Sumber `src/server/supabaseTahfidz.ts`, `src/pages/TahfidzManager.tsx`, `src/components/SupabaseTahsinProgress.tsx`.

### LMS

Pengajar mengelola kursus, materi, tugas dan peserta sesuai penugasan. Santri membuka materi dan mengirim tugas melalui akun yang berhak. Relasi kelas serta jadwal membantu menjaga konsistensi daftar peserta.

Sumber `src/server/supabaseLms.ts`, `src/pages/SupabaseLMSManager.tsx`, [panduan peserta LMS](../10_MODULES/LMS_CLASS_ENROLLMENT.md).

### CBT

Petugas menyiapkan bank soal dan penugasan ujian. Peserta membuka ujian yang tersedia, mengisi jawaban, dan mengumpulkannya. Sistem menangani penyimpanan jawaban dan batas waktu sesuai aturan sesi. Periksa pengumpulan dan hasil sesuai izin.

Sumber `src/server/supabaseCbt.ts`, `src/lib/cbtAnswerSync.ts`, `src/pages/SupabaseCBTStudentDashboard.tsx`.

### Asrama

Kelola penempatan kamar, izin keluar, kedisiplinan, kehadiran, penugasan petugas dan fasilitas. Penempatan menggunakan referensi kamar dan kapasitas. Pengasuh meninjau permohonan serta riwayat sesuai kewenangan. Kunjungan wali mengikuti aturan dan kapasitas yang dikonfigurasi.

Sumber `src/server/supabaseBoardingPermits.ts`, `src/server/supabaseBoardingAttendance.ts`, `src/server/boardingGuardianVisits.ts`, `src/pages/SupabaseBoardingRoomsManager.tsx`.

### Perpustakaan

Kelola katalog, eksemplar, pinjaman, pengembalian dan koleksi digital. Petugas mencatat sirkulasi dengan identitas anggota dan aset koleksi. Akses berkas digital mengikuti izin. Jika lembaga mengaktifkannya, sistem menghitung denda dari tarif harian, masa toleransi, batas maksimum, dan jenis tagihan Keuangan yang dipilih. Nilai denda dicatat saat buku dikembalikan; Admin menerbitkan tagihannya secara terpisah, lalu pembayaran memakai alur Keuangan yang sudah ada. Penilaian tidak otomatis membuat pembayaran atau jurnal.

Sumber `src/server/supabaseLibrary.ts`, `src/server/supabaseLibraryAssets.ts`, `src/pages/SupabaseLibraryManager.tsx`, dan `supabase/migrations/20270919000000_library_fine_assessment_and_finance_link.sql`.

### Finance

Petugas menerbitkan tagihan, mengelola potongan atau beasiswa dan menerima pembayaran di loket. Kuitansi mengikuti pembayaran tercatat. Laporan umur piutang dan mutasi membantu meninjau tagihan santri. Pengingat dan pembayaran melalui penyedia memerlukan konfigurasi kanal yang disetujui.

Sumber `src/server/supabaseFinance.ts`, `src/components/FinanceCashier.tsx`, `src/server/financeBillEmail.ts`, [panduan keuangan](../10_MODULES/FINANCE_ACCOUNTING_USER_GUIDE.md).

### Accounting

Siapkan badan hukum, periode, bagan akun atau COA, dana dan pemetaan. Buat jurnal debit-kredit, tinjau dan setujui sebelum pembukuan. Buku besar dan neraca saldo menampilkan jurnal terposting. Laporan posisi keuangan, kinerja dan arus kas mengikuti templat, pemetaan, periode serta cakupan. Laporan yang disetujui mempertahankan snapshot. Tersedia keluaran PDF dan Excel pada laporan yang mendukungnya. Persediaan pada accounting sarana hanya mencakup barang Facilities yang diklasifikasikan umum; stok bahan dapur tetap berada di Kitchen dan tidak masuk ke halaman persediaan Facilities. Pemindahan stok Facilities yang sudah tertaut ke penilaian Accounting ditolak agar klasifikasi sumber dan jurnalnya tetap konsisten.

Sumber batas persediaan: `supabase/migrations/20270908000000_accounting_facilities_inventory_scope.sql`, `supabase/tests/accounting_operational_source_pages.test.sql`, dan `supabase/tests/accounting_foundation.test.sql`.

Gunakan pembalikan berreferensi untuk koreksi jurnal terposting. Tinjau rekonsiliasi bank, register pajak dan kebijakan penyajian bersama petugas berwenang. Hasil kosong dapat terjadi bila COA, jurnal terposting atau pemetaan belum disiapkan.

Ruang kerja mencakup Bagan Akun, Periode Fiskal, Dana, Pusat Biaya dan Proyek, Jurnal, Neraca Saldo, Buku Besar, Laporan Keuangan, Pencocokan Bank, Konsolidasi dan Perpajakan sesuai izin. Tersedia pula peninjauan penggunaan dana, utang pemasok serta sumber jurnal operasional pada alur yang terhubung. PO yang telah diterima dapat ditautkan ke rancangan tagihan pemasok; petugas tetap memeriksa nomor faktur, tanggal, nominal dan pemetaan akun, lalu meninjau serta memposting jurnal melalui alur yang ada. Tidak ada jurnal yang diposting otomatis dari penerimaan. Budget dan RKAT membantu membandingkan alokasi dengan realisasi.

Sumber `src/components/AccountingWorkspace.tsx`, `src/server/supabaseAccounting.ts`, `src/utils/accountingReportExport.ts`, [panduan akuntansi](../10_MODULES/FINANCE_ACCOUNTING_USER_GUIDE.md).

### HCM dan penggajian

Kelola direktori pegawai, jabatan, penugasan, kehadiran, cuti dan register penggajian. Petugas meninjau sumber data serta hasil perhitungan sesuai kebijakan lembaga. Penyelesaian payroll dan pajak memerlukan peninjauan petugas yang berwenang.

Sumber `src/server/supabaseHris.ts`, `src/components/PayrollRegister.tsx`, `src/components/PayrollPph21Assistant.tsx`, [panduan HRIS](../10_MODULES/HRIS.md).

### Facilities

Kelola aset, peralatan, bahan housekeeping, pemeliharaan dan permintaan pengadaan. Kategori aset menjaga penempatan barang dan riwayat mutasinya. Peralatan dapur dapat dicatat sebagai aset. Bahan makanan dan bahan habis pakai dapur dikelola di Kitchen.

Sumber `src/server/supabaseGeneralAffairs.ts`, `src/pages/SupabaseGeneralAffairsAssets.tsx`, [panduan aset](../10_MODULES/ASSET_MANAGER.md).

### Kitchen

Kelola bahan makanan, resep, rencana menu, kebutuhan bahan dan produksi. Laporan kebutuhan membandingkan rencana dengan stok dan menunjukkan kekurangan. Produksi yang dicatat memengaruhi stok sesuai alurnya. Resep dapat mencatat alergen yang diketahui dan status peninjauan manual. Sistem tidak mencocokkan resep dengan kebutuhan diet per santri atau memverifikasi kandungan maupun kontaminasi silang. Pemindahan bahan dari Facilities memerlukan klasifikasi dan izin kedua ruang kerja.

Sumber `src/pages/GaKitchenPage.tsx`, [panduan Kitchen](../10_MODULES/KITCHEN_STOCK_AND_CARD_ARTWORK.md), [perencanaan dapur](../10_MODULES/GA_KITCHEN_PLANNING.md).

### Fleet dan logistik

Ruang kerja kendaraan dan logistik memakai register aset yang terhubung. Petugas berizin dapat mencatat keberangkatan dan kepulangan, memilih pengemudi dari data pegawai aktif, serta mencatat odometer. Riwayat servis berkala dan perbaikan menyimpan tanggal, kondisi, dan hasil pekerjaan. Kendaraan dengan perjalanan terbuka tidak dapat dilepas atau dipindahkan kategorinya. Pengadaan tetap mengikuti alur Facilities.

Sumber `src/components/FleetTrips.tsx`, `src/components/AssetMaintenance.tsx`, `src/pages/SupabaseGeneralAffairManager.tsx`, `src/server/supabaseGeneralAffairs.ts`.

### Koperasi dan kantin

Kelola produk, stok, penjualan dan tabungan santri sesuai izin. Permohonan penarikan ditinjau sebelum penyelesaian. Pemakaian dompet terkait dengan identitas santri dan pencatatan transaksi. Kebijakan batas belanja mengikuti pengaturan lembaga.

Sumber `src/server/supabaseCooperative.ts`, `src/components/StudentSavingsWorkspace.tsx`, `src/pages/SupabaseCooperativeManager.tsx`.

### Laundry

Kelola penerimaan dan status layanan laundry santri. Petugas meninjau catatan layanan serta penyelesaian sesuai alur yang tersedia. Gunakan identitas santri dari data induk untuk menghindari pencatatan ganda.

Sumber `src/pages/SupabaseLaundryManager.tsx` dan `src/server/supabaseLaundry.ts`.

### Klinik dan UKS

Catat kunjungan kesehatan dan tindak lanjut layanan sesuai kewenangan petugas. Riwayat kesehatan memerlukan pembatasan akses serta kebijakan retensi lembaga. Hindari menampilkan data medis pada materi promosi.

Sumber `src/server/supabaseHealthcare.ts` dan `src/pages/SupabaseHealthcareManager.tsx`.

### ZISWAF dan donasi

Kelola kampanye, penerimaan donasi, dana dan penyaluran sesuai kebijakan lembaga. Transaksi yang memenuhi aturan pemetaan dapat disiapkan sebagai jurnal untuk ditinjau. Laporan donatur perlu mengikuti izin dan kebijakan publikasi.

Sumber `src/server/supabaseDonation.ts`, `src/lib/zakatMalEstimate.ts`, `src/pages/SupabaseDonationManager.tsx`.

### Relasi wali dan donatur

Kelola hubungan, catatan tindak lanjut dan komunikasi dengan wali atau donatur. Akses wali mengikuti hubungan santri yang telah diverifikasi. Persetujuan komunikasi perlu diperiksa sebelum mengirim pesan eksternal.

Sumber `src/server/supabaseCrm.ts`, `src/pages/SupabaseCrmManager.tsx`, [panduan relasi wali](../10_MODULES/PARENT_CRM.md).

### Komunikasi

Siapkan pengumuman, penerima dan jadwal penerbitan. Petugas dapat meninjau status yang tersedia pada kanal terkait. Modul juga menyediakan Bantuan & Helpdesk: pengguna mengirim tiket, petugas mengubah status, dan riwayat menampilkan urutan perubahan serta nama dan peran petugas dalam tenant sesuai izin. Pengiriman email atau pesan eksternal memerlukan penyedia aktif, persetujuan penerima dan penanganan kegagalan. UAT Helpdesk yang tercatat menggunakan data sintetis pada CI lokal; uji operasional lembaga di hosting masih diperlukan.

Sumber `src/server/communicationAnnouncements.ts`, `src/server/communicationEmail.ts`, `src/server/openWaGateway.ts`, `src/server/communicationOps.ts`, `src/pages/SupabaseCommunicationHub.tsx`.

### Dokumen digital dan surat

Kelola berkas, metadata, alur review dan penerbitan surat. Templat dapat memakai kop lembaga atau identitas pengirim sesuai kewenangan. Pratinjau membantu memeriksa isi, nomor dan penandatangan sebelum cetak. Berkas privat mengikuti izin akses.

Sumber `src/server/supabaseDocuments.ts`, `src/pages/SupabaseDocumentManager.tsx`, [panduan identitas surat](../10_MODULES/DOCUMENT_LETTER_PUBLICATION_IDENTITY.md).

### Kartu Santri, Alumni, dan Dompet

Pilih templat bawaan atau unggah desain PNG/JPEG yang sesuai. Atur posisi identitas dari data sistem pada pratinjau kartu Santri atau Alumni. Sistem juga menyediakan kartu dompet santri dengan QR yang berisi rujukan dompet; QR hanya menunjuk ke dompet yang sudah ada di sesi POS terautentikasi, tidak mengotorisasi pembayaran, dan tidak menyimpan saldo atau data pribadi. Desain khusus memakai rasio kartu 85,6 × 54 mm dan batas unggahan 5 MB. Kartu dompet mempertahankan QR pada ukuran minimum yang ditentukan. Riwayat cetak menyimpan posisi dan sidik berkas desain. Cetak ulang desain khusus memerlukan berkas asli yang sama.

Sumber [panduan kartu](../10_MODULES/KITCHEN_STOCK_AND_CARD_ARTWORK.md), `src/components/PrintableCardsDialog.tsx`, `src/lib/printableCard.ts`, dan `src/lib/printableCardLayout.ts`.

### Alumni

Kelola direktori alumni, kegiatan serta tindak lanjut tracer. Publikasi informasi dan kontak perlu mengikuti persetujuan alumni. Data alumni dapat menjadi sumber identitas kartu.

Sumber `src/server/supabaseAlumni.ts`, `src/pages/SupabaseAlumniManager.tsx`, [panduan alumni](../10_MODULES/ALUMNI_NETWORK.md).

### Marketplace

Kelola katalog, stok dan pesanan pada alur yang tersedia. Petugas meninjau status pesanan dan ketersediaan. Model multi-penjual serta komisi memerlukan penilaian dan keputusan tersendiri.

Sumber `src/server/supabaseMarketplace.ts`, [panduan marketplace](../10_MODULES/MARKETPLACE.md).

### Multi-unit

Kelola struktur unit dan hubungan organisasi. Pilih unit sesuai kewenangan saat meninjau data atau laporan. Pelaporan lintas unit bergantung pada cakupan badan hukum, pemetaan dan izin.

Sumber `src/pages/SupabaseEnterpriseUnitsManager.tsx`, `src/server/supabaseEnterpriseUnits.ts`, `src/components/AccountingWorkspace.tsx`.

### Pengguna dan pengaturan

Admin mengelola akun, peran serta izin modul, tab, tindakan dan field sesuai kewenangan. Pengaturan lembaga mencakup identitas yang dipakai pada keluaran tertentu. Perubahan izin perlu diuji dengan akun yang tepat. Pengaturan portal publik dapat diterbitkan oleh SuperAdmin pada instalasi yang mengonfigurasi lembaga publik.

Sumber `src/pages/UserManagementView.tsx`, `src/rbac.ts`, `src/pages/SettingsManager.tsx`, [portal publik](../10_MODULES/PUBLIC_PORTAL.md).

### Portal publik

Pengelola berwenang menyiapkan judul, pengantar dan informasi program pada halaman publik. Konten yang dipilih dapat diterbitkan untuk lembaga yang dikonfigurasi pada server. Informasi kontak bersifat pilihan. Formulir pendaftaran publik mengikuti konfigurasi PPDB.

Sumber `src/pages/FrontendOverview.tsx`, `src/components/PublicPortalEditor.tsx`, `src/lib/publicPortalContent.ts`.

### Presensi dan kedisiplinan

Kehadiran dicatat menurut konteks kelas, pegawai atau asrama. Petugas asrama meninjau kejadian disiplin sesuai kewenangan. Laporan membantu melihat riwayat pada cakupan dan periode yang dipilih. Integrasi perangkat gerbang memerlukan pemeriksaan tersendiri.

Sumber `src/server/supabaseBoardingAttendance.ts`, `src/server/supabaseBoardingDiscipline.ts`, `src/server/supabaseAcademic.ts`, `src/server/supabaseHris.ts`.

### Pengadaan

Petugas meninjau permintaan, PO, penerimaan dan riwayat pengadaan sesuai status yang tersedia. PO yang diterima dapat menjadi referensi pada rancangan utang pemasok di Accounting; nilai penerimaan hanya menjadi konteks, sedangkan faktur dan pemetaan tetap diisi serta diverifikasi petugas. Jurnal tidak diposting otomatis. Proses lengkap sampai pembayaran dan rekonsiliasi tetap perlu UAT lintas bagian sebelum dipromosikan sebagai alur menyeluruh.

Sumber [panduan pengadaan](../10_MODULES/PROCUREMENT.md), [alur pengadaan](../10_MODULES/GA_PROCUREMENT_WORKFLOW.md), `src/server/supabaseGeneralAffairs.ts`.

### Integrasi pembayaran

Adapter Midtrans dan simulator Virtual Account tersedia di source, tetapi provider nyata dan menu gateway dikeluarkan dari rilis awal. Pembayaran pada rilis awal memakai alur Finance manual. Integrasi provider memerlukan keputusan tahap, perjanjian, kredensial server, uji sandbox dan verifikasi notifikasi sebelum dapat ditawarkan.

Sumber `src/server/financePaymentGateway.ts`, `src/server/midtransVirtualAccount.ts`, [panduan pembayaran](../10_MODULES/PAYMENT_GATEWAY_VIRTUAL_ACCOUNT.md).

### Audit, bantuan dan analitik

Riwayat perubahan membantu peninjauan tindakan sesuai akses. Fasilitas tiket dan pencatatan umpan balik mendukung tindak lanjut petugas. Ringkasan tren dapat membantu pengambilan keputusan bila data sumber memadai. Kemampuan AI dan proyeksi memerlukan evaluasi akurasi, privasi serta konfigurasi sebelum ditawarkan.

Sumber `src/server/communicationOps.ts`, `src/server/searchFeedbackStore.ts`, `src/utils/dashboardFinanceTrend.ts`, `src/pages/IntelligenceManager.tsx`.

## 4. Contoh alur untuk demo

### Dari pendaftaran hingga rapor

Siapkan kandidat sintetis pada PPDB, jalankan seleksi dan onboarding, lalu pilih santri pada kelas. Masukkan nilai melalui akademik, tinjau rapor dan publikasikan sesuai izin. Tunjukkan tampilan wali setelah publikasi jika akun dan relasinya tersedia.

### Dari tagihan hingga laporan

Siapkan jenis tagihan dan akun buku besar yang terpetakan. Terbitkan tagihan sintetis, terima pembayaran di loket dan periksa kuitansi. Tinjau rancangan jurnal, lakukan persetujuan dan pembukuan sesuai peran. Buka buku besar dan laporan pada periode yang sama, lalu bandingkan angka dengan jurnal sumber.

### Dari setoran hingga peringkat

Siapkan santri, halaqah dan pencatat yang berwenang. Catat setoran pada surat dan ayat yang valid. Buka ringkasan serta peringkat pada periode yang sama. Hasil mengikuti setoran dan cakupan akses.

### Dari desain kartu hingga cetak

Pilih santri atau alumni yang memiliki identitas lengkap. Unggah desain kartu sesuai ukuran, tempatkan nama dan nomor, lalu periksa pratinjau. Cetak contoh dan simpan desain asli untuk pencetakan ulang. Untuk materi publik gunakan identitas sintetis.

## 5. Keluaran dan visualisasi

- Laporan keuangan menampilkan rincian berdasarkan periode dan cakupan, termasuk perbandingan serta rincian bulanan pada laporan yang mendukungnya.
- Rapor memakai nilai dan identitas akademik yang telah ditinjau. Penerbitan mengikuti alur validasi serta izin.
- Surat dan kartu dapat memakai identitas lembaga. Hasil cetak perlu diperiksa pada ukuran kertas atau kartu yang digunakan.
- Kuitansi dan dokumen PPDB memakai data transaksi atau pendaftaran yang tercatat. Periksa status sebelum mencetak ulang.
- Ekspor PDF dan Excel tersedia pada laporan tertentu. Pilihan format mengikuti jenis laporan dan izin pengguna.

## 6. Bahan siap olah untuk promosi

### Judul website

ERP4 Pesantren — Kelola pendidikan dan operasional dalam satu ruang kerja

### Deskripsi pendek

Hubungkan penerimaan santri, akademik, Tahfidz, asrama, keuangan dan operasional pesantren melalui data yang terhubung dan akses sesuai peran.

### Teks flyer

Dari pendaftaran hingga alumni, kelola layanan pesantren dengan alur yang saling terhubung. Pantau perkembangan santri, catat transaksi, susun laporan dan siapkan dokumen dari data lembaga. Hubungi pengelola untuk melihat demo sesuai kebutuhan pesantren Anda.

### Pesan untuk modul dalam rencana

Materi publik boleh memperkenalkan perluasan berikut di bagian **Rencana V2**, dengan penanda bahwa fitur tersebut belum tersedia sebagai kemampuan umum. Contoh teks: “Rencana pengembangan ERP4 Pesantren mencakup laporan terjadwal dan analitik lanjutan, integrasi identitas dan LMS eksternal, dukungan ujian serta presensi berbasis perangkat, POS terbatas tanpa jaringan, pencarian dokumen berbantuan OCR, integrasi tanda tangan elektronik, pendampingan rahasia dengan kontrol akses khusus, serta perluasan pengadaan, marketplace dan pengelolaan privasi.” Jangan mencantumkan tanggal rilis atau menyajikan contoh roadmap sebagai tangkapan layar fitur aktif.

### Ide konten media sosial

- Akuntansi — Tampilkan alur jurnal, buku besar dan laporan dari data demo. Ajakan melihat contoh laporan dengan periode yang sama.
- Tahfidz — Tampilkan target, setoran dan peringkat dari data sintetis. Ajakan mengenal pemantauan hafalan.
- Akademik — Tampilkan nilai, validasi dan pratinjau rapor. Ajakan melihat alur penerbitan.
- Operasional — Tampilkan penempatan kamar, kebutuhan bahan Kitchen dan register Facilities. Ajakan melihat pengelolaan harian.
- Identitas lembaga — Tampilkan pratinjau surat serta kartu dengan desain unggahan dan identitas sintetis.

### Contoh naskah unggahan

Akuntansi. “Dari jurnal ke laporan, setiap angka perlu dapat ditelusuri. Kenali alur COA, pembukuan dan laporan keuangan ERP4 Pesantren. Minta demo menggunakan data contoh.”

Tahfidz. “Pantau target dan setoran santri dalam satu ruang kerja. Lihat bagaimana halaqah, catatan setoran dan peringkat membantu pendamping meninjau perkembangan.”

Akademik. “Siapkan rapor dari nilai yang telah ditinjau. ERP4 Pesantren mendukung alur penilaian, validasi dan publikasi sesuai kewenangan.”

Operasional. “Atur penempatan kamar dan tinjau kebutuhan bahan dapur dengan data yang saling terhubung. Lihat alur kerja Asrama, Kitchen dan Facilities dalam demo ERP4.”

### Susunan halaman website

1. Beranda memperkenalkan manfaat utama dan menyediakan ajakan meminta demo.
2. Halaman pendidikan menjelaskan PPDB, akademik, Tahfidz, LMS dan CBT.
3. Halaman operasional menjelaskan asrama, klinik, laundry, Kitchen, Facilities serta koperasi.
4. Halaman keuangan memperlihatkan alur tagihan, jurnal, laporan dan ekspor dengan data contoh.
5. Halaman dokumentasi menampilkan contoh rapor, surat dan kartu yang diizinkan.
6. Halaman keamanan menjelaskan cakupan akses dan pemisahan data. Klaim sertifikasi hanya digunakan bila tersedia bukti resmi.

### Panduan pemakaian materi

Gunakan tangkapan layar dari versi yang telah diuji dan data sintetis. Periksa ulang izin, konfigurasi dan status fitur sebelum mempublikasikan. Jangan menampilkan kredensial, data kesehatan, identitas santri asli atau informasi keuangan pribadi. Klaim integrasi bank, pengiriman pesan, kecerdasan buatan, kapasitas dan kepatuhan memerlukan bukti terpisah.

## 7. Batas ketersediaan dan verifikasi

Pembaruan 28 Desember 2026: PR #623 melanjutkan Accounting, dokumen/cetakan, operasi, navigasi dan RBAC, serta menambahkan alur konseling privat sesuai keputusan kebijakan lembaga dan riwayat Helpdesk. CI kode fungsional head `62b7cce` lulus untuk database/API/pgTAP, browser UAT, frontend build/Firebase guard dan NPM pada [run 52248442197](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52248442197); replay migrasi sintetis lulus pada [run 52248442181](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52248442181). Head dokumentasi `4a78fd6` juga lulus CI penuh pada [run 52255510699](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52255510699) dan replay pada [run 52255510733](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52255510733). UAT CI memakai database lokal terisolasi dan data sintetis; ini bukan bukti UAT Hostinger/VQE atau penerimaan lembaga.

Katalog ini diselaraskan dengan kode fungsional PR #623 pada head `62b7cce3a20395069a95fc8f34954ce540bc80f7` per 28 Desember 2026. PR masih draft dan belum di-merge. Bukti source menunjukkan jalur implementasi, bukan kesiapan setiap instalasi. Ketersediaan bergantung pada konfigurasi, migrasi, izin, data prasyarat dan UAT. Lihat [register penerimaan](../00_PRODUCT/V2_ACCEPTANCE_REGISTER.md) serta [pembaruan bukti 28 Desember](../00_PRODUCT/V2_ACCEPTANCE_UPDATE_2026-12-28.md).

Penyedia pembayaran, email dan pesan eksternal memerlukan kredensial serta persetujuan masing-masing. Mode luring, perangkat gerbang, OCR, sertifikasi dan analitik prediktif perlu verifikasi ruang lingkup sebelum dijanjikan kepada pelanggan. Fitur yang masih menjadi kandidat tercatat dalam [PRD V2](PRD_V2_COMPETITIVE_GAP.md).

### Pengembangan lanjutan

Bagian ini dapat digunakan untuk halaman **Arah pengembangan** atau presentasi peta jalan. Seluruh butir merupakan kandidat atau perluasan bersyarat. Jadwal, penyedia, dan ketersediaan belum dijanjikan. Sebagian kemampuan dasar sudah tersedia sebagaimana katalog di atas. Status implementasi perlu diperiksa kembali sebelum materi publik diperbarui.

| Area | Dasar yang sudah ada | Pengembangan yang dapat direncanakan | Syarat sebelum ditawarkan |
|---|---|---|---|
| Pengingat lintas kanal | Pengingat tagihan, pengumuman, riwayat email dan jalur pesan tersedia. | Preferensi penerima per kanal, penjadwalan, status gagal dan pengiriman ulang lintas kanal. | Pilih kanal resmi, persetujuan penerima dan uji pengiriman tanpa duplikasi. |
| Pembayaran tambahan | Adapter Virtual Account ada di source, tetapi gateway provider dan simulator tidak ditawarkan pada rilis awal. Alur pembayaran manual Finance tetap tersedia. | Pertimbangkan integrasi provider pada tahap terpisah jika lembaga menetapkan kebutuhan dan penyedia. | Persetujuan cakupan, perjanjian penyedia, uji sandbox, verifikasi notifikasi, rekonsiliasi, dan keputusan aktivasi. |
| Identitas dan LMS eksternal | Akun ERP4, LMS, kelas dan peserta tersedia. | SSO atau pertukaran data dengan Moodle dan penyedia identitas yang disetujui. | Sepakati pemetaan akun, peran, kelas, pencabutan akses dan penanganan konflik. |
| Ekosistem pendidikan | Jadwal, kelas, penilaian dan alur publikasi rapor tersedia. | Perluasan sinkronisasi peserta dan perubahan jadwal lintas sistem. | Uji perubahan jadwal, penugasan pengajar dan konsistensi peserta. |
| Ujian dan perangkat | Bank soal, penugasan serta penyimpanan jawaban CBT tersedia. | Dukungan perangkat atau jaringan lokal untuk kebutuhan ujian tertentu. | Tentukan perangkat, kapasitas, keamanan dan skenario putus sambung. |
| Presensi gerbang | Presensi kelas, pegawai dan asrama tersedia sesuai domain. | Hubungkan perangkat gerbang dan penanganan perbedaan catatan perangkat. | Pilih perangkat, uji waktu, identitas, pengulangan dan rekonsiliasi. |
| Operasi luring | Antrean untuk alur tertentu dan pemulihan koneksi tersedia. | Perluas sinkronisasi atau POS luring untuk operasi yang disetujui. | Tinjau keamanan perangkat, batas transaksi dan resolusi konflik lintas perangkat. |
| Dokumen dan OCR | Berkas privat, metadata, surat dan alur peninjauan tersedia. | Ekstraksi teks atau pencarian isi dokumen dengan peninjauan hasil. | Tentukan format, privasi, akurasi dan kebijakan penyimpanan hasil. |
| Surat dan tanda tangan | Templat, kop, penandatangan dan riwayat penerbitan tersedia pada alur terkait. | Evaluasi integrasi tanda tangan elektronik tersertifikasi. | Pilih penyedia yang sesuai, proses persetujuan dan verifikasi dokumen. |
| Marketplace | Katalog, stok dan pesanan tersedia. | Model multi-penjual dan komisi apabila lembaga membutuhkannya. | Sepakati model bisnis, hak penjual, penyelesaian dan pembatalan. |
| Kepatuhan dan retensi | Tiket permintaan hak data serta riwayat perubahan tersedia. | Otomasi kebijakan retensi dan peninjauan permintaan data. | Tetapkan dasar kebijakan, masa simpan, penanggung jawab dan audit. |
| Analitik lanjutan | Ringkasan, tren dan pengaturan widget tersedia. | Evaluasi laporan terjadwal, analitik prediktif dan pencarian berbantuan AI. | Ukur kualitas data, ketepatan, privasi dan batas penggunaan hasil. |
| Pajak dan pelaporan resmi | Register dan keluaran pajak tersedia pada alur tertentu. | Validasi serta perluasan format pertukaran resmi sesuai kebutuhan. | Tinjau bersama petugas pajak dan uji format untuk periode yang berlaku. |
| Pengoperasian institusi | Aplikasi web dan layanan basis data relasional tersedia. | Evaluasi pemasangan lokal atau jaringan tertutup untuk lembaga dengan kebutuhan khusus. | Sepakati infrastruktur, pencadangan, pemulihan, keamanan dan dukungan. |

### Urutan pembahasan dengan calon lembaga

1. Tunjukkan kemampuan yang tersedia menggunakan data sintetis, misalnya jurnal dan laporan, rapor, kartu, serta kebutuhan bahan Kitchen.
2. Catat kebutuhan tambahan, penanggung jawab dan hasil yang diharapkan. Periksa kemampuan existing serta konfigurasi sebelum mengusulkan pengembangan.
3. Prioritaskan pengingat, portal dan integrasi berdasarkan kebutuhan pilot. Evaluasi perangkat, operasi luring, dan AI setelah batas penggunaan disepakati.
4. Setelah implementasi, periksa alur simpan–baca, izin, isolasi lembaga, keluaran dan pemulihan. Perbarui status katalog berdasarkan bukti pengujian dan penerimaan.

### Contoh naskah peta jalan

“ERP4 Pesantren dikembangkan bertahap mengikuti kebutuhan lembaga. Peta jalan V2 mencakup penyempurnaan pengadaan, konseling dengan perlindungan akses, pelaporan terjadwal, integrasi sistem dan perangkat, serta operasi tanpa jaringan yang aman. Setiap kemampuan akan melalui penetapan kebijakan dan pengujian sebelum dinyatakan tersedia. Hubungi pengelola untuk melihat demo fitur yang sudah siap dan membahas kebutuhan berikutnya.”

Rujukan ruang lingkup dan keputusan terdapat pada [PRD V2](PRD_V2_COMPETITIVE_GAP.md) serta [Goal V2](../00_PRODUCT/GOAL_V2_COMPETITIVE_ADVANCEMENT.md). Gunakan status kandidat pada materi promosi sampai fitur bersangkutan memiliki bukti implementasi dan penerimaan.

