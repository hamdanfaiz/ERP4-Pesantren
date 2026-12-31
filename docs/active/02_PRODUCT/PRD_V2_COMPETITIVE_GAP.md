# PRD ERP4 Pesantren versi 2

**Status** Disetujui secara prinsip oleh pemilik produk pada 21 Desember 2026. Keputusan integrasi dan peluncuran tetap terbuka.

**Tanggal** 21 Desember 2026

**Baseline** `main` pada `f9571785568b11ec97d9ad249841cf435986f3f5`

Pembaruan bukti setelah baseline tersedia di [penerimaan per area V2](../00_PRODUCT/V2_ACCEPTANCE_EVIDENCE_2026-12-22.md).

**Tujuan** Mengembangkan selisih kemampuan yang bernilai bagi pesantren, sambil mempertahankan struktur, transaksi, izin, dan antarmuka ERP4 yang sudah ada.

## 1. Ringkasan keputusan

ERP4 telah memiliki banyak alur yang juga disebut dalam acuan pembanding, termasuk tagihan, pembukuan, akademik, Tahfidz, PPDB, asrama, dan portal wali. Pengembangan berikutnya diarahkan pada kelengkapan alur dan bukti penggunaan. Kandidat prioritas adalah pengingat lintas kanal yang terukur, alur portal publik yang dapat dikelola, dan penguatan integrasi serta ketahanan operasi sesuai kebutuhan nyata.

Pemilik produk juga memprioritaskan keterlihatan laporan keuangan, templat dan cetakan operasional. Sasaran dan kriteria penerimaan rinci tercatat pada [Goal Pengembangan V2](../00_PRODUCT/GOAL_V2_COMPETITIVE_ADVANCEMENT.md).

PRD ini mengusulkan urutan kerja. Implementasi tiap tahap menunggu persetujuan ruang lingkup. Keberadaan kode atau migrasi tidak membuktikan fitur aktif pada Production.

## 2. Sumber dan metode

