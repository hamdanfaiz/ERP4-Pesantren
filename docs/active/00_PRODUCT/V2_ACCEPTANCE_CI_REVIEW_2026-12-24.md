# Tinjauan bukti CI Goal V2 — 24 Desember 2026

Dokumen ini mencatat verifikasi terbaru atas PR #623 dan memisahkan hasil teknis otomatis dari penerimaan lembaga. Bukti ini tidak menyatakan bahwa V2 telah selesai atau layak digunakan pada semua environment.

## Verifikasi ulang worktree aktif — 25 Desember 2026, 13:51 UTC

Pada worktree aktif berbasis `f82f8e9917e8df7a38075a3ea6bd0bf9dee68817`, `npm run test:rbac-permissions`, `npm run test:private-api-schema`, `npm run test:migration-preflight`, `npm run lint`, `npm run test:accounting-report-export`, `npm run test:report-ui`, `npm run test:printable-card-designs`, `npm run test:document-letter-template-fields`, dan `npx tsx scripts/test-accounting-report-refresh.ts` lulus. Pemeriksaan mengonfirmasi batas role/izin dan API privat, preflight migrasi, TypeScript, laporan/ekspor, rapor, kartu, field templat surat, dan kebijakan refresh pada fixture lokal. Tidak ada koneksi atau perubahan database.

Setelah penyeragaman petunjuk Finance/Facilities, penguatan pemeriksaan navigasi menu, dan perbaikan dokumentasi Kitchen, `npm run test:ui-copy` lulus. Pemeriksaan memverifikasi urutan Finance → Accounting, penempatan Kitchen/Fleet di Operations, Facilities di Resource Management, kelompok bagian Finance/Accounting, kontrol navigasi ringkas dan gulir, pemisahan stok Kitchen/Facilities, serta kesesuaian status parsial Kitchen pada matriks PRD dan katalog produk. Dokumen produk membedakan penandaan alergen manual yang sudah ada dari pencocokan kebutuhan diet per santri yang masih rencana; register penerimaan melarang klaim fitur diet sebagai fungsi aktif sebelum kebijakan dan implementasinya diterima. Ini pemeriksaan source/dokumentasi, bukan pengganti uji browser per role atau penerimaan kebijakan diet.

Petunjuk saat laporan belum memiliki templat atau akun belum dipetakan sekarang menunjuk ke panel “Pemetaan templat laporan” pada bagian “Laporan Keuangan”, sesuai lokasi panel di UI. Laporan kosong tanpa akun belum dipetakan kini menjelaskan bahwa belum ada jurnal terposting dan mengarahkan pengguna untuk memposting jurnal lalu memperbarui laporan. `npm run test:report-ui` mencakup status tidak diketahui, akun belum dipetakan, belum ada jurnal terposting, dan laporan tersedia. Pemeriksaan source juga memastikan jalur lama melalui “Pengaturan” tidak muncul lagi. Fixture browser sudah ditambah untuk skenario laporan tanpa jurnal, tetapi rendering skenario itu belum terverifikasi karena browser gagal mulai dengan Crashpad.

Verifikasi ulang `node scripts/test-financial-report-freshness-browser.mjs` tidak mencapai fixture: Chrome keluar dengan kode `4294930433` karena Crashpad gagal diluncurkan; saat memakai Edge sebagai browser pengganti, proses keluar dengan kode `0` sebelum membuat `DevToolsActivePort`. Keduanya berhenti sebelum assertion UI. Runner mendeteksi exit awal dan mempertahankan error start browser jika pembersihan profil sementara ikut gagal. Ini kegagalan start browser pada host lokal, bukan kegagalan assertion aplikasi; keberhasilan runner pada eksekusi lokal sebelumnya tetap dicatat di bawah. Browser laporan belum terverifikasi pada sesi host ini. PgTAP untuk migrasi keluaran konseling terbaru tetap belum dijalankan lokal karena Supabase CLI/Docker tidak tersedia.

Sesudah perubahan kode dan runner tersebut, `npm run lint` dan `npm run build` lulus. Build masih memberi peringatan komentar anotasi Zod dan chunk React PDF sekitar 1,46 MB; keduanya tidak menghentikan build.

## Pemeriksaan laporan lokal terbaru — 25 Desember 2026

- `npm run lint` lulus.
- `npm run build` lulus; bundler tetap memberi peringatan komentar anotasi Zod dan chunk PDF di atas 500 kB.
- `npx tsx scripts/test-accounting-report-refresh.ts` lulus.
- `npm run test:accounting-report-export`, `npm run test:accounting-report-comparison`, `npm run test:report-ui`, `npm run test:document-letter-template-fields`, dan `npm run test:printable-card-designs` lulus lokal.
- `node scripts/test-card-print-sheet-browser.mjs` lulus dengan browser lokal: kartu sintetis ditata dan diukur pada lembar A4 serta Letter. Printer fisik lembaga dan hasil kartu dengan desain/identitas lembaga tetap perlu UAT.
- `npx tsx scripts/test-kitchen-material-requirements.ts` lulus. `node scripts/test-ga-kitchen-uat-http.mjs` tidak dapat dimulai karena Supabase CLI tidak terpasang/tersedia di PATH (`spawnSync supabase ENOENT`); tes ini tidak beralih ke proyek cloud. PgTAP Kitchen juga belum dijalankan lokal.
- Audit baca-saja atas test konseling menemukan dan memperbaiki `instance_id` Auth yang keliru pada satu fixture sintetis. PgTAP atas migrasi keluaran konseling terbaru belum dijalankan lokal karena Supabase CLI/Docker tidak tersedia.
- Browser fixture `scripts/fixtures/financial-report-freshness.tsx` mencakup skenario posting jurnal sintetis yang menerbitkan refresh untuk entitas sama dan memperbarui laporan; fixture menunggu preview awal selesai sebelum menghitung pembaruan.
- `node scripts/test-financial-report-freshness-browser.mjs` lulus setelah izin loopback lokal diberikan kepada Chrome headless. Runner menguji viewport 1100 dan 600 px, termasuk refresh setelah posting. Percobaan sandbox tanpa izin loopback sebelumnya tidak mencapai fixture karena Chrome tidak membuat `DevToolsActivePort`; hasil itu bukan kegagalan assertion aplikasi.
- Tidak ada koneksi atau perubahan Supabase dan tidak ada deployment.