- Lampiran `PRD ERP4 Pesantren.docx` versi 1.0, terutama bab 3, 5, 6, 8, 10–16, berisi kebutuhan dan ringkasan benchmark. `ROADMAP.md` mencatat klaim penyelesaian proyek pembanding. `KEPUTUSAN.md` mencatat pilihan desain proyek tersebut. Ketiganya menjadi masukan, dengan klaim implementasi yang belum diuji pada proyek pembanding.
- Halaman publik [Akademu](https://www.akademu.id/), [Akademik](https://www.akademu.id/akademik), [Keuangan](https://www.akademu.id/keuangan), [PPDB](https://www.akademu.id/ppdb), [Boarding](https://www.akademu.id/boarding), [Kehadiran](https://www.akademu.id/kehadiran), dan [Pengumuman](https://www.akademu.id/pengumuman) ditinjau pada 21 Desember 2026. Halaman pemasaran menunjukkan kemampuan yang diklaim vendor. Detail internal, kontrak layanan, dan kualitas penggunaan memerlukan demo atau uji langsung.
- Baseline ERP4 diperiksa melalui kode, migrasi dan dokumentasi pada commit di atas. Rujukan tambahan ialah [audit Akademu](../00_PRODUCT/AKADEMU_CAPABILITY_AUDIT_2026-12-17.md), [penerimaan tujuan](../00_PRODUCT/GOAL_ACCEPTANCE_2026-12-20.md), [matriks runtime](../00_PRODUCT/MODULE_RUNTIME_FLAG_MATRIX.md), dan [ketahanan luring](../05_ARCHITECTURE/OFFLINE_RESILIENCE.md). Pemeriksaan ini berupa penelusuran sumber. Tidak dilakukan UAT langsung, pemeriksaan database Production, atau pengujian kompetitor dengan akun pelanggan.
- Arsip `erp4-pesantren-0.1.0-20261220.zip` diperiksa sebagai referensi tambahan. Isinya berupa build web, JavaScript API terkompilasi dan 30 migrasi SQL Drizzle. Metadata menyebut commit `dbfb141` dengan perubahan belum di-commit. Berkas TypeScript asli dan source map tidak ditemukan. Rute dan sebagian logika terkompilasi dapat ditinjau, tetapi versi bersih serta perilaku runtime belum dapat dipastikan. Arsip tidak dijalankan.

Status dalam matriks berarti **Ada** untuk bukti kemampuan sejenis dalam sumber, **Parsial** untuk kemampuan yang sudah ada dengan batas teridentifikasi, **Kandidat** untuk kebutuhan yang belum ditemukan bukti setara, dan **Verifikasi** bila bukti belum cukup. Status ini tidak menyatakan kesiapan deployment. Referensi file merupakan titik masuk untuk peninjauan berikutnya.

## 3. Temuan pembanding

| Kemampuan yang ditonjolkan | Sumber dan kekuatan bukti | Implikasi untuk ERP4 |
|---|---|---|
| Tagihan, kuitansi, akuntansi dan tabungan dalam satu alur | Halaman Keuangan Akademu menjelaskan setoran massal, persetujuan penarikan, laporan dan impor saldo awal. Klaim publik. | Gunakan buku besar dan tabungan yang sudah ada. Periksa khusus migrasi saldo awal dan rekonsiliasi sebelum menambah proses. |
| Jadwal, nilai, rapor dan akses wali | Halaman Akademik menjelaskan deteksi bentrok, templat rapor, impor nilai dan rilis ke wali. Klaim publik. | Pertahankan alur akademik; uji kesesuaian templat dan pembatasan publikasi dengan sekolah pilot. |
| Penerimaan dan asrama | Halaman PPDB dan Boarding menjelaskan jalur, pemeriksaan berkas, wawancara, izin dan kunjungan. Klaim publik. | Evaluasi kapasitas reservasi kunjungan dan kebijakan persetujuan pada alur yang sudah ada. |
| Pengumuman dan komunikasi wali | Halaman Pengumuman menampilkan penjadwalan dan status baca. Klaim publik. | ERP4 sudah memiliki penerbitan dan status baca. Ukur cakupan pengiriman eksternal dan penanganan kegagalan. |
| Operasi pesantren yang luas | PRD pembanding memuat 29 modul, termasuk dapur, integrasi, pajak dan luring. Roadmap menyebut sejumlah alur selesai. | Perlakukan sebagai daftar kandidat, bukan bukti bahwa setiap fitur kompetitor beroperasi. Utamakan kebutuhan pelanggan pilot. |

### 3.1 Temuan dari arsip build tambahan

Nama berkas berikut merujuk lokasi di dalam arsip. Rute yang ditemukan membantu memperinci kebutuhan. Keberhasilan operasionalnya masih perlu diuji.

| Area | Bukti pada arsip dan ERP4 | Rekomendasi |
|---|---|---|
| Dapur | `api/dist/routes/dapur.js` memuat bahan, resep, menu, produksi, diet dan laporan. ERP4 memiliki inventaris di `src/server/supabaseGeneralAffairs.ts` dan `src/server/supabaseCooperative.ts`. | Kandidat ekstensi perencanaan menu, kebutuhan bahan dan pencatatan produksi. Pakai katalog stok yang ada setelah menilai kepemilikan data dan kebutuhan alergen. |
| Pembayaran | `api/dist/pembayaran/` memuat adapter Midtrans, Xendit, Duitku dan BSI. ERP4 memiliki `src/server/financePaymentGateway.ts` dan `src/server/midtransVirtualAccount.ts`. | Integrasikan penyedia tambahan hanya bila dibutuhkan. Periksa validasi notifikasi, idempotensi dan rekonsiliasi. Keberadaan adapter belum membuktikan koneksi bank aktif. |
| LMS dan identitas | `api/dist/routes/moodle.js` dan `api/dist/integrasi/sso.js` memuat sinkronisasi Moodle dan alur SSO. ERP4 memiliki LMS native di `src/server/supabaseLms.ts`. | Pertahankan LMS. Evaluasi pertukaran data atau SSO jika lembaga memakai Moodle. Penggantian LMS memerlukan keputusan tersendiri. |
| Dompet dan kasir | `api/dist/routes/dompet.js` memuat topup, penarikan, belanja dan pembatalan. ERP4 memiliki `src/components/StudentSavingsWorkspace.tsx` dan `src/server/supabaseCooperative.ts`. | Uji kesetaraan aturan belanja, persetujuan dan pembatalan. Tambahkan hanya kontrol yang belum tersedia, dengan posting dan rekonsiliasi yang dapat diaudit. |
| Kepatuhan | `api/dist/routes/kepatuhan.js` memuat tiket, persetujuan privasi, permintaan subjek data dan retensi. ERP4 memiliki tiket di `src/server/communicationOps.ts` dan audit dokumen di `src/server/supabaseDocuments.ts`. | Verifikasi kebijakan retensi dan proses permintaan hak subjek. Rancang tambahan setelah dasar hukum, penanggung jawab dan batas akses disetujui. |
| Kehadiran dan luring | `api/dist/routes/presensi.js`, `api/dist/sinkron/idempoten.js` dan `api/dist/sinkron/konflik.js` menunjukkan rute gerbang serta utilitas sinkronisasi. ERP4 memiliki presensi domain dan antrean `src/lib/offlineOutbox.ts`. | Periksa kebutuhan perangkat gerbang dan konflik lintas perangkat. Pertahankan antrean yang ada serta uji pemulihan koneksi dan pencegahan duplikasi. |

### 3.2 Penempatan menu operasional dan kepemilikan persediaan — 31 Desember 2026

Halaman publik vendor berikut ditinjau untuk memeriksa pola pengelompokan fungsi. Rincian di bawah merupakan klaim pemasaran/dokumentasi vendor; bukan bukti kualitas runtime atau kesesuaian untuk setiap pesantren.

| Sumber pembanding | Pola yang ditampilkan | Keputusan untuk ERP4 |
|---|---|---|
| [Starfield — software pesantren](https://starfield.id/software-pesantren.html) | Menyebut koperasi, laundry, dan dapur sebagai unit usaha dengan laporan operasional masing-masing; inventaris dan aset dijelaskan sebagai cakupan tersendiri. | Tampilkan Kitchen sejajar dengan operasi harian, sementara barang inventaris dan peralatan tetap memakai kepemilikan domain yang eksplisit. |
| [Klasstra — Transport & GPS Fleet](https://www.klasstra.com/product/features/transport-management) | Menyajikan transportasi/armada sebagai area kerja tersendiri, meliputi rute, kendaraan, pengemudi, perawatan dan alokasi siswa. | Jadikan Fleet & Logistics menu sejajar di Operations. Pertahankan register aset yang sama sebagai sumber data kendaraan; menu terpisah tidak berarti tabel aset paralel. |
| [MERP School Management](https://ierp.com.my/MERP/scms-details.php) | Menjelaskan tagihan melalui Accounts Receivable/General Ledger, pembelian melalui Purchasing/Accounts Payable, toko dan dapur melalui Inventory, serta peralatan melalui Fixed Assets/Maintenance. | Pertahankan integrasi ke buku Finance/Accounting, tetapi jangan campur saldo bahan dapur dengan aset/peralatan Facilities. |
| [Odoo — Fast Food](https://www.odoo.com/documentation/20.0/industries/food/fast_food.html) dan [Food Distribution](https://www.odoo.com/documentation/20.0/industries/manufacturing/food_distribution.html) | Dapur menghubungkan POS, kitchen display, perencanaan staf, pembelian dan stok. Operasi Fleet tetap memiliki fungsi kendaraan/pengemudi/perawatan yang terhubung dengan stok, pembelian dan invoicing. | Hubungkan proses lintas fungsi melalui referensi yang ada. Jangan memindahkan kepemilikan transaksi atau membangun ulang inventory/asset ledger. |

**Rekomendasi navigasi yang diterapkan:** Finance, Accounting, Kitchen, dan Fleet & Logistics menjadi pilihan sejajar dalam kelompok Operations. Facilities tetap berada di Resource Management. Pada layar besar, navigasi Finance dan Accounting memakai kategori dan daftar fungsi bertingkat; pada layar sempit, kategori dan fungsi dipilih lewat kontrol ringkas. Ini mengurangi deretan tab sekaligus mempertahankan fungsi dan izin yang ada.

**Batas inventaris yang diterapkan:** bahan makanan dan consumable dikelola pada scope stok Kitchen; housekeeping tetap pada Facilities; peralatan dapur tetap aset Facilities. Transfer barang hanya terjadi setelah petugas mengklasifikasikan dan mengonfirmasi item, tidak berdasarkan pencocokan nama otomatis. Data dan mutasi historis dipertahankan.

## 4. Matriks kemampuan dan gap

| Area | Status ERP4 dan bukti sumber | Gap atau tindakan yang diusulkan |
|---|---|---|
| 1. Dashboard | Parsial · `src/server/supabaseDashboard.ts`, `docs/active/10_MODULES/DASHBOARD.md` | Ringkasan dan tren tersedia. Evaluasi kebutuhan penyusunan widget mandiri dan laporan terjadwal sebelum membuat pengaturan baru. |
| 2. Master Data | Ada · `src/server/supabaseReferenceCatalog.ts`, `src/server/supabaseNamingSeries.ts`, `src/components/MasterDataExchange.tsx` | Relasi dan templat tersedia. Uji pemetaan impor lintas entitas serta penanganan duplikat sesuai kebutuhan migrasi. |
| 3. Akuntansi | Ada · `src/server/supabaseAccounting.ts`, `src/components/AccountingWorkspace.tsx` | Buku besar, dana, laporan dan persetujuan sudah ada. Tinjau pemetaan akun dan kebijakan laporan bersama akuntan. |
| 4. Tagihan & pembayaran | Parsial · `src/server/supabaseFinance.ts`, `src/components/FinanceCashier.tsx`, `src/server/financeBillEmail.ts` | Loket dan pengingat tersedia. Periksa jadwal pengiriman lintas kanal dan status gagal untuk pengingat otomatis. |
| 5. Pajak | Parsial · `supabase/migrations/20270513000000_accounting_tax_register.sql`, `src/components/PayrollPph21Assistant.tsx` | Register dan simulasi tersedia. Validasi keluaran impor resmi dan aturan pajak bersama petugas. |
| 6. ZISWAF | Ada · `src/server/supabaseDonation.ts`, `src/lib/zakatMalEstimate.ts` | Kampanye, dana dan jurnal tersedia. Periksa format laporan donatur dan penyaluran sesuai kebijakan amil. |
| 7. PPDB | Ada · `src/server/supabasePpdb.ts`, `src/server/supabasePublicPpdb.ts` | Pendaftaran, seleksi dan onboarding tersedia. Uji alur jalur, kuota, bukti dan status pada tenant pilot. |
| 8. Akademik & Diniyah | Ada · `src/server/supabaseAcademic.ts`, `src/components/DiniyahRuleSettings.tsx` | Jadwal, nilai dan rapor tersedia. Templat dan publikasi memerlukan validasi kebijakan lembaga. |
| 9. LMS | Parsial · `src/server/supabaseLms.ts`, `supabase/migrations/20270720000000_lms_schedule_instructor_sync.sql` | Kursus, tugas dan relasi jadwal tersedia. Penarikan otomatis peserta dan alur perubahan jadwal memerlukan keputusan. |
| 10. CBT | Parsial · `src/server/supabaseCbt.ts`, `src/lib/cbtAnswerSync.ts` | Bank soal dan pengumpulan tersedia. Uji kapasitas serentak dan kebutuhan penguncian perangkat atau server LAN secara terpisah. |
| 11. Tahfidz & Tahsin | Ada · `src/server/supabaseTahfidz.ts`, `src/components/SupabaseTahsinProgress.tsx` | Setoran, target, peringkat dan sertifikat tersedia. Periksa katalog jilid per edisi bila diperlukan. |
| 12. Asrama | Parsial · `src/server/supabaseBoardingPermits.ts`, `src/server/boardingGuardianVisits.ts` | Izin, penempatan, kunjungan dan kehadiran tersedia. Reservasi kapasitas ruang kunjungan masih kandidat. |
| 13. Library | Ada · `src/server/supabaseLibrary.ts`, `src/server/supabaseLibraryAssets.ts` | Katalog, sirkulasi dan aset digital tersedia. Verifikasi akses berkas, denda dan aturan pinjam di pilot. |
| 14. SDM & payroll | Parsial · `src/server/supabaseHris.ts`, `src/components/PayrollRegister.tsx`, `supabase/migrations/20270716000000_payroll_settlements.sql` | Direktori, presensi, cuti dan register tersedia. KPI, rekrutmen, dan kebijakan penggajian perlu konfirmasi per alur. |
| 15. General Affair & pengadaan | Verifikasi · `src/server/supabaseGeneralAffairs.ts`, `docs/active/10_MODULES/PROCUREMENT.md` | Permintaan dan aset memiliki jalur tersendiri. Dokumen pengadaan menyebut simulasi; petakan PR–PO–penerimaan dan vendor ke runtime sebelum menambah fitur. |
| 16. Dapur | Parsial · `src/components/GaKitchenWorkspace.tsx`, `src/server/supabaseGeneralAffairs.ts`, `supabase/migrations/20270803000000_ga_kitchen_planning.sql`, `supabase/migrations/20270815000000_separate_kitchen_consumables.sql`, `supabase/migrations/20270817000000_kitchen_inventory_categories.sql`, `scripts/test-kitchen-material-requirements.ts`, `supabase/tests/ga_kitchen_planning.test.sql` | Rencana menu, resep, kebutuhan bahan, laporan, produksi, peninjauan alergen dan persediaan Kitchen terpisah sudah tersedia pada source. Gap yang tetap terbuka: dukungan kebutuhan diet/alergen yang ditetapkan lembaga dan verifikasi simpan-baca, pemisahan saldo, mutasi produksi, serta penolakan akses melalui Supabase lokal/staging. Jangan menganggap laporan source sebagai bukti runtime. |
| 17. Aset | Parsial · `src/server/supabaseGeneralAffairs.ts`, `docs/active/10_MODULES/ASSET_MANAGER.md` | Register dan pemeliharaan telah didokumentasikan. Cocokkan mutasi, nilai buku dan aset wakaf dengan alur akuntansi. |
| 18. E-Office | Parsial · `src/server/supabaseDocuments.ts`, `docs/active/10_MODULES/DOCUMENT_MANAGER.md` | Surat dan review tersedia pada dokumen. Verifikasi disposisi, tanda tangan tersertifikasi dan retensi sebelum menetapkan gap. |
| 19. E-Document | Parsial · `src/server/supabaseDocuments.ts`, `src/server/communicationAttachment.ts` | Berkas privat dan alur review tersedia. Pemilik produk memilih tidak melakukan penghapusan otomatis sebelum lembaga menetapkan masa retensi. OCR dan pencarian isi tetap memerlukan pemeriksaan tersendiri. |
| 20. Alumni | Ada · `src/server/supabaseAlumni.ts`, `docs/active/10_MODULES/ALUMNI_NETWORK.md` | Direktori, kegiatan dan tracer terdokumentasi. Uji persetujuan publikasi dan privasi kontak. |
| 21. Marketplace | Parsial · `src/server/supabaseMarketplace.ts`, `src/server/marketplacePermissions.ts`, `supabase/migrations/20270921000000_marketplace_order_category_snapshot.sql`, `docs/active/10_MODULES/MARKETPLACE.md` | Katalog, stok, pesanan, nilai/rata-rata transaksi selesai, distribusi per kategori, dan perbandingan tujuh hari kalender terakhir dengan tujuh hari sebelumnya tersedia sesuai izin status/nilai. Keputusan pemilik produk mengizinkan etalase publik dan rasio sesi-ke-permintaan. Implementasi kandidat PR #623 memakai portal tenant yang sudah ada, permintaan non-binding tanpa reservasi stok/pembayaran, dan agregat sesi anonim. Penerapan/CI PR dan UAT tetap harus dibuktikan. Multi-penjual/komisi belum menjadi cakupan. |
| 22. Tabungan & kantin | Parsial · `src/components/StudentSavingsWorkspace.tsx`, `src/server/supabaseCooperative.ts` | Tabungan dan persetujuan penarikan tersedia. Verifikasi batas belanja, penyelesaian kasir dan kebijakan saldo sebelum memperluas POS. |
| 23. Kedisiplinan & konseling | Parsial · `src/server/supabaseBoardingDiscipline.ts`, `src/server/supabaseBoardingCounseling.ts`, `supabase/tests/boarding_counseling_privacy.test.sql` | Source kandidat PR #623 memuat alur sesi privat dengan konselor yang ditugaskan per kasus serta Admin/SuperAdmin berizin tenant; Santri dan Wali terpilih memberi persetujuan sebelum sesi dan hanya menerima ringkasan yang dipilih konselor. Konselor menentukan cakupan pembaca staf per kasus; cetak/ekspor dan lampiran bersifat pilihan per kasus serta tunduk pada izin rinci. Koreksi dicatat append-only, audit ditinjau bulanan, retensi otomatis menunggu kebijakan lembaga, dan kasus mendesak memakai kanal eksternal. CI pgTAP/replay/build lokal terisolasi lulus. Runtime tetap nonaktif; pemulihan kunci, UAT Hostinger/VQE, dan penerimaan operasional belum terbukti. |
| 24. Kesehatan | Ada · `src/server/supabaseHealthcare.ts`, `src/pages/SupabaseHealthcareManager.tsx` | Kunjungan dan data kesehatan tersedia. Periksa akses, retensi dan batas data medis sebelum integrasi. |
| 25. Presensi & gate | Parsial · `src/server/supabaseBoardingAttendance.ts`, `src/server/supabaseBoardingGateEvents.ts`, `src/server/supabaseAcademic.ts`, `src/server/supabaseHris.ts` | Kehadiran per domain dan impor CSV log gerbang tenant-scoped tersedia. Pemilik produk menyatakan belum ada perangkat yang dipilih; adapter protokol fisik ditunda hingga lembaga menentukan model dan formatnya. CSV tetap menjadi jalur uji yang dapat dipakai. |
| 26. Komunikasi & portal wali | Parsial · `src/server/communicationAnnouncements.ts`, `src/server/communicationEmail.ts`, `src/server/openWaGateway.ts` | Pengumuman, penjadwalan dan email tersedia. Kanal resmi, preferensi, status kirim dan penanganan gagal perlu verifikasi ujung ke ujung. |
| 27. Integrasi | Parsial · `src/server/financePaymentGateway.ts`, `src/server/midtransVirtualAccount.ts`, `docs/active/10_MODULES/PAYMENT_GATEWAY_VIRTUAL_ACCOUNT.md` | Adapter dan simulator Midtrans VA tersedia di source. Pembayaran provider nyata dikeluarkan dari rilis awal dan harus tetap fail-closed. Aktivasi provider, SSO, serta integrasi pemerintah hanya dipertimbangkan pada tahap terpisah setelah ada kebutuhan, kontrak, dan uji sandbox yang disetujui. |
| 28. Analitik & AI | Lulus pengembangan · `src/pages/SupabaseDashboardOverview.tsx`, `src/utils/dashboardOperationalSignalExplanation.ts`, `src/utils/dashboardFinanceTrend.ts`, `src/components/FinanceTrendAnalysis.tsx` | Empat sinyal operasional menampilkan modul sumber dan kondisi pemicunya. Proyeksi tiga bulan memiliki backtest rolling-origin yang membandingkan prediksi histori dengan realisasi berikutnya, termasuk galat per horizon dan pembanding rata-rata tiga bulan; ringkasan tersedia pada UI dan ekspor PDF/Excel. Uji source dan UAT sintetis lulus pada CI. Hasil data lembaga, UAT hosting, dan penerimaan operator tetap terbuka sebagai tahap penerimaan. |
| 29. Helpdesk, audit & kepatuhan | Lulus pengembangan · `src/pages/SupabaseCommunicationHub.tsx`, `src/utils/communicationPrivacyExport.ts`, `src/server/communicationOps.ts`, `src/server/supabaseUserAccessReview.ts`, `src/components/UserAccessMonthlyReview.tsx`, `supabase/migrations/20270925000000_communication_ticket_assignment.sql`, `supabase/tests/communication_ticket_assignment.test.sql`, `supabase/tests/user_access_monthly_review.test.sql` | Admin menugaskan/memindahkan tiket hanya ke petugas aktif tenant yang sama; petugas hanya memproses tiket yang ditugaskan; assignment idempoten dan append-only dalam riwayat. Paket JSON metadata Helpdesk, permintaan hak data, dan tinjauan akses bulanan memakai endpoint tenant-scoped yang ada, terbatas hingga 500 tiket, 10.000 permintaan, dan 12 bulan, mensyaratkan izin Admin/SuperAdmin untuk ketiga sumber, tidak membawa nama atau teks bebas, dan bukan snapshot atomik atau sertifikasi. Tidak ada penghapusan otomatis sampai lembaga menetapkan masa retensi. CI terisolasi lulus pada PR #623 head `71b0dab`; UAT lingkungan lembaga dan penerimaan organisasi tetap terbuka. |

## 5. Prinsip perubahan dan batas arsitektur

1. Pertahankan React/Vite, server yang ada, Supabase/PostgreSQL, kontrak API, identitas tenant, dan skema transaksi. Rancangan Laravel/Vue atau Moodle pada lampiran menjadi bahan pembanding. Perubahan arsitektur memerlukan keputusan tersendiri.
2. Gunakan kembali `finance_ledger`, buku besar dan jurnal yang sudah berjalan. Pemetaan sumber, idempotensi dan persetujuan terpisah berlaku untuk transaksi tambahan. Jangan memposting ulang histori secara otomatis.
3. Pertahankan RBAC tingkat modul, tab, tindakan dan field serta pemeriksaan tenant di server. Tambahan hak harus memiliki uji penolakan akses. Data sensitif mengikuti kebijakan akses dan audit.
4. Utamakan integrasi dan ekstensi kecil. Fitur yang sudah setara mendapat pengujian atau penyempurnaan, tanpa modul paralel. Keputusan pembanding tentang koperasi saja, Moodle, dan WhatsApp resmi belum otomatis berlaku pada ERP4.
5. Dukungan luring dibatasi operasi yang telah diuji. Transaksi sensitif memerlukan validasi server. Kebutuhan POS luring atau sinkronisasi on-premise harus memiliki desain konflik, keamanan perangkat, dan rekonsiliasi tersendiri.

## 6. Tahapan pengembangan yang diusulkan

| Tahap | Ruang lingkup | Kriteria penerimaan |
|---|---|---|
| 0 · Validasi | Pemilik produk memilih pelanggan pilot, kebutuhan wajib dan kebijakan integrasi. Cocokkan matriks dengan demo dan uji staging. | Setiap kandidat memiliki pemilik, bukti, prioritas dan keputusan lanjut/tunda. Tidak ada perubahan transaksi. |
| 1 · Pengingat | Perluas pengingat tagihan dan pengumuman melalui jalur komunikasi yang ada. Tambahkan preferensi serta status kanal yang disetujui bila belum tersedia. | Pengiriman terjadwal menghormati izin dan persetujuan; percobaan ulang tidak menggandakan pesan; kegagalan terlihat dan dapat ditinjau. |
| 2 · Portal & operasional | Tinjau halaman publik tenant, pengaturan isi, dan alur reservasi kunjungan. Tambahkan hanya bagian yang terbukti belum tersedia. | Admin dapat mengelola konten berizin; publik tidak melihat data pribadi; reservasi bersamaan tidak melebihi kapasitas yang disetujui. |
| 3 · Integrasi & laporan | Setelah persetujuan, perluas penyedia pembayaran atau ekspor resmi yang diprioritaskan. Uji rekonsiliasi saldo awal dan integrasi pajak. | Sandbox berhasil, notifikasi terverifikasi dan idempoten, transaksi lama tetap utuh, selisih dapat ditinjau petugas. |
| 4 · Pengembangan lanjut | Evaluasi dapur, POS/luring, perangkat, dasbor kustom dan AI berdasarkan permintaan pilot. | Setiap fitur memiliki bukti kebutuhan, kajian privasi, uji cakupan izin, serta metrik ketepatan dan kapasitas yang disepakati. |

## 7. Validasi dan ukuran keberhasilan

- Uji kontrak API, migrasi pada database terisolasi, izin lintas tenant/role, dan simpan–baca ulang dengan data sintetis. Periksa kegagalan jaringan, pengiriman ulang, konflik, dan pembatalan.
- Untuk laporan keuangan, cocokkan saldo sumber dengan jurnal dan laporan yang disetujui. Tinjau kebijakan bersama akuntan serta petugas pajak sebelum penggunaan nyata.
- Ukur waktu penyelesaian alur, persentase pesan terkirim/dibaca, keberhasilan sinkronisasi, dan jumlah transaksi yang membutuhkan koreksi. Tetapkan baseline dan target bersama pelanggan pilot.
- UAT mencakup Admin, petugas, Ustadz, Santri dan Wali sesuai alur. Catat commit, konfigurasi, hasil dan batas pengujian. Penggabungan kode tidak membuktikan migrasi atau deployment Production.

## 8. Keputusan yang memerlukan persetujuan

1. Tentukan kanal komunikasi resmi, penyedia dan mekanisme persetujuan penerima. Lampiran mengutamakan WhatsApp Business API resmi, sementara source memiliki jalur OpenWA yang perlu ditinjau.
2. Pembayaran melalui provider nyata dikeluarkan sementara dari rilis awal. Pertahankan adapter dan simulator tanpa kredensial aktif; pemilihan provider, biaya, perjanjian merchant, uji sandbox, webhook, rekonsiliasi, dan aktivasi memerlukan tahap serta persetujuan terpisah.
3. Pemilik produk menyetujui etalase publik satu tenant dan pengukuran sesi etalase menuju permintaan produk. Etalase tetap nonaktif sampai SuperAdmin menerbitkannya; permintaan tidak memotong stok dan pembayaran provider nyata tetap tidak tersedia. Multi-penjual/komisi belum disetujui.
4. Tetapkan kebutuhan on-premise, layanan LAN, target beban dan pemulihan. Bukti uji luring atau kapasitas tidak boleh disimpulkan dari daftar fitur.
5. Setujui urutan tahap dan penanggung jawab sebelum implementasi. Perubahan skema, konfigurasi Production, dan peluncuran memerlukan proses persetujuan tersendiri.

## 9. Batas dokumen

Dokumen ini adalah rencana pengembangan. Tidak ada perubahan kode aplikasi, migrasi, data, atau konfigurasi Production dalam penyusunan PRD ini. Matriks perlu diperbarui setelah pemeriksaan runtime dan UAT tiap tahap.

## 10. Keputusan lanjutan pemilik produk — 31 Desember 2026

- E-Document dan Helpdesk: tidak ada penghapusan otomatis sebelum lembaga menetapkan masa retensi. Fitur permintaan penghapusan destruktif tetap di luar implementasi sampai kebijakan dan pemilik persetujuan ditetapkan.
- Marketplace: etalase publik dan metrik sesi-ke-permintaan disetujui. Rilis awal memakai permintaan yang belum mengikat, tanpa payment gateway; Admin memeriksa harga/stok sebelum membuat pesanan resmi. Detail source, privasi sesi, dan hasil verifikasi ada di `docs/active/10_MODULES/MARKETPLACE.md`.
- Presensi gerbang: belum ada perangkat fisik yang dipilih. Pertahankan impor CSV dan tunda integrasi protokol perangkat sampai model/format perangkat diketahui.