## Pembaruan CI — 25 Desember 2026

CI terakhir yang tercatat lulus pada head `263a36e93180037166d553e80a09d1446316109b`: [Supabase database tests](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51756105872) dan [PTSAS migration replay diagnostic](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51756105881). Workflow database mencakup tes accounting report comparisons/exports, ukuran dan pagination desain/cetak kartu, `boarding_counseling_privacy.test.sql`, uji role/tab/field dalam Chrome terisolasi, dan rangkaian database. Replay membandingkan migrasi pada database lokal terisolasi, backup/restore sintetis, serta drift tercatat.

Pemeriksaan metadata GitHub pada 25 Desember 2026 menunjukkan PR [#623](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/623) masih open dan draft, dengan head `87c0a20034c1dfa1a0ab1cae150eec2f5745921c` dan base `main` `8d15dfed1c35a253f57ec054d9395b7f6a1ed02e`. Bukti CI `263a36e...` di atas tidak boleh dianggap sebagai CI untuk head PR saat ini. Worktree ini berada pada `f82f8e9917e8df7a38075a3ea6bd0bf9dee68817`, mencakup `origin/main` lokal yang sama ditambah 25 commit dan memiliki perubahan belum commit. Karena itu, hasil lokal di bawah belum menjadi hasil CI GitHub untuk perubahan counselling outputs `20270912000000`.

Pada worktree lokal yang berbasis commit `f82f8e9917e8df7a38075a3ea6bd0bf9dee68817` pada 25 Desember 2026, `npm run test:accounting-report-comparison`, `npm run test:accounting-report-export`, `npm run test:finance-discount-report`, `npm run test:printable-card-designs`, `npm run test:document-letter-template-fields`, `npm run test:report-ui`, `node scripts/test-ui-copy.mjs`, dan `node scripts/test-user-messages.mjs` lulus. Tes tersebut memeriksa kalkulasi/perbandingan laporan, ekspor workbook, diskon/tagihan, desain kartu, field templat surat, pratinjau/penyajian rapor, istilah implementasi pada teks pengguna di komponen/halaman aktif non-Legacy, serta 14 skenario pemetaan error aman. Pemeriksaan salinan tidak mencakup halaman bernama Legacy dan bukan UAT atas setiap pesan yang mungkin dikirim layanan. Tes-tes ini tidak mengakses atau mengubah database Supabase. Tes browser lokal untuk navigasi bertingkat dan lembar cetak kartu belum berjalan karena Chrome headless gagal saat memulai Crashpad pada host Windows Codex (exit code `4294930433`). Penambahan `--disable-crash-reporter` tidak mengubah hasil; probe Chrome terisolasi langsung dengan `--headless --dump-dom about:blank` juga keluar dengan kode `-2147483645`. Test cetak kini melaporkan kegagalan startup dengan cepat dan tidak menyamarkannya sebagai kegagalan aplikasi. Pada head CI yang sama, kedua langkah Chrome terisolasi tersebut berhasil.

### Pembaruan pengujian browser navigasi — 25 Desember 2026

Runner lokal `node scripts/test-hierarchical-navigation-browser.mjs` kini lulus pada viewport 1100 dan 600 px setelah Chrome headless mendapat izin membuka loopback lokal. Fixture memeriksa layout desktop, medium dan mobile; pemilihan kategori; akses tab panjang melalui kontrol gulir; pencarian lintas grup dengan keyboard; fokus dan label posisi; serta pilihan tab pada mode ringkas. Semua data hanya fixture sintetis. Tidak ada akses atau perubahan Supabase, dan UAT peran/tenant di Hostinger tetap belum digantikan oleh hasil ini.

`npm run test:ui-modernization-browser` juga lulus. Runner memakai autentikasi mock dan memeriksa navigasi, status koneksi, akun, cetak, pertukaran data, serta landing page. Ini bukti interaksi UI lokal, bukan pengujian layanan Supabase, permission backend, atau UAT lembaga.

Verifikasi ulang worktree konseling: `npm run test:rbac-permissions`, `npm run test:private-api-schema`, dan `npm run test:migration-preflight` lulus. Ini mengonfirmasi batas role/izin rinci, pengecualian schema internal dari Data API, serta pemeriksaan lineage migration, parser, TLS dan inventaris SQL baca-saja. PgTAP atas migrasi keluaran konseling tetap belum dijalankan lokal karena Supabase CLI/Docker tidak tersedia.

Pemeriksaan batas runtime lulus: `npm run test:supabase-runtime-no-firebase` memeriksa 397 modul aktif, 480 berkas sumber, 26 route Supabase dan 26 route migrasi lama yang ditutup; tidak menemukan impor/dependensi Firebase pada runtime aktif. `npm run test:customer-deployment-flags` lulus untuk 23 nilai runtime publik yang diizinkan dan 44 gate server fail-closed. `npm run test:user-messages:security` lulus pada 14 skenario pesan error. Ini membuktikan batas source dan konfigurasi yang diuji, bukan pemindahan data historis dari Firestore ataupun validasi semua environment.

`npm run test:report-download-browser` lulus dengan data/API mock sintetis: form simulasi pajak dan unduhan PDF/Excel berhasil. Hasil ini memeriksa alur browser lokal, tetapi tidak mencocokkan perhitungan pajak dengan transaksi Supabase atau menggantikan tinjauan petugas pajak.

`npm run test:ppdb-board-browser` lulus pada komponen browser dengan calon sintetis. Hasil ini mencakup interaksi papan PPDB pada fixture; ia tidak membuktikan alur database, penyimpanan berkas, onboarding penuh atau isolasi tenant.

`npm run test:cbt-cards-browser` lulus untuk cetak kartu peserta CBT pada browser lokal. Pengujian ini hanya memeriksa cetakan; alur ujian/timer/autosave dan penyimpanan jawaban tetap menjadi gerbang backend/role terpisah.

`npm run test:hris-job-title-catalog` lulus memakai fetch mock. Tes memeriksa katalog jabatan berscope tenant, refresh sebelum formulir pegawai baru, penyimpanan relasi pegawai, penjagaan permintaan usang, dan penolakan tenant silang. Ini menambah bukti untuk laporan bahwa jabatan baru tidak muncul pada formulir, tetapi belum membuktikan UAT simpan-baca pada Supabase.

`npm run test:hris-employee-account-scope` dan `npm run test:hris-shift-scheduling` juga lulus dengan fixture/mock lokal. Cakupan meliputi filter tenant, presensi akun tertaut sendiri, pilihan akun fail-closed, penulisan tautan idempoten, validasi shift, isi RPC, serta penanganan error aman. Keduanya tidak melakukan simpan-baca pada database live.

`npm run test:tahfidz-leaderboard` lulus dengan pemeriksaan source dan response. Leaderboard lifetime menghitung ayat unik yang sudah dihafal, menggunakan tie-breaker stabil, dan membatasi data berdasarkan tenant, peran, serta halaqah. Mode bulanan Ziyadah tetap dibedakan dan tidak disajikan sebagai total hafalan. Ini tidak menjalankan fungsi SQL pada database; UAT tampilan dan pgTAP terkini tetap terbuka.

Tes mock lokal `npm run test:academic-portal`, `npm run test:library-assets`, dan `npm run test:alumni-workflow` lulus. Cakupan meliputi scoping portal akademik per tenant/Santri, validasi aset privat Perpustakaan, serta alur alumni, kegiatan komunitas dan tracer study. Ini bukan uji database/Storage live atau UAT lembaga.

`npm run test:guardian-student-selection` lulus pada enam assertion sintetis untuk pemilihan anak pada portal Wali. Ini menguji pemilih relasi, bukan persetujuan konseling, penerbitan ringkasan, ataupun akses portal berbasis sesi pada database.

Tes Finance lokal `npm run test:supabase-finance-unit-scope`, `npm run test:finance-unit-filter`, dan `npm run test:accounting-accrual-plan` lulus. Cakupan meliputi filter unit dan rencana akrual yang dibatasi aturan/tanggal. Ini tidak memposting jurnal ke database live atau menggantikan rekonsiliasi akuntan.

Tes lokal PPDB `npm run test:ppdb-csv-import`, `npm run test:ppdb-csv-export`, `npm run test:ppdb-bulk-stage`, dan `npm run test:ppdb-onboarding-rooms` lulus. Cakupan meliputi parsing CSV yang menjaga privasi, ekspor, perubahan tahap massal, dan aturan kelayakan kamar pada onboarding. Tes ini tidak menggantikan penyimpanan kandidat/berkas dan akses tenant di backend.

Tes lokal berikut juga lulus: `npm run test:library-circulation-import` (14 kasus pratinjau), `npm run test:cooperative-legacy-import` (17 grup validasi/paginasi), dan `npm run test:crm-broadcast-audience` (8 assertion). Tes tersebut memeriksa impor/validasi dan audiens, bukan transaksi kasir/perpustakaan atau pengiriman kampanye nyata.

Tes lokal Dashboard dan Data Induk lulus: `npm run test:dashboard-data-quality`, `npm run test:dashboard-finance-trend`, `npm run test:master-data-transfer-csv`, dan `npm run test:naming-series-catalog`. Cakupan meliputi pemeriksaan kualitas ringkasan/tren, round-trip CSV dan escaping formula, validasi bentuk/ukuran file, serta enam kontrak katalog penomoran. Ini tidak membuktikan simpan-baca preferensi, impor relasi, atau isolasi tenant pada database.

`npm run test:master-data-student-import-plan` lulus memakai data sintetis dan mock. Tes mencakup relasi referensi kelas/gedung/kamar, kapasitas, alias status Indonesia dan pemetaan status kanonis; ini memeriksa rencana impor, bukan komit transaksi ke database.

Tes Akademik lokal `npm run test:academic-record-pagination`, `npm run test:academic-roster-pagination`, `npm run test:academic-class-pagination`, dan `npm run test:academic-schedule-conflicts` lulus. Cakupan memeriksa cursor/order stabil serta tenant, aktor, role/unit dan pembatasan kelas pengajar, disertai benturan jadwal. Hasil ini tidak membuktikan penerbitan rapor simpan-baca di environment lembaga.

Tes Asrama `npm run test:boarding-occupancy-report`, `npm run test:boarding-delay-report`, dan `npm run test:boarding-return-timing` lulus untuk kapasitas kamar, keterlambatan, dan perhitungan waktu kembali. Ini memeriksa logika laporan; reservation/penempatan dan penyimpanan database tetap menjadi gate terpisah.

Tes simulasi pajak lokal `npm run test:pph21-monthly`, `npm run test:pph23`, `npm run test:pph-final-rent`, dan `npm run test:ppn` lulus. Ini memverifikasi rumus simulasi yang diuji, bukan pengiriman/rekonsiliasi pajak aktual atau persetujuan petugas pajak.

Tes Tahfidz lokal `npm run test:supabase-quran-catalog`, `npm run test:tahfidz-target-precision`, `npm run test:tahfidz-achievements`, dan `npm run test:tahfidz-cohort-analysis` lulus. Cakupannya meliputi referensi Surah/ayat, presisi target, batch tepercaya, pencapaian, scope tampilan dan analisis cohort. Tes katalog juga memastikan 503 ditangani fail-closed; tidak mengakses layanan cloud.

`npm run test:finance-bill-email` lulus memakai penyedia email sintetis. Ini menguji format/permintaan pengingat tanpa mengirim email nyata; status provider webhook, pembayaran dan rekonsiliasi tetap belum tervalidasi.

## Pemeriksaan tambahan lokal dan staging — 25 Desember 2026

Setelah menambah pilihan cetak/ekspor konseling yang opt-in per kasus dan mematok rehearsal r120, pemeriksaan berikut lulus pada worktree ini: `npm run test:rbac-permissions`, `npm run test:private-api-schema`, `npm run test:migration-preflight`, `npm run test:api-route-auth-policy`, `npm run test:ptsas-migration-inventory`, `node scripts/test-ptsas-cutover-rehearsal.mjs`, `node scripts/test-ptsas-strict-rehearsal-sequence.mjs`, `npm run lint`, dan `npm run build`. `git diff --check` juga lulus. Build tetap memberi peringatan dependensi Zod dan ukuran chunk besar; keduanya tidak menghentikan build.

Uji ulang laporan, cetakan, dan modul terkait juga lulus: `test:finance-discount-report`, `test:accounting-report-comparison`, `test:accounting-report-export`, `test:accounting-accrual-plan`, `test:accounting-donation-plan`, `test:payroll-annual-report`, `test:printable-card-designs`, `test:document-letter-template-fields`, `test:foundation-reporting-advisory`, `test:fund-period-report`, `test:report-ui`, `test:boarding-delay-report`, dan `test:boarding-occupancy-report`. `npm run test:ci-coverage` memastikan seluruh 132 skrip test package terjadwal di workflow database; pemeriksaan cakupan itu sendiri tidak menjalankan seluruh skrip.

Gelombang uji unit/kontrak lokal tambahan mencakup dashboard dan Finance/pajak, CBT (jadwal, monitoring, pengaturan, paginasi, preview peserta, kartu, sinkronisasi jawaban dan timeout), PPDB (CSV, batch, validasi publik dan penempatan), HRIS, Alumni, Perpustakaan, Koperasi, Wali, Komunikasi, Data Induk/CSV/naming series, Tahfidz (leaderboard, target, katalog ayat dan cetak), Akademik, Kitchen, CRM, runtime/deployment, recovery redirect, payment gateway, pesan UI dan trusted proxy. Seluruh tes terkait lulus setelah `test:trusted-proxy-hops` dijalankan dengan izin loopback lokal; pemanggilan awal ditolak sandbox pada `127.0.0.1` sebelum test assertion berjalan. Tes ini membuktikan kontrak dan perhitungan lokal, bukan operasi CRUD ujung ke ujung terhadap VQE, UI browser, atau kesesuaian isi database live.

Validasi lanjutan lokal juga lulus untuk `npm run test:cbt-settings-import` (12 kasus), `npm run test:ppdb-legacy-import` (9 kasus), `npm run test:finance-bill-email` (provider sintetis), `npm run test:customer-compose-env` (82 variabel Compose), `npm run test:load-harness`, dan `npm run test:static-module-recovery`. Tes recovery menggunakan server loopback dan berkas sintetis di direktori sementara; pemanggilan awal diblokir sandbox, lalu lulus saat diizinkan hanya mengakses loopback lokal. Tidak ada tes pada gelombang ini yang mengakses atau menulis Supabase.

Untuk laporan Accounting, `npx tsx scripts/test-accounting-report-refresh.ts` dan `node scripts/test-financial-report-freshness-browser.mjs` juga lulus lokal dengan API sintetis. Browser test memverifikasi pratinjau otomatis, pembaruan berkala dan backoff, indikator kegagalan/pemulihan, navigasi ke jurnal sumber, serta pergantian cakupan dengan permintaan yang tumpang tindih pada lebar 1100 dan 600 piksel. Ini membuktikan perilaku komponen pada fixture; posting jurnal dan penerimaan akuntan di VQE belum diuji.

PgTAP untuk migrasi keluaran konseling dan replay penuh migrasi belum berjalan pada mesin lokal karena Docker dan `psql` tidak tersedia. Penerimaan CI untuk head lokal ini belum ada, dan UAT konseling staging belum dijalankan.

Pembacaan ledger VQE staging yang terpisah (metadata saja) menemukan 283 versi sampai `20270730000000`, dibanding 328 migrasi source. Semua 283 versi ledger cocok tepat dengan nama source; 45 migrasi berikutnya belum tercatat. Rantai ini didokumentasikan pada [snapshot VQE](../06_DATABASE/VQE_STAGING_LEDGER_READ_ONLY_2026-12-25.md). Tidak ada migrasi atau flag yang diterapkan ke VQE atau PTSAS.

Untuk halaman publik, lapisan warna di atas foto banner dikurangi agar foto kampus lebih terlihat pada desktop dan mobile. Source tetap memakai navbar sticky, tiga panel mockup bertepi tajam dengan perspektif, dan tombol pendaftaran berlapis. `npm run build` lulus setelah perubahan CSS; pemeriksaan tampilan visual di browser belum dilakukan.

## Bukti lintas area V2: navigasi dan persediaan

- `src/components/Sidebar.tsx` menempatkan Finance dan Accounting berurutan di Operations, Kitchen sejajar dengan Clinic, Canteen dan Laundry, serta Fleet & Logistics di Operations. Facilities berada di Resource Management.
- `src/pages/SupabaseFinanceManager.tsx` mengelompokkan tab tagihan ke Tagihan, Pembayaran, Pengeluaran, Buku & Rekonsiliasi, Laporan, dan Pengaturan. `src/components/AccountingWorkspace.tsx` dan `src/components/ERPHierarchicalNavigation.tsx` memisahkan kelompok/submodul; tampilan ringkas menggunakan pemilih native pada viewport lebih kecil.
- Migrasi `20270817000000_kitchen_inventory_categories.sql` memberi Kitchen domain kategori terpisah. `supabase/tests/ga_kitchen_planning.test.sql` dan `scripts/test-ga-kitchen-uat-http.mjs` memeriksa penolakan referensi silang, pemisahan daftar/mutasi, dan bahwa peralatan tetap di Facilities.
- Pada run database terbaru untuk head PR, langkah migrasi kategori Kitchen, kebutuhan bahan, tes Kitchen di Chrome, semua navigasi modul, dan navigasi bertingkat desktop/mobile berhasil. UAT pengguna lembaga tetap belum dilakukan.

Hasil ini hanya membuktikan skenario data sintetis di CI terisolasi. Tidak ada migrasi cloud, aktivasi flag, atau UAT portal konseling pada staging. Persetujuan sesi, ringkasan Santri/Wali, retensi, pemulihan kunci, dan penerimaan lembaga tetap terbuka. Head `5369cf0c3ee1e1706a3721c579904e0bfc9751b2` dan run `51732357762`/`51732357736` adalah verifikasi sebelumnya, bukan bukti terbaru untuk head PR.

## Verifikasi lanjutan worktree aktif — 25 Desember 2026, 20:55 WIB

Pada worktree `f82f8e9917e8df7a38075a3ea6bd0bf9dee68817` dengan perubahan lokal yang belum commit, `npm run lint`, `npm run build`, `npm run test:report-ui`, `npm run test:ui-copy`, `npm run test:rbac-permissions`, `npm run test:accounting-report-export`, `npm run test:accounting-accrual-plan`, `npm run test:supabase-finance-unit-scope`, `npm run test:finance-unit-filter`, `npm run test:api-route-auth-policy`, `npm run test:private-api-schema`, `npm run test:migration-preflight`, dan `npm run test:ci-coverage` lulus. `npx tsx scripts/test-accounting-report-refresh.ts` juga lulus. Bukti meliputi status laporan kosong/tidak diketahui/terpetakan, pemetaan UI, ekspor, refresh, filter unit, lint, build, RBAC, rute privat dan jadwal 132 skrip test package di CI. Build tetap memberi peringatan anotasi Zod dan chunk React PDF besar.

`npm run test:api:auth-tenant` berhenti sebelum pengujian karena executable Supabase CLI tidak tersedia (`spawnSync supabase ENOENT`). `npm run preflight:db-migrations` juga tidak dapat memeriksa target karena `SUPABASE_DB_POOLER_URL`/`SUPABASE_DB_URL` tidak tersedia pada proses; tidak ada koneksi database yang dibuat. `npm run test:migration-preflight` murni lulus untuk logika preflight, tetapi tidak menggantikan replay pada database lokal. Tidak ada migration, flag, data atau deployment cloud yang diubah.

### Penyeragaman keadaan laporan kosong — 25 Desember 2026, 21:08 WIB

Keadaan tanpa jurnal pada `src/components/AccountingWorkspace.tsx` kini memakai `ERPNotice` dari design system, dengan judul singkat dan langkah berikutnya. Pesan hanya muncul untuk hasil yang masih segar; saat refresh gagal, data kosong lama tidak disajikan sebagai keadaan terkini. Fixture browser memeriksa keadaan kosong, hilangnya pesan pada kegagalan refresh, dan kemunculannya kembali setelah pulih. `npm run lint`, `npm run test:report-ui`, `npm run test:ui-copy`, dan `npm run build` lulus sesudah perubahan. Runner browser tetap belum mencapai fixture pada host ini: Chrome keluar saat memulai Crashpad (`4294930433`). Tampilan dan assertion browser karena itu masih menunggu bukti dari environment browser yang dapat berjalan.

## Perubahan yang diperiksa

PR [#623](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/623) pada head `69fc629131e3fb9e7a7d90d083af9236cdce6e63` adalah versi sebelum sinkronisasi dengan `main` terbaru. Fondasi sesi konseling rahasia ditambahkan pada commit `d96707449dcc666e483274ba4e836d933b89bc8a`: catatan dienkripsi di server, tabel memaksa RLS dan akses browser langsung ditutup. Flag runtime tetap `false`. PR masih draft dan belum digabung.

## Bukti pengembangan

| Pemeriksaan | Hasil | Batas bukti |
|---|---|---|
| `node scripts/test-ptsas-cutover-rehearsal.mjs` | Lulus | Memeriksa manifest rehearsal dan perlindungan dari perubahan yang tidak sesuai. |
| `node scripts/test-ptsas-strict-rehearsal-sequence.mjs` | Lulus | Memeriksa urutan sumber yang dipatok serta perubahan ledger yang tidak sesuai. |
| `npm run test:migration-preflight` | Lulus | Memeriksa perbandingan versi/nama/SQL, parsing aman, TLS, dan SQL inventaris baca-saja. |
| `npm run test:rbac-permissions` | Lulus | Mencakup batas peran, tab/tindakan/field, enkripsi, dan pembatasan akses konseling. |
| `npm run test:ci-coverage` | Lulus | Memastikan semua 132 skrip test package dijadwalkan pada workflow database CI. |
| `npm run lint` | Lulus | TypeScript tanpa emit. |
| `npm run build` | Lulus | Build frontend dan server berhasil; bundler tetap memberi peringatan ukuran chunk besar, bukan kegagalan build. |

CI pada head PR terbaru lulus:

- [Supabase database tests, run 4114](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51539555959), termasuk migrasi, pengujian API/RBAC, pgTAP, dan uji browser sintetis.
- [PTSAS migration replay diagnostic, retry run 315](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51539555913), termasuk replay, pemeriksaan backup/pemulihan pada data sintetis lokal, serta rekonsiliasi katalog sintetis. Percobaan pertama menemui HTTP 502 pada restart Supabase lokal di runner; retry menyelesaikan seluruh langkah dengan sukses.

Workflow tersebut menggunakan database lokal terisolasi dan data sintetis. Hasilnya tidak membuktikan bahwa migrasi telah diterapkan atau fitur telah diuji pada VQE atau PTSAS Production.

CI pada head sebelum sinkronisasi main lulus:

- [Supabase database tests, run 4115](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51544498748).
- [PTSAS migration replay diagnostic, run 316](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51544498850).

Cabang tersebut kemudian tersinkron dengan perubahan terbaru ke `main`. Perubahan Accounting memakai versi migrasi `20270908000000` untuk membatasi persediaan Facilities, sehingga migrasi konseling dipindahkan ke versi forward-only `20270909000000`. Migrasi cakupan akses per sesi menggunakan versi `20270910000000`; rehearsal gabungan Accounting dan konseling dipatok pada manifest `2026-12-25-r118`. Pada saat catatan 24 Desember ini dibuat, CI atas perubahan terbaru masih diperlukan. Kesimpulan historis itu disupersesi oleh pembaruan CI 25 Desember di bagian atas.

## Status penerimaan

- Area 23, kedisiplinan dan konseling, memiliki implementasi awal; pengujian SQL/pgTAP dan replay terisolasi lulus pada CI terbaru.
- Penerimaan lembaga masih terbuka. Akses catatan mentah dibatasi pada konselor pencatat dan konselor lain yang ditunjuk satu per satu pada kasus; Admin/SuperAdmin tetap dibatasi tenant dan izin rinci. Eskalasi mendesak memakai kanal eksternal. Pihak yang wajib menyetujui sesi, retensi dan penghapusan, frekuensi audit, detail pemulihan kunci, serta UAT masih perlu diselesaikan.
- Belum ada catatan konseling nyata atau migrasi cloud yang dilakukan sebagai bagian dari pemeriksaan ini. Jangan aktifkan flag pada VQE atau Production tanpa keputusan dan UAT yang sesuai.
- Area lain pada [register penerimaan V2](V2_ACCEPTANCE_REGISTER.md) tetap mengikuti skenario masing-masing. Lulusnya rangkaian CI tidak otomatis menerima 29 area sekaligus.

## Modul yang masih direncanakan

Modul yang sudah berada di peta jalan tetap boleh disebut dalam materi produk jika ditandai **rencana**, **kandidat**, atau **sedang dikaji**. Peta status dan daftar rencana ada di [Kapabilitas rencana ERP4](../02_PRODUCT/ERP4_PRODUCT_PLANNED_CAPABILITIES_ID.md). Jangan menampilkannya sebagai menu aktif, fitur yang sudah dapat digunakan, atau komitmen tanggal rilis.

## Navigasi prasyarat laporan Accounting — 25 Desember 2026, 21:17 WIB

Keadaan laporan tanpa jurnal kini menyediakan tombol **Buka bagian Jurnal**. Tombol muncul hanya pada hasil kosong yang masih segar dan hanya diberikan dari workspace saat pengguna memiliki izin membuat atau memposting jurnal; aktivasi tombol berpindah ke tab Jurnal di workspace Accounting yang sama. Pengguna dengan akses laporan baca-saja tetap menerima petunjuk tanpa tombol tindakan.

Fixture `scripts/fixtures/financial-report-freshness.tsx` menegaskan tombol tampil pada laporan kosong dan callback navigasi dipanggil. `npm run lint`, `npm run test:report-ui`, dan `npm run build` lulus setelah perubahan. Build masih memberi peringatan dependensi Zod dan chunk React PDF besar.

Pengujian browser fixture belum lulus: runner headless berhenti sebelum membuka fixture karena Chrome Crashpad gagal memulai (`4294930433`). Mencoba melalui browser desktop juga tidak dapat menjangkau server Vite loopback pada host ini. Karena itu interaksi UI belum terkonfirmasi di browser; skenario assertion tetap berada di fixture untuk dijalankan pada runner/browser yang dapat mengakses lokal. Tidak ada database atau layanan cloud yang disentuh.

## Pemeriksaan navigasi dan keluaran Accounting — 25 Desember 2026

Pada worktree `f82f8e9` beserta perubahan lokalnya, `npm run test:ui-copy` lulus untuk salinan UI, hierarki modul, refresh katalog jabatan HRIS, dan konfirmasi penugasan unit. `npm run test:rbac-permissions` lulus untuk role ceiling, izin tab/tindakan/kolom, batas pemberian modul, Dokumen Digital, proyeksi server, serta akses dan enkripsi konseling. Rangkaian lokal Accounting juga lulus: `test:accounting-report-export`, `test:accounting-report-comparison`, `test:finance-unit-filter`, `test:finance-discount-report`, `test:accounting-accrual-plan`, dan `test:accounting-donation-plan`. Kapabilitas dokumen dan keluaran kartu lulus `test:printable-card-designs`, `test:document-letter-template-fields`, dan `test:document-list-filters`.

Tes ini memeriksa role ceiling, izin tab/tindakan/kolom dan proyeksi server melalui assertion sintetis; ia tidak membuktikan editor RBAC menyimpan lalu membaca kembali override pada database atau menolak request lewat server pada akun uji. Tes lain memeriksa logika ekspor, perbandingan periode, cakupan unit, diskon, rancangan akrual, rancangan jurnal donasi, template surat, filter daftar dokumen, serta validasi desain kartu dengan data sintetis. Hasil tersebut tidak membuktikan posting jurnal dan pembacaan laporan pada database bersama, migrasi cloud, penerbitan/simpan-baca dokumen, atau penerimaan UAT. `test:ui-copy` memeriksa source dan label; runner `scripts/test-hierarchical-navigation-browser.mjs` berhenti sebelum fixture karena Chrome keluar dengan kode `2147483651`, juga saat profil sementara diarahkan ke workspace. Percobaan Edge belum memperoleh hasil fixture: Vite melaporkan scan dependency terputus ketika runner ditutup dan pembersihan profil temporer mendapat `EPERM`. Karena itu fixture responsif `scripts/fixtures/hierarchical-navigation.tsx` belum terverifikasi di browser. Area terkait pada register tetap terbuka sampai alur end-to-end tersebut juga dibuktikan.

## Pencarian izin per akun — 25 Desember 2026, 21:47 WIB

Editor Hak Akses Modul Khusus Pengguna kini menyediakan pencarian modul, tab, tindakan, dan kelompok data. Hasil tindakan/field tetap menampilkan tab induknya untuk konteks; hasil pencarian tab ikut menampilkan fitur turunannya. Ringkasan izin tiap modul tetap memakai jumlah keseluruhan, bukan jumlah hasil filter. Tidak ada perubahan pada batas role atau izin server.

`npm run lint` dan `npm run test:rbac-permissions` lulus setelah perubahan. Tes RBAC mencakup nama izin lokal, hasil fitur, konteks tab induk, hasil kosong, dan pelestarian daftar saat pencarian kosong. Browser UAT dan simpan-baca override melalui database belum diuji pada batch ini; penerimaan RBAC lintas peran tetap terbuka.

## Pengulangan runner navigasi pada worktree aktif — 25 Desember 2026, 21:57 WIB

Saya mengulang `node scripts/test-hierarchical-navigation-browser.mjs` pada worktree aktif. Chrome keluar dengan kode `2147483651` sebelum fixture menghasilkan assertion. Vite kemudian membatalkan pemindaian dependensi saat runner menutup server; pesan itu akibat proses test/browser berhenti dan bukan hasil fixture. Ini mengonfirmasi bahwa hasil lulus yang tercatat di bagian sebelumnya bersifat historis dan belum dapat direproduksi pada host aktif sekarang. Register penerimaan telah diperbarui agar status browser navigasi tercatat belum terverifikasi pada worktree/host ini. Pemeriksaan `npm run test:ui-copy` tetap lulus sebagai bukti source, bukan bukti interaksi browser.

## Pengerasan audit unduh konseling dan validasi lokal — 25 Desember 2026, 22:08 WIB

Pengunduhan lampiran konseling tidak lagi memakai request ID yang dipilih klien. Server membuat UUID baru, sedangkan RPC database mengunci request ID dan memastikan retry yang sama cocok dengan tenant, kasus, aktor, jenis event, serta lampiran. Reuse ID untuk aktor/tindakan berbeda ditolak; pgTAP mencakup pembacaan audit, retry idempoten, dan benturan lintas aktor. Perubahan ini tidak diterapkan ke database cloud.

Pemeriksaan terbaru lulus: `npm run test:rbac-permissions`, `npm run lint`, `npm run test:private-api-schema`, `npm run test:migration-preflight`, `npm run test:api-route-auth-policy`, dan `npm run build`. Build mengeluarkan peringatan komentar anotasi Zod dan chunk PDF besar, tetapi selesai dengan exit code 0. pgTAP serta replay migrasi lampiran belum dijalankan pada database terisolasi, jadi gate konseling dan penerimaan V2 tetap terbuka.

## Percobaan browser fixture dari host — 26 Desember 2026, 05:01 WIB

Fixture laporan keuangan dicoba kembali di Edge headless dan Chrome desktop tanpa login atau data aplikasi. Edge keluar dengan exit code 0 sebelum menulis port DevTools. Vite lalu membatalkan dependency scan saat server ditutup; itu noise penutupan, bukan assertion fixture. Sebuah Chrome desktop dengan tab uji baru tidak dapat menjangkau server Vite pada loopback workspace (`ERR_CONNECTION_TIMED_OUT`), sehingga konektivitas loopback host dan workspace terpisah pada konfigurasi ini. Tab uji ditutup, server dihentikan, dan profil temporer lokal dibersihkan. Fixture laporan tetap belum terverifikasi pada browser; assertion source lokal dan hasil build tetap lulus.

## Regresi Accounting lokal pada worktree aktif — 26 Desember 2026, 05:05 WIB

Rangkaian `test:accounting-report-export`, `test:accounting-report-comparison`, `test:finance-unit-filter`, `test:finance-discount-report`, `test:accounting-accrual-plan`, `test:accounting-donation-plan`, `test:report-ui`, dan `test-accounting-report-refresh.ts` lulus. Hasil mencakup ekspor buku kerja, perbandingan periode, filter unit, diskon/beasiswa, rancangan akrual, rancangan jurnal donasi, presentasi laporan, dan aturan refresh. Ini bukti logika serta UI komponen sintetis; belum membuktikan posting jurnal lalu simpan-baca laporan pada Supabase atau cetak fisik. Fixture browser tetap belum dapat diverifikasi karena batas loopback host/workspace yang dijelaskan di atas.

## Regresi navigasi, desain kartu dan dokumen — 26 Desember 2026, 05:10 WIB

`npm run test:ui-copy`, `npm run test:printable-card-designs`, `npm run test:document-letter-template-fields`, dan `npm run test:document-list-filters` lulus. Pemeriksaan mencakup label/hierarki menu, kategori akses desain kartu, kolom templat surat, serta filter dan cursor daftar Dokumen Digital. Bukti ini tidak menggantikan verifikasi cetak fisik, simpan-baca dokumen pada layanan bersama, atau UAT pengguna.

## Uji dinamis ID audit unduh konseling — 26 Desember 2026

`npm run test:rbac-permissions` lulus setelah ditambah uji dinamis yang memanggil fungsi server `readSupabaseBoardingCounselingAttachment` dengan `fetch` Supabase tiruan. Dua percobaan terpisah menghasilkan UUID v4 audit yang berbeda; metadata respons sengaja dibuat tidak valid agar test berhenti sebelum permintaan Storage. `npm run lint` (`tsc --noEmit`) juga lulus. Ini membuktikan pembuatan ID server pada jalur fungsi secara lokal, bukan pembacaan lampiran nyata, penulisan audit database, pgTAP/replay, atau UAT. Tidak ada koneksi cloud atau perubahan data.

## Reproduksi kendala browser fixture pada host Windows — 26 Desember 2026

`node scripts/test-financial-report-freshness-browser.mjs` dicoba kembali memakai Chrome lokal. Chrome keluar sebelum membuat `DevToolsActivePort` dengan status Windows `4294930433`; stderr menyebut Crashpad gagal dimulai lalu proses menghentikan diri. Menambahkan `--disable-breakpad` tidak mengubah hasil, sehingga argumen tersebut tidak dipertahankan. Vite mengeluarkan error dependency-scan saat runner membersihkan server setelah Chrome berhenti; itu efek teardown, bukan assertion aplikasi. Fixture tetap belum berjalan dan tidak ada hasil browser yang dapat diklaim. Belum ada perubahan aplikasi atau database dari percobaan ini.

## Pemeriksaan Kitchen dan batas UAT VQE — 26 Desember 2026

`npx tsx scripts/test-kitchen-material-requirements.ts`, `node --check scripts/test-ga-kitchen-uat-http.mjs`, dan `git -c core.whitespace=cr-at-eol diff --check` lulus. Harness Kitchen HTTP kini menerima staging hanya bila `ERP4_ALLOW_STAGING_MUTATIONS=true`, lalu tetap memvalidasi project ref dan URL persis VQE. UAT staging mencapai pemeriksaan katalog lalu berhenti sebelum aksi inventaris karena tenant sintetis baru tidak memiliki `kitchen_inventory_category:BAHAN_PANGAN`; referensi umum `ga_inventory_category:ATK` dan `ga_inventory_unit:PCS` tersedia. Pembersihan test menangguhkan tenant dan akun sintetis. Rekonsiliasi ledger baca-saja di bawah mengidentifikasi migrasi kategori Kitchen yang belum diterapkan. Pemisahan stok Kitchen/Facilities pada jalur HTTP dan database belum terverifikasi; pgTAP/replay dan UAT tetap terbuka. PTSAS tidak disentuh.

Rekonsiliasi baca-saja ledger VQE dengan nama file pada checkout saat ini menemukan **283 migrasi diterapkan dan seluruhnya cocok persis**, tanpa versi terapan yang tidak memiliki file sumber. Repo memiliki 329 file, sehingga ada **46 migrasi lokal belum tercatat**, dari `20270731000000` sampai `20270913000000`. Dua migrasi yang relevan untuk seed/pemisahan Kitchen, `20270815000000_separate_kitchen_consumables` dan `20270817000000_kitchen_inventory_categories`, termasuk dalam antrean belum diterapkan. Temuan ledger cocok dengan hasil UAT seed kategori. Tidak ada migrasi yang diterapkan. Menguji kedua migrasi tetap memerlukan pemeriksaan urutan/replay 46 migrasi yang tertinggal secara terisolasi sebelum mengubah VQE.

Setelah rekonsiliasi, `npm run test:migration-preflight`, `npm run test:private-api-schema`, dan `node --check scripts/test-ga-kitchen-uat-http.mjs` lulus lagi. Preflight memeriksa lineage versi/nama dan SQL source lokal; ini tidak membandingkan DDL live VQE atau menjalankan 46 migrasi.

\n