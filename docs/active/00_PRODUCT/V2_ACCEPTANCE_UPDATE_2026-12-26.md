# Pembaruan bukti Goal V2 — 26 Desember 2026

## Validasi Accounting pada worktree aktif

Validasi dijalankan terhadap worktree `codex/v2-counseling-main-sync-20261224`, commit `f82f8e9`, dengan perubahan lokal yang belum di-commit. Hasil ini membuktikan source pada worktree tersebut, bukan head PR, deployment Hostinger, VQE, atau Production.

Perintah berikut berhasil:

- `npm run test:report-ui` — render dan perilaku laporan UI sintetis.
- `npm run test:accounting-report-export` — ekspor workbook Accounting sintetis.
- `npm run test:accounting-report-comparison` — pemeriksaan pembandingan laporan.
- `npm run test:accounting-accrual-plan` — perencanaan akrual berdasarkan tanggal dan aturan yang disetujui.
- `npx tsx scripts/test-accounting-report-refresh.ts` — kebijakan pembaruan, backoff, dan pemulihan laporan.
- `npm run test:ui-copy` — copy UI, hierarki sidebar, posisi Accounting/Finance/Kitchen/Fleet/Facilities, dan struktur bagian tagihan.
- `npm run test:rbac-permissions` — batas role dan izin tab, tindakan, serta kolom.
- `npm run test:printable-card-designs` — validasi desain kartu dan batas akses.
- `npm run test:api-route-auth-policy` — route privat, publik, dan deny-only cocok dengan allowlist autentikasi.
- `npm run test:migration-preflight` — lineage migrasi, parsing SQL, duplikasi/versi asing, TLS, dan pembatasan SQL baca-saja.
- `npm run lint` — pemeriksaan TypeScript.
- `npm run build` — build Vite dan bundle server.

Build selesai dengan peringatan Rollup tentang anotasi komentar dependency Zod dan peringatan chunk JavaScript lebih dari 500 kB. Peringatan tersebut tidak menggagalkan build, tetapi ukuran bundle tetap merupakan tindak lanjut optimasi.

Uji browser `node scripts/test-financial-report-freshness-browser.mjs` dicoba sebelum dan sesudah izin jaringan turn ini tersedia. Chrome tetap berhenti sebelum `DevToolsActivePort` muncul dengan kode `4294930433` dan pesan Crashpad; Edge berhenti dengan kode `0` sebelum membuka DevTools. Fixture tidak tercapai, sehingga tidak ada hasil assertion browser dari eksekusi ini. Vite juga melaporkan pemindaian dependency terhenti ketika runner menutup server setelah browser keluar. Server preview lokal sempat melaporkan siap pada `127.0.0.1:4179`, tetapi browser in-app tetap timeout. Uji tampilan pada browser tetap terbuka.

Catatan di atas telah diperbarui oleh pengulangan berikutnya pada worktree ini: runner berhasil melalui Microsoft Edge dan seluruh assertion fixture browser lulus. Rincian hasil terbaru dicatat pada bagian Accounting di bawah.

`npm run test:api:auth-tenant` tidak berjalan sampai skenario karena Supabase CLI tidak tersedia (`spawnSync supabase ENOENT`). Tes ini tidak mengubah database. RLS/policy dan simpan-baca pada runtime Supabase tetap perlu diuji dengan stack yang tersedia.

## Batas bukti dan dampak penerimaan

Tes di atas menambah bukti lokal untuk subset Accounting. Tes itu belum membuktikan alur posting jurnal sampai neraca, laporan laba-rugi dan arus kas pada dataset yang sama, pembalikan transaksi, simpan-baca melalui database terkini, hak akses/isolasi tenant ujung ke ujung, hasil cetak yang disetujui akuntan, atau penerapan migrasi pada lingkungan tujuan. Status penerimaan Accounting tetap terbuka.

Seluruh 29 area pada register masih memerlukan bukti penerimaan lembaga. Karena beberapa baris mencatat tes yang hanya meliputi sebagian skenario, jumlah area yang lulus penuh belum boleh disimpulkan dari jumlah tes yang tersedia. Perubahan ini hanya menjalankan tes lokal; tidak mengubah VQE atau Production.

## Pemeriksaan lanjutan dan metrik cakupan

- `npx tsx scripts/test-kitchen-material-requirements.ts` lulus pada worktree aktif. Ini hanya membuktikan kalkulasi sintetis; tidak membuktikan migrasi `20270815000000`/`20270817000000`, kategori, saldo atau mutasi inventaris pada database.
- Tes lokal murni berikut lulus dengan data sintetis atau `fetch` mock: `test-accounting-donation-plan.ts`, `test-fund-period-report.ts`, `test-accounting-donation-pages.ts`, `test-accounting-fixed-asset-pages.ts`, `test-payment-gateway.ts`, `test-communication-attachment.ts`, `test-communication-email.ts`, dan `test-library-assets.ts`. Tes ini memberi bukti parsial untuk ZISWAF, aset, integrasi pembayaran, Komunikasi dan Perpustakaan; tidak membuktikan UAT atau simpan-baca runtime.
- Pengulangan runner laporan berhenti sebelum fixture: Chrome headless keluar dengan kode `4294930433` dan pesan Crashpad. Flag `--disable-crashpad` tidak mengubah hasil dan tidak dipertahankan pada source.
- Vite melaporkan siap pada `127.0.0.1:4179` dari shell workspace. ChatGPT in-app browser dan Chrome desktop yang dibuka pada jendela uji masing-masing mengalami timeout ke alamat lokal. Jendela uji dan server sementara sudah ditutup; belum ada assertion visual browser.
- Tab Hostinger staging yang diperiksa menampilkan halaman publik dan tombol masuk, bukan dashboard Admin. Tidak ada login atau perubahan data, sehingga UAT modul tidak berjalan.
- Register kini memisahkan status pengembangan dari penerimaan lembaga. Snapshot berdasarkan catatan bukti yang tersedia: 29/29 area memiliki ringkasan bukti parsial, 0/29 memenuhi kriteria pengembangan penuh, dan 0/29 diterima lembaga. Cakupan area tidak boleh dilaporkan sebagai persentase selesai.

### Analitik dan AI

- `node scripts/test-dashboard-finance-trend.mjs` lulus. Bukti sintetis mencakup tren bulan yang sudah ditutup, pengurutan dan validasi periode/agregat, aktivitas keuangan kosong, perubahan antarbulan, proyeksi arus kas dengan validasi historis, bulan hilang/duplikat, batas waktu berdasarkan zona tenant, dan pemuatan chart secara lazy.
- Tes ini tidak mengakses database atau layanan AI. Sumber ringkasan, otorisasi dan isolasi tenant end-to-end, serta kualitas layanan AI pada runtime tetap perlu dibuktikan. Area 28 karena itu berstatus parsial, bukan lulus penuh.
- Snapshot setelah tes: 29/29 area memiliki ringkasan bukti parsial, 0/29 menunggu audit hasil terkini, 0/29 memenuhi gerbang pengembangan penuh, dan 0/29 diterima lembaga.

### LMS

- Workflow `.github/workflows/supabase-db-tests.yml` mengarahkan `scripts/test-lms-uat-http.mjs` ke Supabase lokal terisolasi (`ERP4_SUPABASE_TEST_TARGET=local`). Catatan CI yang dirangkum di register menyatakan rangkaian CI lulus.
- Runner mencakup katalog kursus/modul/materi/tugas, enrollment kelas, progres belajar, catatan, submit tugas, grading, replay idempoten, penolakan aksi lintas tenant, dan isolasi snapshot. Fixture dibersihkan dalam blok `finally`.
- Runner dapat menulis tenant sintetis, sehingga tidak dijalankan manual ke staging. Bukti CI terisolasi cukup untuk status parsial, tetapi bukan pengganti UAT runtime VQE atau penerimaan lembaga.

### Pemeriksaan CI PR #628 untuk area operasional

- Pemeriksaan PR #628 memberi head `ce1b308695df6aafed9dcd0ffa66cea73702f5d4`; job database, frontend/build, instalasi NPM, dan replay diagnostik selesai sukses. Job database mencatat sukses pada pusat dokumen/Storage privat, UAT UKS/Asrama, inventaris/Marketplace, pengadaan/penerimaan, serta pengujian database.
- Hash Git blob di HEAD aktif cocok dengan head CI untuk runner dan service Pengadaan, Marketplace, Kesehatan, Presensi/Asrama, LMS, serta service Dokumen Digital. Ini mengikat hasil CI yang spesifik ke source saat ini untuk cakupan tersebut.
- `scripts/test-document-center-http.mjs` pada HEAD aktif berbeda dari versi CI; runner tersebut belum dijalankan ulang. Service `src/server/supabaseDocuments.ts` tetap sama dengan head CI.
- Rincian cakupan dan batas tiap area sudah dicatat pada baris 9, 15, 19, 21, 24, dan 25 di register. Bukti CI lokal sintetis tidak membuktikan penerimaan lembaga, integrasi perangkat gate, retensi, atau perilaku runtime pada instalasi target.
- Snapshot: 29/29 area memiliki ringkasan bukti parsial, 0/29 menunggu audit hasil terkini, 0/29 memenuhi gerbang pengembangan penuh, dan 0/29 diterima lembaga.

### Helpdesk, audit dan kepatuhan

- CI PR #628 head `ce1b308695df6aafed9dcd0ffa66cea73702f5d4` menjalankan `npm run test:db` dengan hasil sukses. Blob tes `supabase/tests/communication_privacy_requests.test.sql`, migrasi `20270822000000_communication_privacy_requests.sql`, dan `src/server/communicationOps.ts` pada HEAD aktif cocok dengan head CI.
- PgTAP menguji RLS forced, larangan akses client langsung, role dan tenant, idempotensi, urutan status, serta audit satu event per transisi. Ini bukti untuk workflow permintaan hak data; bukan bukti alur tiket Helpdesk dari UI/API.
- Kode UI/service tiket tersedia dan memeriksa izin serta tenant, tetapi belum ada UAT ticket workflow terkini. Durasi retensi, penghapusan backup, dan jadwal review audit masih perlu keputusan lembaga. Area 29 berstatus parsial.

### Lampiran konseling

- `npm run test:counseling-attachment-crypto` lulus pada worktree aktif. Tes memakai kunci fixture khusus tanpa koneksi jaringan dan memeriksa validasi PDF, enkripsi/dekripsi autentik, ikatan tenant/kasus/tipe melalui AAD, penolakan ciphertext yang diubah, tidak tersimpannya plaintext, serta retry byte-identik untuk reservasi yang sama.
- `npm run lint` dan `npm run test:migration-preflight` lulus setelah tes ditambahkan. Hasil tersebut tidak menjalankan SQL terhadap Supabase atau membuktikan upload, Storage, audit, dan izin pada runtime.
- `npm run test:rbac-permissions` lulus untuk batas role dan izin tab/tindakan/kolom termasuk akses konseling; `npm run test:api-route-auth-policy` lulus untuk allowlist rute privat/publik/deny-only. Kedua tes bersifat lokal dan tidak menggantikan pemeriksaan role pada runtime VQE.
- `npm run test:ci-coverage` lulus dan memastikan seluruh 133 skrip test di `package.json`, termasuk tes crypto konseling ini, tercakup dalam workflow database CI. Job CI pada commit lokal ini belum dijalankan.
- Catatan pada bagian ini adalah snapshot sebelum pekerjaan privasi konseling lanjutan. Pembaruan yang lebih baru di bagian paling bawah mencatat persetujuan pra-sesi dan ringkasan Santri/Wali yang sekarang tersedia di source lokal. PgTAP/replay dan UAT tetap terbuka; flag tetap nonaktif, retensi dan pemulihan kunci belum selesai.

### Accounting — keluaran hanya dari pratinjau yang dapat diverifikasi

- Pratinjau dengan metadata kesiapan tidak valid kini menampilkan alasan dan menahan cetak, CSV, Excel, PDF, dan penyimpanan sampai laporan diperbarui. Guard menolak `unmapped` bertipe string dan baris yang bukan objek, termasuk pada snapshot arsip. Snapshot arsip yang valid tetap dapat dikeluarkan melalui jalur yang sudah ada.
- `npm run test:report-ui` dan `npm run lint` lulus setelah pemeriksaan struktur diperketat. Tes guard mencakup hasil normal, kosong tanpa jurnal, metadata tidak lengkap/bertipe salah, baris malformed, scope salah, data stale, refresh berjalan, serta arsip valid dan malformed. Render sintetis juga memastikan panel posisi keuangan, kinerja periode, arus kas per aktivitas, tren bulanan, tautan rincian, serta keadaan tanpa akun terpetakan tampil sesuai sumber. `npm run test:accounting-report-export` dan `npm run build` juga lulus pada pemeriksaan sebelumnya di worktree ini.
- `node scripts/test-financial-report-freshness-browser.mjs` lulus melalui Microsoft Edge pada worktree aktif. Fixture memeriksa refresh/backoff/pemulihan, perubahan scope yang beradu, pembaruan lintas tab, diagnosis pemetaan, arsip yang tidak ter-refresh dan tidak tertaut ke ledger terkini, pembandingan cetak, izin ekspor, serta prasyarat. Fixture memakai API mock dan ukuran viewport 1100 px serta 600 px; tes tidak membaca atau menulis database. Penyebab kegagalan assertion awal ada pada data fixture arsip yang tidak menyertakan `unmapped`, padahal snapshot tersimpan dari SQL memang menyimpan field tersebut. Perbaikan hanya menyelaraskan fixture dengan kontrak SQL; validasi produk tetap ketat.
- Enam tes Accounting lokal lulus pada worktree aktif: `test:report-ui`, `test:accounting-report-export`, `test:accounting-report-comparison`, `test:accounting-accrual-plan`, `test:supabase-finance-unit-scope`, dan `test:finance-unit-filter`. Tes tersebut memakai unit test/data sintetis dan tidak menggantikan siklus database lengkap. Supabase CLI dan Docker tidak tersedia di workspace, sehingga `supabase/tests/accounting_foundation.test.sql` tidak dijalankan ulang di database lokal pada pemeriksaan ini.
- Build mencatat peringatan chunk React PDF 1,458.97 kB dan beberapa chunk lebih dari 500 kB; optimasi ukuran bundle belum selesai. UAT browser, koneksi sumber ke jurnal, dan verifikasi pada lingkungan uji tetap terbuka.

### Rapor, surat, kartu — pengulangan validasi lokal

Pada 26 Desember 2026, pengulangan tes lokal sintetis berhasil:

- `npm run test:document-letter-template-fields` — pemetaan metadata surat ke kolom templat, kolom tidak dikenal, dan nilai kosong.
- `npm run test:printable-card-designs` — validasi desain kartu serta batas akses.
- `npm run test:api-route-auth-policy` — route kartu kini ikut dijaga oleh assertion khusus: semua baca/cetak mengautentikasi aktor dan jenis kartu; perubahan desain memerlukan izin kelola per modul; query/Storage mengikat tenant dan jenis kartu. Run lokal lulus dengan 392 route privat, 10 route publik, dan 3 route deny-only dalam allowlist.
- `npm run test:academic-portal` — pembatasan tenant, santri, cursor dan field respons portal akademik.
- `npm run test:report-ui` — rendering dan perilaku laporan UI termasuk guard kesiapan Accounting yang dicatat di atas.
- `npm run test:accounting-report-export` — struktur dan isi ekspor workbook Accounting sintetis.
- `$env:CHROME_BIN='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'; npm run test:report-download-browser` — assertion browser sintetis untuk pratinjau rapor/rekap, surat dan kop, visual Accounting, ekspor PDF/Excel, formulir simulasi pajak, serta unggah/versi/cetak ulang desain kartu custom dan kartu dompet. Seluruh assertion lulus melalui Edge; fixture API di-mock dan tidak menulis ke database. Profil browser uji di dalam `node_modules` dihapus setelah tes.

Tes tersebut tidak membuktikan penyimpanan templat surat pada database, persetujuan surat, penerbitan rapor ke akun Santri/Wali, akses desain kartu melalui Storage pada runtime, atau hasil cetak fisik. Pemeriksaan route kartu adalah guard source-level, bukan UAT route dengan sesi nyata. Area 8, 18 dan 20 tetap parsial; penerimaan lingkungan dan UAT tetap terbuka.

### Navigasi, Kitchen, dan akses — pengulangan tes lokal

- `npm run test:ui-copy` lulus untuk copy UI, hierarki modul, posisi menu dan pembaruan pilihan jabatan pegawai.
- `node scripts/test-hierarchical-navigation-browser.mjs` lulus melalui Edge pada viewport 1100 px dan 600 px. Fixture menguji navigasi kelompok/kategori, pencarian dengan keyboard, scroll tab yang meluap, dan layout kategori master data. Runner kini memakai DevTools dan mengunci dependency fixture secara eksplisit agar hasil tidak tertutup oleh scan Vite atau cleanup Edge.
- `npm run test:kitchen-material-requirements` lulus untuk kalkulasi kebutuhan bahan sintetis. Workflow Supabase database kini memanggil alias yang sama; `npm run test:ci-coverage` lulus dengan seluruh 134 skrip `test:*` terjadwal. Guard ini membuktikan penjadwalan, bukan eksekusi job remote. Tes Kitchen tidak membuktikan kategori dan saldo terpisah pada database VQE.
- `npm run test:rbac-permissions` lulus untuk batas role serta izin tab, tindakan dan field; `npm run test:api-route-auth-policy` lulus dengan 392 route privat, 10 route publik eksplisit, dan 3 route deny-only dalam allowlist.
- `node scripts/test-hierarchical-navigation-browser.mjs` lulus melalui Edge pada viewport 1100 px dan 600 px. Finance mobile kini dicocokkan dengan label aktual untuk Tagihan, Pembayaran, Pengeluaran, Buku & Rekonsiliasi, Laporan dan Pengaturan; tes memeriksa pilihan kategori untuk tagihan, laporan, dan pembayaran. `npm run test:ui-copy` mengikat label/layout pada source Finance, Accounting dan sidebar. Bukti ini mencakup navigasi, bukan proses pembayaran atau simpan-baca database.

Semuanya tes source lokal; tidak ada perubahan staging atau Production. UAT pengguna dan pemisahan stok Kitchen/Facilities pada runtime masih terbuka.

### Pengulangan Tahfidz dan desain kartu — worktree aktif

- `npm run test:tahfidz-leaderboard` lulus pada worktree `codex/v2-counseling-main-sync-20261224`, commit `f82f8e9`. Pemeriksaan source memastikan urutan utama memakai jumlah ayat hafalan unik, dengan setoran dan hari aktif sebagai pemecah seri, serta menjaga tenant, role, halaqah, dan scope UI. Runner juga memeriksa kesesuaian rencana 95 assertion pgTAP dan adanya skenario terkait; runner ini tidak menjalankan pgTAP terhadap database.
- `npm run test:printable-card-designs` lulus untuk validasi desain unggahan kartu dan batas akses. Ini tidak membuktikan penyimpanan atau pemuatan desain melalui Storage pada runtime.
- Kedua hasil adalah pemeriksaan lokal. Tidak ada database, Storage, staging, Production, atau data pengguna yang diubah. Penerapan migration leaderboard dan UAT hasil pada data lembaga tetap perlu dibuktikan terpisah.

### SDM — pilihan jabatan pada formulir pegawai

- `npm run test:hris-job-title-catalog` lulus pada worktree aktif dan merupakan alias resmi di `package.json` untuk `scripts/test-supabase-hris-job-title.ts`. Cakupan source/HTTP mock meliputi katalog jabatan ber-scope tenant, refresh saat formulir pegawai dibuka, penolakan respons lama, penyimpanan relasi jabatan pegawai, dan penolakan referensi dari tenant lain. `npm run test:ci-coverage` juga lulus: seluruh 134 skrip tes package tercakup pada workflow database Supabase.
- Perintah `npm run test:supabase-hris-job-title` memang tidak tersedia; gunakan alias resmi di atas. Tes tidak menulis ke database. Simpan-baca dan UAT HRIS pada staging tetap terbuka.

### Kitchen — pemeriksaan HTTP staging VQE

- `scripts/test-ga-kitchen-uat-http.mjs` mencapai pemeriksaan katalog di staging VQE, lalu berhenti sebelum penulisan inventaris karena referensi tenant `kitchen_inventory_category:BAHAN_PANGAN` tidak tersedia.
- Pemeriksaan ledger baca-saja menunjukkan migrasi `20270815000000_separate_kitchen_consumables.sql` dan `20270817000000_kitchen_inventory_categories.sql` belum tercatat di VQE. Temuan ini konsisten dengan prasyarat kategori yang hilang; ini belum membuktikan migrasi sumber bebas konflik atau aman diterapkan.
- Runner menjalankan isolasi fixture: tenant dan profil sintetis ditangguhkan, serta akun Auth sintetis diblokir. Pemeriksaan baca-saja mengonfirmasi dua tenant Kitchen yang baru dibuat berstatus `suspended`. Ini bukan hard-delete; catatan audit/fixture dapat tetap ada. Tidak ada transaksi inventaris yang sempat dijalankan dan Production tidak disentuh.
- Kitchen staging tetap berstatus parsial. Penerapan/reparasi migrasi staging memerlukan peninjauan eksplisit berikutnya; setelah itu perlu mengulang UAT pemisahan kategori, saldo dan mutasi Kitchen dibanding Facilities.

### Konfirmasi ledger VQE — 26 Desember 2026

Pembacaan ulang `list_migrations` melalui MCP pada 01:56 UTC menghasilkan 283 migrasi, dengan versi terbaru `20270730000000`. Pencocokan terhadap 329 file migrasi lokal menemukan 283 pasangan versi/nama yang sama, tanpa versi remote ekstra atau perbedaan nama, dan 46 migrasi lokal berurutan yang belum tercatat (`20270731000000` sampai `20270913000000`). Antrean ini mencakup dokumen/kartu, Accounting, Academic, Kitchen, armada, komunikasi, serta konseling. Ini hanya bukti ledger; tidak membuktikan DDL aktual, kesiapan replay, atau keamanan menerapkan batch. Tidak ada perubahan database atau Production.

`npm run test:migration-preflight` lulus pada worktree aktif untuk pemeriksaan sumber/urutan versi dan nama, parsing SQL aman, duplikasi versi, aturan TLS, dan SQL baca-saja. Tes ini bersifat statis; 46 migrasi belum direplay pada database terisolasi dan belum diterapkan ke VQE.

`npm run build` lulus pada worktree aktif: 3.709 modul browser dan server `dist/server.cjs` berhasil dibangun. Rollup mengeluarkan peringatan komentar anotasi Zod dan chunk React PDF sebesar 1,46 MB (di atas ambang 500 kB). Pemeriksaan hasil build menemukan chunk itu hanya direferensikan oleh `CandidatePDFDownload`/`CandidatePDFCard`; form pendaftaran memuat downloader secara lazy dan renderer diimpor saat pengguna meminta PDF, sehingga bukan bagian dari jalur awal yang wajib dimuat. Payload dan waktu unduh pada Hostinger tetap perlu diukur. Hasil build tidak membuktikan UAT Hostinger maupun kesiapan server terhadap 46 migrasi yang belum diterapkan.

Pengulangan `npm run test:report-download-browser` pada 02:06 UTC lulus melalui Edge setelah akses loopback lokal diizinkan. Tes menghasilkan dan memvalidasi PDF/Excel sintetis untuk laporan/rapor, tetapi tidak memeriksa simpan-baca database atau akses role pada runtime. Windows tidak mengizinkan penghapusan profil browser sementara; profil tertinggal di direktori `node_modules` yang diabaikan Git. Upaya Chrome biasa dan Edge di sandbox default gagal sebelum assertion karena pembatasan browser/loopback.

### Penguatan bukti pemisahan inventaris Kitchen — 26 Desember 2026, 02:21 UTC

- Migrasi transfer Facilities→Kitchen kini menyimpan nama, ID, dan domain kategori di kedua sisi `before_data`/`after_data`. Tanpa domain, ID kategori tenant tidak cukup menjelaskan katalog asal setelah klasifikasi berubah.
- `supabase/tests/ga_kitchen_planning.test.sql` kini menambah skenario untuk seed kategori aktif, writer Kitchen dan Facilities dengan scope/domain berbeda, penolakan writer silang, transfer eksplisit yang mempertahankan saldo, jejak kategori lama/baru, replay idempoten, serta penolakan penyesuaian saldo melalui writer Facilities setelah transfer.
- `npm run test:migration-preflight`, `npm run test:kitchen-material-requirements`, dan `npm run test:ci-coverage` lulus setelah perubahan. Workflow Supabase menjalankan `npm run test:db`, yang mencakup pgTAP. Namun pgTAP belum dijalankan di mesin ini karena PostgreSQL, Supabase CLI, dan Docker tidak tersedia; assertion SQL baru masih menunggu eksekusi database lokal terisolasi/CI.
- Tidak ada migrasi yang diterapkan ke VQE maupun Production. Ledger VQE masih belum mencatat kedua migrasi pemisahan Kitchen; UAT staging pemisahan stok dan saldo tetap terbuka.

### Konseling — pengulangan pemeriksaan privasi lokal

- `npm run test:counseling-attachment-crypto` lulus untuk validasi file, enkripsi terautentikasi, pengikatan tenant/kasus, deteksi manipulasi, dan retry idempoten.
- `npm run test:rbac-permissions` dan `npm run test:api-route-auth-policy` lulus; cakupan yang dilaporkan masing-masing meliputi batas role/tab/tindakan/field serta 392 route privat, 10 route publik eksplisit, dan 3 route deny-only.
- Ini tes lokal/source, bukan UAT sesi Admin/Konselor dan bukan eksekusi pgTAP. Pada snapshot ini, migrasi lampiran, pemulihan kunci, serta alur persetujuan dan ringkasan Santri/Wali belum terbukti. Lihat pembaruan konseling terbaru di bagian bawah untuk implementasi yang ditambahkan sesudah snapshot ini. Runtime konseling tetap nonaktif dan Production tidak disentuh.

### Navigasi responsif — pengulangan browser lokal, 02:28 UTC

`node scripts/test-hierarchical-navigation-browser.mjs` lulus melalui Edge/Chrome setelah proses browser dan loopback DevTools diizinkan. Fixture memvalidasi navigasi desktop dan 600 px: kategori/hirarki, pencarian keyboard, tab meluap yang dapat digulir, dan layout Data Induk. Percobaan awal di sandbox gagal sebelum membuat endpoint DevTools; percobaan dengan akses lokal yang diizinkan selesai exit 0. Ini menguji fixture UI lokal, bukan sesi atau data runtime VQE/Production.

### Impor, ekspor, dan kartu — pengulangan tes sintetis lokal

- `npm run test:master-data-transfer-csv` lulus untuk round-trip, pengamanan formula, header/shape, kutip rusak, serta batas ukuran/baris.
- `npm run test:master-data-student-import-plan` lulus untuk referensi tenant, kapasitas kamar, alias status Indonesia, dan pemetaan status kanonis.
- `npm run test:ppdb-csv-import` serta `npm run test:ppdb-csv-export` lulus untuk parsing, input yang menjaga privasi, dan keluaran CSV.
- `npm run test:printable-card-designs` lulus untuk validasi desain kartu dan batas akses.
- Tes ini memakai data sintetis/logika lokal; belum membuktikan simpan-baca database, penggunaan Storage, hasil cetak fisik, atau akses Santri/Wali di Hostinger.

### VQE — pembacaan ledger penuh terbaru, 02:28 UTC

`list_migrations` read-only melalui Supabase MCP dibandingkan ulang terhadap berkas migrasi checkout aktif: VQE tetap 283 baris sampai `20270730000000`; source memiliki 329 file; 283 pasangan versi/nama cocok; 46 migrasi lokal berikutnya belum tercatat sampai `20270913000000`; tidak ada migrasi remote-only atau nama berbeda. Ini mengonfirmasi migration gap yang menghalangi UAT Kitchen, konseling, dan bagian laporan/cetakan pada VQE. Ledger bukan bukti DDL aktual atau kesiapan replay. Tidak ada SQL mutasi, aktivasi flag, atau perubahan Production.

### Triage statis atas 46 migrasi tertunda, 02:36 UTC

Classifier statement SQL lokal menemukan 206 statement akses/privilege, 105 definisi fungsi, 35 perubahan skema yang perlu review, 14 perubahan skema lain, 7 statement tulis data, 6 blok dinamis, serta 5 unique index dan 20 index biasa. Tidak terdeteksi `DROP TABLE`, `TRUNCATE`, atau `DELETE FROM` pada statement top-level; ada satu `DROP FUNCTION` dalam migrasi kategori Kitchen. Hasil tidak menganalisis isi fungsi/trigger atau dynamic SQL dan bukan bukti keamanan replay. Migrasi Kitchen awal memiliki prasyarat: barang bahan yang masih tertaut ke purchase request aktif akan membuat migrasi berhenti. Pemanggil aplikasi dan test kini cocok dengan signature transfer kategori lima argumen; SQL belum dieksekusi. `npm run test:migration-preflight` lulus setelah triage, namun tidak menjalankan pgTAP atau replay.

Satu file migrasi berubah setelah fingerprint manifest ledger pada 02:28 UTC: `20270817000000_kitchen_inventory_categories.sql`. Hash worktree dan detail risiko dicatat di [rekonsiliasi VQE](../06_DATABASE/VQE_STAGING_RECONCILIATION_2026-12-26.md). Ledger snapshot tetap mencatat observasi MCP; manifest rekonsiliasi lokal diperbarui terpisah dengan fingerprint source terkini. Tidak ada area yang berubah dari parsial menjadi lulus penuh; 29/29 area tetap memiliki bukti parsial dan 0/29 lulus pengembangan penuh.

### Build produksi lokal, 02:43 UTC

`npm run build` selesai dengan exit code 0 pada worktree aktif: Vite mentransformasi 3.709 modul, membuat `dist` dan membundel `dist/server.cjs`. Build mengeluarkan peringatan anotasi komentar Zod dan chunk React PDF sebesar 1,46 MB yang melampaui ambang 500 kB. Bukti sebelumnya menunjukkan React PDF dimuat melalui jalur cetak/PDF sesuai permintaan; hasil build tidak mengukur unduhan di Hostinger, interaksi runtime, atau kompatibilitas migrasi VQE.

### Dashboard bawaan saat migrasi preferensi belum tersedia — 03:11 UTC

- Endpoint preferensi widget kini mengenali hanya error kolom `42703` atau `PGRST204` sebagai migrasi opsional yang belum tersedia. Responsnya memakai layout bawaan dan menandai `customizable: false`; kegagalan izin, profil, jaringan, dan error lain tetap menjadi error.
- UI tetap merender ringkasan bawaan, memberi tahu pengguna bahwa pengaturan pribadi belum tersedia, dan menyembunyikan kontrol edit sampai kolom database tersedia. Ini menjaga dashboard tetap dapat dibuka di staging tanpa menyamarkan migration gap.
- Skenario browser sintetis memeriksa fallback, kontrol edit disembunyikan, ringkasan bawaan terlihat, dan kontrol kembali tersedia ketika preferensi tersedia. `npm run test:report-download-browser` lulus melalui Edge. Pemeriksaan tambahan dengan fetch tiruan membuktikan error `42703`/`PGRST204` memakai fallback, sementara `42501` tetap ditolak.
- `npm run lint` dan `npm run build` lulus. Build tetap memberi peringatan chunk React PDF 1,46 MB dan anotasi komentar Zod.
- UAT navigasi VQE belum dijalankan ulang dengan perubahan ini. Kolom `profiles.dashboard_layout` masih tidak ada dan 46 migrasi source tetap tertunda. Tidak ada perubahan VQE, Production, migrasi, atau data pengguna.
- Windows sandbox menahan penghapusan profil Edge sementara di `node_modules`; profil itu bukan source terkelola dan tidak masuk Git.

### UAT sidebar aktual dengan VQE — 02:52 UTC

`npm run test:ui-copy` lulus; source check memastikan Finance/Accounting, Kitchen/Fleet, dan Facilities berada pada grup sidebar yang ditetapkan. Runner `test-module-navigation-browser-uat.mjs` kemudian dijalankan pada aplikasi lokal dengan VQE staging. Runner berhenti pada Dashboard saat `GET /api/dashboard/layout` mengembalikan 503, sebelum tab/menu lain diperiksa. Query metadata baca-saja melalui Supabase MCP memastikan kolom `public.profiles.dashboard_layout` belum ada; migrasi `20270821000000_dashboard_widget_preferences` masih termasuk 46 migrasi source yang tertunda. Ini membuktikan prasyarat schema untuk UAT tersebut belum tersedia, bukan kelulusan navigasi end-to-end. Runner keluar lewat `finally` tanpa error cleanup; helper-nya menangguhkan tenant/profil sintetis dan memblokir akun Auth. Tidak ada migrasi diterapkan atau data Production disentuh.

### UAT modul dan cross-check katalog VQE — 26 Desember 2026, 03:31 UTC

- Pengulangan navigasi lintas modul dengan VQE mencapai halaman modul, tetapi mencatat kegagalan pada rapor Akademik, pengingat Finance, permintaan hak data, Kitchen, Fleet, Facilities, dan template surat. Build/lint lokal tidak menggantikan UAT runtime.
- Query katalog PostgreSQL baca-saja mengonfirmasi dependensi yang hilang: RPC paging rapor, fungsi riwayat email, tabel/fungsi pengingat portal, template surat, tabel permintaan privasi, tabel/fungsi Kitchen dan Fleet, serta kolom scope inventaris. Ledger VQE tidak mencatat migrasi terkait (termasuk `20270814000000`, `20270828000000`, `20270904000000`, `20270905000000`, dan keluarga migrasi Kitchen). Rincian objek dan pemetaan route ada di [rekonsiliasi VQE](../06_DATABASE/VQE_STAGING_RECONCILIATION_2026-12-26.md).
- Temuan ini menunjukkan schema VQE tertinggal dari kontrak source untuk jalur tersebut. Ini belum membuktikan bahwa migrasi aman dijalankan; tidak ada migrasi yang diterapkan. Production tetap tidak disentuh.
- Logger UAT lokal diperbaiki untuk mencatat metode HTTP dan path ketika request API gagal. Percobaan awal berhenti sebelum membuat fixture karena konfigurasi VQE tidak tersedia di worktree; setelah harness diarahkan ke berkas `.env` VQE yang sudah diberikan pengguna tanpa mencetak nilainya, runner berhasil menjalankan pass diagnostik yang dicatat di bawah.
- Pemeriksaan resmi tetap **0/29 area lulus penuh**. Semua area punya bukti parsial, tetapi simpan-baca, akses negatif, regresi dan/atau penerimaan lingkungan masih belum lengkap.

### Pengulangan UAT dan verifikasi isolasi fixture — 26 Desember 2026, 03:43 UTC

- Dashboard berhasil dibuka dengan fallback layout bawaan. Runner melanjutkan navigasi dan gagal pada 8 modul: Asrama `404 GET /api/boarding/visits`; Akademik `404 GET /api/academic/report-cards`; Finance `404 GET /api/finance/bill-email` serta `/api/finance/bill-portal`; Komunikasi `503 GET /api/communication/privacy-requests`; Kitchen `400 GET` dan `404 GET /api/ga/kitchen`; Fleet `404 GET /api/ga/fleet/trips`; Facilities `400 GET /api/ga/assets-snapshot`; Dokumen Digital `503 GET /api/document-letter-templates`. Runner sengaja keluar dengan kode 1 setelah menyelesaikan pass diagnostik.
- Pemeriksaan katalog baca-saja cocok dengan dependency source: VQE belum memiliki RPC `boarding_visit_snapshot_with_spaces`, `get_academic_report_workspace_page`, `finance_bill_email_history`, `finance_bill_portal_list`, `list_tenant_letter_templates`, `record_communication_privacy_request`, `ga_kitchen_mutate`, dan `record_ga_fleet_trip`; sejumlah tabel Kitchen, Fleet, dokumen dan privasi serta kolom `ga_inventory_items.inventory_scope` juga belum tersedia. Rincian objek dan pemetaan route ada di rekonsiliasi VQE.
- Query setelah runner keluar menemukan tenant fixture terbaru berstatus `suspended`, 8/8 profil `suspended`, 0 profil aktif, dan 8/8 akun Auth terblokir. Akun, tenant, dan catatan audit sintetis tidak di-hard-delete. Tidak ada migrasi diterapkan atau Production disentuh.
- `node --check scripts/test-module-navigation-browser-uat.mjs`, `npm run lint`, `npm run test:migration-preflight`, dan `npm run test:ci-coverage` lulus. `git -c core.whitespace=cr-at-eol diff --check` serta pemeriksaan whitespace dua catatan baru juga lulus; mode default menganggap carriage-return pada berkas CRLF yang sudah ada sebagai trailing whitespace.
- Hasil ini menguatkan bahwa migration gap VQE adalah prasyarat utama UAT untuk endpoint tersebut, tetapi tidak meluluskan modulnya dan tidak memberi izin untuk menjalankan migrasi. Snapshot penerimaan tetap **0/29 area lulus penuh**.

### Regresi lokal Accounting dan modul terkait — 26 Desember 2026, 03:49 UTC

Tes sintetis lokal berikut lulus pada worktree aktif: `test:dashboard-cashflow`, `test:dashboard-finance-trend`, `test:dashboard-data-quality`, `test:supabase-finance-unit-scope`, `test:finance-unit-filter`, `test:finance-discount-report`, `test:accounting-report-comparison`, `test:accounting-accrual-plan`, `test:accounting-donation-plan`, `test:fund-period-report`, `test:payroll-annual-report`, `test:pph21-monthly`, `test:pph23`, `test:pph-final-rent`, dan `test:ppn`. Pemeriksaan terkait yang juga diulang lulus: hierarki UI, RBAC, laporan UI/ekspor, desain kartu, kebutuhan bahan Kitchen, kriptografi lampiran konseling, kebijakan autentikasi API, migration preflight, serta guard 134 skrip tes CI.

Hasil ini mencakup kalkulasi, aturan scope dan presentasi sintetis. Ia tidak membuktikan posting jurnal/transaksi nyata, simpan-baca Supabase, pgTAP, laporan dari ledger staging, atau UAT akuntan. Tidak ada perubahan database dan status 29 area tetap parsial.

### Navigasi hirarki desktop dan mobile — 26 Desember 2026, 03:52 UTC

`node scripts/test-hierarchical-navigation-browser.mjs` lulus melalui Chrome/Edge. Fixture menguji navigasi kelompok dan kategori, pencarian keyboard, tab yang meluap dan dapat digulir, serta layout Data Induk pada desktop dan viewport 600 px. Pemeriksaan ini menguji UI lokal, bukan data/runtime VQE. Gerbang lintas area tetap parsial sampai UAT role dan simpan-baca staging yang valid.

`npm run test:report-download-browser` juga lulus melalui Edge: formulir simulasi pajak dan unduhan PDF/Excel sintetis berhasil. Hasil browser ini tidak membuktikan posting jurnal, data live, templat lembaga, atau cetak fisik.

`node scripts/test-card-print-sheet-browser.mjs` lulus pada Chrome/Edge untuk lembar kartu sintetis sembilan kartu, ukuran A4 dan Letter, serta ukuran elemen. Pemeriksaan tidak menguji unggah/pemuatan artwork Storage VQE atau hasil printer lembaga.

### Navigasi, templat surat, dan transfer data — regresi terbaru

`npm run test:ui-copy`, `npm run test:printable-card-designs`, `npm run test:document-letter-template-fields`, `npm run test:master-data-transfer-csv`, dan `npm run test:master-data-student-import-plan` lulus pada worktree aktif. Cakupan meliputi label/hirarki UI, rasio dan akses desain kartu, field templat surat, keamanan CSV, referensi tenant, kapasitas kamar, serta pemetaan status. Ini pemeriksaan source/logika lokal; belum membuktikan cetak fisik, unggah desain ke Storage, atau simpan-baca database.

### Konseling — ringkasan terpilih dan keputusan lembaga

Keputusan lembaga kini tercatat pada [gerbang privasi konseling](../06_DATABASE/BOARDING_COUNSELING_PRIVACY_GATE.md): Santri dan Wali yang dipilih eksplisit harus menyetujui sebelum sesi; konselor memilih apakah akan menerbitkan ringkasan Santri dan/atau Wali, dengan teks terpisah dan tanpa membuka catatan mentah; Admin/SuperAdmin meninjau audit setiap bulan; koreksi ditambahkan tanpa menimpa catatan lama; dan tidak ada penghapusan otomatis sampai retensi ditetapkan.

Migrasi `20270914000000` kini menyimpan waktu mulai terjadwal sebagai `TIMESTAMPTZ`. UI menginterpretasikan pilihan waktu dengan zona waktu tenant, dan database mensyaratkan keputusan aktif Santri serta Wali terpilih tercatat sebelum waktu tersebut. Semua keputusan baru ditolak setelah waktu mulai, jadwal tidak dapat diubah lewat hak pembaruan service, dan retry persetujuan tetap idempoten. Aturan operasionalnya: pertemuan tidak boleh dimulai sebelum jadwal yang disetujui; sistem tidak mengamati waktu pertemuan fisik. Jika jadwal berubah, buat permintaan baru dan minta persetujuan ulang.

Tes source menambahkan konversi UTC↔tenant untuk `Asia/Jakarta`, penolakan waktu lokal DST yang tidak tersedia, batas keputusan setelah jadwal, serta penghapusan tanggal tindak lanjut yang menjadi lebih awal saat tanggal sesi digeser. PgTAP dan replay source terbaru belum dijalankan; dukungan CLI Supabase, psql, dan Docker belum tersedia. Status tersebut tetap parsial dan runtime tidak aktif.

Implementasi lokal memakai migrasi `20270916000000`, endpoint dan izin terpisah, ciphertext ringkasan yang terpisah dari catatan, pemeriksaan relasi wali aktif serta pilihan Wali pada persetujuan kasus yang telah dikonsumsi, event audit tanpa konten, pencabutan append-only, dan batas ukuran ringkasan. Lint, build, RBAC, autentikasi route, migration preflight, crypto, serta pemeriksaan cakupan 134 skrip CI lulus pada worktree ini.

PgTAP diperluas untuk akses dua audiens, Wali yang tidak dipilih, konselor tanpa penugasan, idempotensi, append-only, dan pencabutan, tetapi belum dijalankan. Replay source terkini kemudian berhasil menerapkan seluruh 332 migrasi pada PGlite terisolasi dan menghitung 301 tabel publik dengan RLS serta FORCE RLS aktif, 6 policy, 615 fungsi, dan 7 bucket simulasi. Hasil PGlite bukan pengganti PostgreSQL Supabase atau pgTAP. Tidak ada perubahan ke Supabase, flag tetap nonaktif, dan UAT tetap terbuka.

### Accounting — regresi laporan lokal terbaru

`npm run test:report-ui`, `npm run test:accounting-report-export`, `npm run test:accounting-report-comparison`, `npm run test:accounting-accrual-plan`, `npm run test:accounting-donation-plan`, `npm run test:dashboard-cashflow`, dan `npm run test:dashboard-finance-trend` lulus pada worktree aktif. Semua memakai UI/aturan/angka sintetis lokal; ini tidak membuktikan transaksi double-entry tersimpan, laporan tercermin dari ledger Supabase terkini, akses lintas role/tenant end-to-end, atau UAT akuntan. Tidak ada database yang diubah.

### Build dan kontrak deployment lokal — 26 Desember 2026, 03:56 UTC

- `npm run build` lulus: Vite memproses 3.709 modul, menghasilkan asset frontend serta `dist/server.cjs`. Build memberi peringatan chunk React PDF sekitar 1,46 MB dan dua anotasi Zod yang dihapus Rollup; keduanya bukan error build.
- `test:deployment-target`, `test:build-source-fingerprint`, `test:customer-compose-env`, `test:customer-deployment-flags`, `test:supabase-runtime-no-firebase`, `test:private-api-schema`, `test:supabase-test-environment`, dan `test:trusted-proxy-hops` lulus. Environment example mendokumentasikan 82 variabel Compose; pengujian konfigurasi menemukan 23 nilai publik allowlisted dan 44 gate server fail-closed. Cakupan ini memeriksa kontrak source/config, bukan status Hostinger deployment.
- Uji proxy pertama gagal karena sandbox menolak loopback (`EACCES`); ulangan lokal dengan akses loopback yang diizinkan lulus. Tidak ada Supabase target yang disentuh oleh test suite lokal ini.
- Build dan guard konfigurasi tidak menggantikan migrasi/pgTAP, UAT data VQE, verifikasi Hostinger, maupun penerimaan lembaga. Seluruh area tetap berstatus parsial sampai gerbang tersebut terbukti.

### Regresi lokal CBT — 26 Desember 2026, 11:09 WIB

Enam belas suite logika lokal lulus: kalender, dashboard, paket, monitor, perubahan pengaturan, pagination dan teks soal, pemuatan soal awal, pagination roster/assignment/ujian, pratinjau peserta, kartu peserta, sinkronisasi jawaban, batas waktu request, serta impor pengaturan. `test:cbt-cards-browser` juga lulus melalui Microsoft Edge untuk pilihan peserta, cetak, media print, dan pembersihan tampilan setelah cetak. Lint TypeScript lulus setelah penguatan cleanup proses browser.

Uji browser pertama gagal karena sandbox menolak koneksi loopback; setelah akses loopback lokal diberikan untuk sesi ini, pengujian melalui Edge lulus. Hasil ini memvalidasi helper/UI sintetis, bukan penyimpanan jawaban terhadap database VQE, timer aktual pada sesi peserta, penolakan RBAC di server, atau restore attempt. Area CBT pada register tetap parsial.

### Regresi lokal PPDB — 26 Desember 2026, 11:11 WIB

Enam suite logika lokal lulus: impor CSV, ekspor CSV, perubahan tahap massal, kelayakan kamar saat onboarding, validasi PPDB publik, dan impor legacy. Setelah harness berhenti menganggap exit code 0 dari launcher Edge sebagai kegagalan startup dan menutup browser melalui CDP, tes papan browser juga lulus dengan kandidat sintetis. Chrome sendiri masih gagal pada host ini karena Crashpad tidak dapat dimulai. UAT database, dokumen privat, simpan-baca dan cetak tetap terbuka.

### Regresi lokal Data Induk, Akademik dan Tahfidz — 26 Desember 2026, 11:14 WIB

Dua puluh satu suite sintetis lokal lulus. Data Induk mencakup pagination, naming series, validasi impor CSV, rencana impor santri dan pencegahan draft browser. Akademik mencakup portal, pagination record/roster/kelas dan benturan jadwal. Tahfidz mencakup cohort, tanggal membership, pagination setoran/sesi, pencapaian, leaderboard, target massal, presisi target, katalog Quran, pemilihan Surah/ayat dan cetak target.

Hasil ini memvalidasi fungsi, validasi data dan aturan scope yang diuji dengan fixture. Ia tidak membuktikan alur simpan-baca aktual, identitas/tenant pada database bersama, cetak fisik, atau UAT pengguna. Area terkait pada register tetap parsial.

### Regresi lokal Perpustakaan, Alumni, Komunikasi, Koperasi dan portal — 26 Desember 2026, 11:16 WIB

Dua puluh suite logika lokal lulus untuk impor lama dan sirkulasi Perpustakaan, aset perpustakaan, workflow Alumni, impor Koperasi, lampiran dan email Komunikasi, pemilihan Santri Wali, verifikasi undangan, callback pendaftaran StrictMode, audiens CRM, pengingat tagihan, alur gateway sintetis, batas offline, idempotensi mutasi, tanggal operasional, notifikasi header serta pesan/diagnostik pengguna.

Rangkaian ini menggunakan fixture lokal dan mock provider. Ia tidak membuktikan integrasi provider nyata, Storage/DB VQE, simpan-baca transaksi, penyampaian email aktual, atau penerimaan organisasi. Area terkait pada register tetap parsial.

### Regresi lokal HRIS dan hak akses — 26 Desember 2026, 11:18 WIB

Lima suite lokal lulus: katalog jabatan HRIS, cakupan akun pegawai, penjadwalan shift, impor legacy, dan salinan/hirarki UI. Tes jabatan memeriksa bahwa referensi aktif yang baru disimpan muncul pada snapshot formulir pegawai, field menyimpan ID referensi alih-alih free text, pembukaan form menunggu refresh katalog, serta referensi dari tenant lain ditolak. Tes ini menjawab regresi yang pernah dilaporkan pada tombol Tambah Jabatan dan pilihan jabatan Pegawai melalui fixture/mock; simpan-baca database staging masih perlu UAT.

### Replay seluruh source migration secara terisolasi — 26 Desember 2026

Seluruh 329 file `supabase/migrations` pada worktree aktif berhasil diterapkan berurutan di PGlite 0.5.11 yang berjalan hanya di memori. Hasil katalog setelah replay: 296 tabel publik; seluruhnya mengaktifkan **dan memaksa RLS**; 6 policy publik; 600 fungsi publik; dan 7 bucket simulasi. Rehearsal dijalankan dari helper sementara di luar repository dengan role serta stub minimum untuk `auth.users`, `auth.uid()` dan `storage.buckets`; tidak memakai URL, key, password, atau koneksi Supabase. Command yang digunakan:

```powershell
node C:\Users\VICTUS\Documents\Codex\2026-10-18\sa\_tmp_migration_test\replay-active-worktree.mjs C:\Users\VICTUS\Documents\Codex\2026-10-18\sa\erp4-v2-counseling-20261224\supabase\migrations
```

Ini membuktikan bahwa rangkaian source dapat dieksekusi berurutan oleh emulator PostgreSQL tersebut, bukan bahwa replay ekuivalen dengan Supabase PostgreSQL, extension/trigger/Storage sebenarnya, data VQE yang ada, atau Production. Replay ini tidak menjalankan pgTAP dan tidak memverifikasi keadaan data sebelum migrasi. Karena 46 migrasi masih belum tercatat pada ledger VQE, hasil PGlite tidak mengizinkan `db push` atau menggantikan rehearsal dan persetujuan migrasi staging. Tidak ada database remote yang dihubungi atau diubah. Seluruh 29 area tetap parsial dan penerimaan lembaga tetap terbuka.

### Verifikasi browser UI modernisasi — 26 Desember 2026

`npm run test:ui-modernization-browser` lulus melalui Microsoft Edge pada fixture lokal sintetis. Pemeriksaan mencakup navigasi sidebar desktop/mobile dan Escape, status koneksi luring/tersambung, menu akun, cetak daftar, pemilih jenis impor, landing page, banner gambar, perpaduan navbar/banner tanpa gap, navbar sticky saat scroll, tiga mockup layar tajam yang bertumpuk perspektif, serta CTA dengan elevasi visual. `node --check scripts/test-ui-modernization-browser.mjs` juga lulus. Harness diperbaiki agar menunggu DevTools hingga siap meski launcher browser Windows keluar normal lebih dahulu, dan menutup proses/profile sementara dengan aman.

Tes tersebut membuktikan fixture dan CSS lokal pada ukuran viewport yang disimulasikan; bukan screenshot staging, aksesibilitas penuh, pengukuran kontras seluruh state, atau penerimaan desain oleh pengguna. Tidak ada aplikasi yang dipublikasikan dan tidak ada layanan Supabase yang dihubungi.

### Simulasi gateway pembayaran lokal — 26 Desember 2026

`npm run test:payment-gateway-browser` lulus melalui Edge dengan respons API sepenuhnya sintetis: ringkasan tagihan, pembuatan Virtual Account sandbox, dan pemeriksaan status sampai lunas. Runner mencatat dua mutasi simulasi yang diharapkan. Proses browser dan profil temporer terverifikasi selesai dibersihkan. Hasil ini tidak menghubungi provider, menyimpan pembayaran ke database, membuat kuitansi resmi, atau membuktikan posting ke `finance_ledger`; webhook dan pencocokan transaksi tetap perlu bukti terpisah.

### Regresi katalog produk, salinan UI, dan RBAC — 26 Desember 2026

Pengulangan lokal lulus untuk `npm run test:competitor-capabilities` (Diniyah, rekap kehadiran staf, dan penilaian Tahfidz), `npm run test:ui-copy` (salinan pelanggan, hirarki modul, refresh jabatan HRIS, dan konfirmasi penugasan unit), serta `npm run test:rbac-permissions` (batas role dan izin tab/tindakan/kolom, pembatasan pemberian modul, dan aturan akses konseling). Tes ini memvalidasi fungsi/kontrak source dengan fixture; tidak membuktikan penyimpanan database, konfigurasi Hostinger, atau UAT pengguna. Register tetap 0/29 area lulus penuh.

`npm run lint` dan `npm run build` juga lulus ulang pada worktree aktif. Build mentransformasi 3.710 modul serta membundel `dist/server.cjs`; peringatan chunk React PDF sekitar 1,46 MB dan anotasi Zod tetap ada. Hasil build tidak membuktikan preview Hostinger, UAT Supabase, atau kesiapan merge.

### Verifikasi tambahan lokal — 26 Desember 2026, 05:15 UTC

Pengulangan `npm run test:counseling-attachment-crypto`, `npm run test:rbac-permissions`, `npm run test:api-route-auth-policy`, `npm run test:report-ui`, `npm run test:accounting-report-export`, `npm run test:printable-card-designs`, `npm run test:ui-copy`, `npm run test:migration-preflight`, `npm run test:ci-coverage`, `npm run lint`, dan `npm run build` semuanya lulus. Pemeriksaan mencakup enkripsi lampiran konseling dan ikatan kasus/tenant, batas role dan izin, 392 route API privat, keadaan laporan, ekspor workbook, ukuran desain kartu, hierarki UI, serta preflight source migrasi. Tes yang berjalan memakai fixture lokal; tidak membaca atau mengubah Supabase.

Build tetap memberi peringatan chunk React PDF sekitar 1,46 MB dan anotasi komentar Zod. Hasil lokal ini tidak menutup gerbang pgTAP/replay untuk migrasi konseling, UAT penyimpanan dan akses pada VQE, persetujuan Santri/Wali, retensi/penghapusan, atau penerimaan lembaga. Register tetap 0/29 area lulus penuh.

### Tinjauan jalur chunk React PDF — 26 Desember 2026

Inspeksi import graph hasil build menunjukkan chunk `react-pdf.browser` hanya direferensikan oleh `CandidatePDFCard`/`CandidatePDFDownload`. `PublicRegistrationForm` sendiri dimuat malas dari landing page dan komponen unduh PDF baru dirender setelah pendaftaran berhasil (`submittedCandidate`). Jadi chunk 1,46 MB tidak masuk ke shell utama yang dimuat saat aplikasi dibuka. Peringatan tetap relevan untuk pengguna yang mengunduh dokumen PPDB pertama kali; pemecahan tambahan tidak dilakukan karena belum ada bukti bahwa itu mengurangi waktu muat awal dan berisiko mengubah hasil PDF.

`npm run test:runtime-config-http` lulus terhadap server hasil build lokal. Endpoint mengembalikan JSON tanpa cache berisi nilai browser yang diizinkan dan tidak mengekspos secret server sintetis. Pengujian memakai nilai dummy serta loopback; bukan verifikasi environment Hostinger.

### Assertion tombol pendaftaran landing page — 26 Desember 2026

Pemeriksaan browser lokal diperketat untuk tombol **Daftar Sekarang**. Assertion kini memverifikasi gradient tombol, highlight gradient pada pseudo-element, bayangan inset dan bibir bawah 3D, text-shadow, serta transisi elevasi. `node --check scripts/test-ui-modernization-browser.mjs` dan `npm run test:ui-modernization-browser` lulus melalui Microsoft Edge. Percobaan awal melalui Chrome gagal saat Crashpad Windows memulai; Edge dapat menjalankan suite setelah izin loopback lokal diberikan.

Hasil ini mengonfirmasi styling pada fixture browser lokal, bukan seluruh kontras/aksesibilitas atau penerimaan visual di perangkat lembaga. Tidak ada CSS produk, environment, database, deployment, atau Production yang diubah.

### Isi ekspor CSV laporan keuangan — 26 Desember 2026

Ekspor CSV laporan sekarang memakai tabel publikasi laporan yang sama dengan PDF/Excel. File memuat kop teks, entitas/periode/unit/dana/status, ringkasan angka, catatan, tabel utama, bagian laporan, arus kas, dan data seri grafik jika tersedia. Nilai teks yang dapat ditafsirkan spreadsheet sebagai formula diberi penanda aman; angka dengan lebih dari 15 digit signifikan dipertahankan sebagai teks agar spreadsheet tidak membulatkan saldo besar.

`npm run test:accounting-report-export`, `npm run test:report-ui`, dan `scripts/test-financial-report-freshness-browser.mjs` lulus lokal. Pengujian browser menggunakan Edge pada fixture sintetis desktop/mobile. Perubahan ini tidak membuktikan data jurnal real atau angka produksi karena tidak membaca database remote; rekonsiliasi sumber, persetujuan templat, izin pengguna, dan penerimaan laporan pada environment tujuan tetap perlu diuji di sana. Tidak ada database atau deployment yang diubah.

### Navigasi Accounting 26 bagian pada desktop dan mobile — 26 Desember 2026

Aturan kelompok Accounting dipisah menjadi helper bersama yang dipakai komponen nyata dan fixture browser. Fixture memuat seluruh 26 bagian yang tersedia pada `AccountingWorkspace`, termasuk lima kelompok **Pengaturan**, **Buku & Rekonsiliasi**, **Laporan**, **Pengelolaan**, dan **Jurnal Lintas Modul**. Pemeriksaan Edge lulus untuk daftar kategori desktop, pilihan grup/kategori mobile, serta 26 bagian dan urutan report yang benar. `npm run test:ui-copy` dan `npm run lint` juga lulus.

Ini memverifikasi hirarki dan jangkauan navigasi pada fixture lokal, bukan akses ke laporan/angka, izin runtime, data jurnal, atau simpan-baca database. Skenario penerimaan Accounting tetap parsial dan VQE tetap tidak dimigrasikan.

### Validasi rasio desain kartu unggahan — 26 Desember 2026

Alur unggah desain kartu mensyaratkan rasio lanskap sesuai kartu 85,6 × 54 mm. Pemeriksaan sebelumnya pada server hanya membatasi tipe, ukuran berkas, dan dimensi maksimum, sehingga gambar persegi bisa lolos walau akan letterbox pada pratinjau. Validasi rasio dengan toleransi 3% kini berjalan di formulir unggah dan lagi pada server sebelum penyimpanan. Pemrosesan desain tersimpan/arsip tetap memakai jalur kompatibilitas tanpa syarat rasio agar cetak ulang lama tidak rusak.

`npm run test:printable-card-designs`, `scripts/test-card-print-sheet-browser.mjs` melalui Edge, dan `npm run lint` lulus. Browser menggunakan canvas PNG sintetis untuk memverifikasi gambar persegi ditolak dengan pesan yang jelas, gambar lanskap 1600 × 1000 diterima, dan file persegi lama masih dapat diproses pada jalur tanpa validasi upload. `npm run build` lulus setelah perubahan validasi. Tes browser mencatat Windows menahan penghapusan profil Edge sementara (`EPERM`); pemeriksaan berikutnya tidak menemukan folder profil `erp-card-print-*` yang tertinggal di direktori temp.

Tes ini membuktikan validasi format dan alur pratinjau lokal, bukan unggah Storage tenant, simpan-baca desain, akses pengguna lain, cetak fisik, atau penerimaan lembaga. Area Alumni/Kartu tetap parsial.

### Alur katalog jabatan HRIS — 26 Desember 2026

`npm run test:hris-job-title-catalog` lulus pada worktree aktif. Fixture menelusuri penambahan jabatan tenant, pemuatan ulang katalog ke formulir pegawai baru, pengiriman ID relasi jabatan alih-alih free text, penjagaan request lama, dan penolakan lintas tenant. Ini menjawab regresi source yang pernah dilaporkan pada tombol tambah dan pilihan jabatan. Tes memakai mock API; penyimpanan database dan UAT Hostinger belum dibuktikan.

### Integritas build dan deployment target — pemeriksaan terbaru

`npm run test:deployment-target`, `npm run test:build-source-fingerprint`, dan `npm run test:customer-compose-env` lulus. Keluaran membuktikan validasi target/kerahasiaan konfigurasi, fingerprint source build tanpa jaringan, dan 82 variabel contoh Compose dengan placeholder secret kosong; tidak membuka `.env` atau menguji environment Hostinger.

Pemeriksaan `check:deployed-assets` memerlukan URL. Upaya membaca graph dari preview build lokal `http://127.0.0.1:4173/` gagal karena koneksi loopback mendapat `EACCES` di sandbox dan `ETIMEDOUT` setelah escalation. Preview dihentikan. Jadi graph aset melalui HTTP belum terbukti pada pemeriksaan ini; build Vite/esbuild tetap lulus.

### Regresi akhir worktree — laporan, Kitchen, akses, dan build

Pada pengulangan terbaru, `test:report-ui`, `test:accounting-report-export`, `test:accounting-report-comparison`, `test:accounting-accrual-plan`, `test:accounting-donation-plan`, `test:dashboard-cashflow`, `test:dashboard-finance-trend`, `test:ui-copy`, `test:printable-card-designs`, `test:document-letter-template-fields`, `test:master-data-transfer-csv`, `test:master-data-student-import-plan`, `test:migration-preflight`, `test:kitchen-material-requirements`, `test:rbac-permissions`, `test:api-route-auth-policy`, dan `test:counseling-attachment-crypto` lulus. Pemeriksaan route terkini mencakup 403 route privat, 10 publik eksplisit, dan 3 deny-only. `test:ci-coverage` juga lulus untuk 134 skrip yang dijadwalkan; ini hanya pemeriksaan penjadwalan.

`npm run lint` dan `npm run build` lulus setelah perubahan terakhir pada inbox dan notifikasi konseling. Hasil tetap lokal/sintetis: tidak membuktikan pgTAP, replay migrasi `20270916000000`, simpan-baca DB, Hostinger, atau UAT. Tidak ada Supabase yang diubah.

### Browser laporan dan cetakan — pengulangan terbaru

`npm run test:report-download-browser` lulus melalui Microsoft Edge dengan fixture sintetis. Assertion memeriksa cetak/PDF/XLSX dashboard, rapor portal wali, laporan Accounting, laporan tagihan, presensi, peringkat Tahfidz, cetakan kelas, dan kartu termasuk desain unggah/cetak ulang; fixture tidak memanggil database. Cleanup server lokal kini memiliki batas waktu agar penutupan koneksi DevTools tidak menggantung. Windows mempertahankan profil sementara di direktori `node_modules` yang diabaikan Git; hasil assertions tetap lulus. Ini tidak membuktikan kualitas cetak fisik, kebenaran angka dari ledger runtime, atau penerimaan akuntan.

Fixture yang sama kini membuktikan ikon notifikasi memuat pemberitahuan konseling yang perlu ditanggapi bagi Santri/Wali berizin, tidak menampilkan identitas, topik atau tanggal kasus, dan tombol membuka bagian Persetujuan Konseling. `npm run test:header-notifications` serta suite browser Edge lulus. Source masih memerlukan tinjauan teks persetujuan lembaga dan UAT akun Santri/Wali; email/push tidak dikonfigurasi.

Setelah perbaikan cleanup, notifikasi konseling dan empty-state, `npm run lint`, `npm run build`, dan `git -c core.whitespace=cr-at-eol diff --check` lulus kembali. Build masih melaporkan anotasi komentar dependency Zod dan chunk React PDF sekitar 1,46 MB. Status penerimaan tetap 0/29 sampai skenario lintas alur dan UAT terkait selesai.

### Pengulangan tes Kitchen dan hierarki — 26 Desember 2026, 09:00 UTC

`npm run test:ui-copy`, `npm run test:kitchen-material-requirements`, dan `npm run test:migration-preflight` lulus pada worktree aktif. Pemeriksaan salinan/hierarki mencakup posisi modul, kalkulasi kebutuhan bahan memakai fixture sintetis, dan aturan pembacaan serta urutan migrasi. Source migration `20270817000000_kitchen_inventory_categories.sql` memisahkan domain kategori Kitchen dari Facilities; tes pgTAP terkait mencakup kategori salah, writer silang, transfer eksplisit, saldo yang dipertahankan, jejak audit untuk nama/domain/ID kategori sebelum dan sesudah transfer, serta retry idempoten.

Daftar stok pada tab **Stok Bahan** sekarang menampilkan kategori, ambang minimum, dan status “Habis”, “Menipis”, atau “Cukup” dengan label aksesibel. `test:ui-copy` mengunci keterlihatan kategori dan batas minimum. `npm run lint` dan `npm run build` lulus setelah perubahan; build tetap memberi peringatan anotasi dependency Zod dan chunk React PDF sekitar 1,46 MB.

Pengulangan ini tidak menjalankan pgTAP, migrasi terhadap PostgreSQL, atau UAT HTTP Kitchen. Supabase CLI, PostgreSQL dan Docker tidak tersedia pada lingkungan lokal ini; ledger VQE masih menunjukkan migrasi pemisahan Kitchen belum tercatat. Tidak ada koneksi atau perubahan pada Supabase remote. Kitchen tetap parsial sampai simpan-baca dan isolasi stok kategori terbukti pada lingkungan uji.

### Navigasi responsif dan cleanup browser — 26 Desember 2026, 09:15 UTC

`node scripts/test-hierarchical-navigation-browser.mjs` lulus di Edge headless pada viewport 1100 dan 600 px. Fixture menguji hirarki kategori/submodul, pencarian keyboard, tab panjang yang dapat digulir, serta tata letak Data Induk. Percobaan awal dengan pemilihan Chrome default berhenti sebelum DevTools siap; pengulangan eksplisit Edge lulus. Runner sekarang meminta `Browser.close` dan menunggu proses launcher keluar. Pengulangan terakhir menghapus profil sementara dari `node_modules`; tidak ada fixture tertinggal.

Hasil ini membuktikan navigasi fixture lokal dengan data sintetis. Hasil tidak membuktikan preview Hostinger, hak role aktual, isolasi tenant end-to-end atau UAT lembaga. Tidak ada database remote yang dibaca atau diubah.

### Panduan prasyarat Accounting dan tinjauan double-entry — 26 Desember 2026, 10:38 UTC

- Tinjauan source mengonfirmasi fondasi jurnal double-entry sudah membatasi setiap baris agar hanya memiliki debit atau kredit bernilai positif, menolak jurnal yang tidak seimbang atau kurang dari dua baris, meminta pemeriksa yang berbeda sebelum posting, mengunci jurnal terposting, dan membuat pembalikan sebagai jurnal baru. Bukti source: `supabase/migrations/20270417000000_accounting_foundation.sql`; skenario seimbang/tidak seimbang, pemisahan pembuat-pemeriksa, imutabilitas dan pembalikan ada di `supabase/tests/accounting_foundation.test.sql`.
- `finance_ledger` operasional dipertahankan. Sumber tersebut terus dipakai dashboard dan Finance; lapisan Accounting menautkan penerimaan/pengeluaran ke jurnal melalui aturan yang disetujui. SPP settlement memiliki antrean otomatis yang hanya aktif setelah konfigurasi opt-in dan menghasilkan rancangan jurnal untuk pemeriksaan, bukan posting otomatis. Bukti: `20261117000000_finance_runtime.sql`, `20270418000000_accounting_spp_posting_rules.sql`, `20270428000000_accounting_expense_posting.sql`, `20270726000000_accounting_spp_settlement_automation.sql`, dan tes integrasi di `supabase/tests/accounting_foundation.test.sql`.
- UI Accounting sekarang menampilkan langkah persiapan berdasarkan snapshot yang berhasil dimuat: badan hukum, COA, akun posting, periode fiskal dan jurnal terposting. Tombol navigasi hanya tampil untuk izin yang sesuai. Laporan tetap mengarahkan pengguna ke bagian pemetaan/templat; hasil kosong tidak diubah menjadi data contoh.
- `npm run test:report-ui`, `npm run lint`, dan `npm run build` lulus pada worktree ini. Build menghasilkan 3.714 modul dan `dist/server.cjs`; peringatan anotasi komentar Zod dan chunk React PDF sekitar 1,46 MB tetap muncul. SQL/pgTAP belum dijalankan pada PostgreSQL di sesi ini. Karena itu bukti ini adalah tinjauan source dan tes frontend lokal, bukan bukti eksekusi database, data jurnal runtime, atau UAT akuntan.
- Tidak ada migrasi baru, database remote, feature flag, deployment, commit, atau push yang diubah. Gerbang Accounting dan keseluruhan V2 masih parsial; pengembangan tidak dinyatakan selesai.

### Kontrak payload laporan Accounting — 26 Desember 2026

`accountingReportReadiness` kini memvalidasi kontrak respons preview `accounting_report_preview` sebelum hasil dipakai untuk cetak, ekspor, atau simpan: profil laporan yang dikenal, identitas templat/periode dan tanggal yang valid, dimensi, nilai ringkasan integer, status keseimbangan/arus kas, bentuk baris akun menurut profil, arus kas bertipe, dan rincian bulanan bila respons menyediakannya. Validasi integer besar turut mencocokkan opening + movement = closing per baris, ringkasan aset/liabilitas/neto/penghasilan/beban dengan rincian, serta arus kas bertanda dan status keseimbangannya. Respons lama yang sah tanpa `monthlyActivity` tetap kompatibel. Payload objek yang kehilangan saldo/kode/label atau memiliki tanggal, kategori, angka, atau total yang tidak konsisten kini menjadi `unknown` dan output tetap nonaktif sampai refresh berhasil.

`npm run test:report-ui` menguji ketidaksesuaian total, baris, dan arus kas selain payload parsial, termasuk nilai `9007199254740993` tanpa pembulatan; fixture mencakup profil Pesantren dan SAK Entitas Privat. `npm run test:accounting-report-export` lulus. `scripts/test-financial-report-freshness-browser.mjs` lulus di Edge headless pada viewport desktop dan mobile. Uji browser memasukkan baris akun rusak lalu memastikan pemberitahuan tampil, tabel/grafik/output berisiko tidak dirender, dan tampilan pulih setelah refresh dengan payload valid. Percobaan pertama mengungkap render dapat gagal sebelum tombol output dinonaktifkan; `FinancialReports` kini menahan semua konsumen payload sampai kontrak valid. `npm run lint` dan `npm run build` lulus; build memberi peringatan anotasi Zod yang sudah ada dan chunk React PDF sekitar 1,46 MB. Windows masih mengunci cache profil browser sintetis di `node_modules/erp-report-freshness-*`; profil berada di direktori yang diabaikan Git dan tidak berisi data pengguna aplikasi. Pemeriksaan ini hanya membuktikan kontrak source dan fixture lokal; angka dari ledger, snapshot tersimpan pada PostgreSQL, cakupan tenant, dan penerimaan akuntan di lingkungan tujuan tetap terbuka.

### Informasi persetujuan konseling — 26 Desember 2026

Teks persetujuan kini versi `v2`. Inbox menampilkan pencatat sesi, konselor tambahan yang dipilih, dan akses Admin/SuperAdmin tenant yang memiliki izin. Jika nama penerima tidak dapat diverifikasi atau permintaan masih memakai versi sebelumnya, tombol keputusan tidak ditampilkan. Fungsi database menolak permintaan baru versi lama, dan trigger menolak pencatatan sesi dari versi lama. Ini membuat persetujuan Santri dan Wali yang dipilih lebih terinformasi serta menjaga keputusan dapat ditelusuri ke versi teks.

`npm run test:header-notifications`, `npm run test:migration-preflight`, `npm run lint`, dan `npm run build` lulus lokal setelah perubahan. Build tetap menampilkan peringatan anotasi Zod yang sudah ada dan chunk React PDF sekitar 1,46 MB. Tes pgTAP terhadap PostgreSQL dan UAT Santri/Wali belum dijalankan; migrasi baru tetap local-source only, runtime konseling nonaktif, dan tidak ada perubahan Supabase staging/Production.

### Guard kompatibilitas jurnal pada pemisahan Kitchen/Facilities — tinjauan source

Tinjauan jalur Kitchen menemukan bahwa klasifikasi awal `ga_inventory_items` menjadi scope Kitchen didasarkan pada pemakaian item di resep; Accounting kemudian membatasi daftar sumber persediaan ke scope Facilities (`general`) pada migrasi `20270908000000_accounting_facilities_inventory_scope.sql`. Transfer manual memang sudah menolak item dengan mutasi tertaut ke jurnal, tetapi klasifikasi otomatis pada migrasi `20270815000000_separate_kitchen_consumables.sql` sebelumnya hanya menolak relasi pengadaan aktif. Itu meninggalkan jalur yang dapat mengubah visibilitas sumber jurnal historis.

Migrasi `20270815000000` kini melakukan preflight atas `ga_kitchen_ingredients` → `ga_inventory_movements` → `accounting_inventory_links` sebelum mengubah scope. Bila ada jurnal tertaut, seluruh migrasi berhenti dan transaksi DDL/data dalam file digulung balik; relasi itu harus direkonsiliasi sebelum pemisahan. Endpoint transfer UI juga telah dicocokkan dengan permission Kitchen serta Facilities di `server.ts`, sedangkan fungsi DB memeriksa tenant/admin dan izin `ga`.

Perubahan ini hanya pada source dan dokumentasi. Saya belum menjalankan migrasi atau pgTAP di PostgreSQL/Supabase; replay PGlite yang pernah lulus dilakukan sebelum guard ini ditambahkan dan tidak membuktikan guard baru. Snapshot baca-saja VQE tanggal 26 Desember menunjukkan migrasi `20270815000000` dan `20270817000000` belum tercatat pada saat observasi. Tidak ada data remote, feature flag, Production, commit, push, atau deployment yang diubah.

### Estimasi sisa Goal V2

Estimasi kerja awal untuk menutup semua area V2 adalah **120–224 jam fokus (15–28 hari kerja pada 8 jam/hari)**. Cakupan estimasi: penyelesaian gap source, validasi lokal, rehearsal migrasi, regresi lintas modul, dan UAT staging. Estimasi tidak memasukkan waktu tunggu akses, persetujuan lembaga, hosting, atau perubahan scope. Ini bukan jadwal pasti: register masih mencatat 29 area parsial dan 0/29 area lulus penuh; estimasi perlu diperbarui setelah gerbang per area dan kebutuhan uji operasional ditutup. Tidak ada persentase gabungan yang dihitung dari bukti parsial karena register belum menetapkan bobot area.

### Copy laporan dan navigasi Finance seluler — pemeriksaan terbaru

`npm run test:ui-copy` awalnya menemukan istilah teknis `snapshot` pada pesan untuk riwayat laporan Accounting yang disimpan. Copy diganti menjadi “Riwayat laporan tersimpan ini tidak lengkap atau belum dapat diperiksa”, dengan instruksi memilih laporan lain. Setelah itu `npm run test:ui-copy` lulus, termasuk pemeriksaan susunan Finance → Accounting, posisi Kitchen/Fleet/Facilities, kategori pembayaran/penagihan, dan istilah produk.

`node scripts/test-hierarchical-navigation-browser.mjs` lulus di Edge headless dengan izin loopback lokal pada viewport desktop/mobile. Fixture memeriksa pemilih kategori Finance seluler, pencarian keyboard, posisi tab, pemulihan fokus, dan overflow. Percobaan pada sandbox default gagal karena koneksi DevTools `127.0.0.1` ditolak; pengulangan setelah akses loopback untuk tes lokal diizinkan lulus. Tes memakai data sintetis tanpa koneksi Supabase. Perubahan UI/copy ini tidak mengubah data, flag runtime, Production, commit, push atau deployment.

### Pengungkapan batas waktu persetujuan konseling — pemeriksaan terbaru

Pengulangan `test:rbac-permissions` menemukan tes UI mengharapkan batas waktu persetujuan yang sebelumnya tidak ada pada disclosure Santri/Wali. Teks persetujuan kini menyatakan bahwa persetujuan harus diberikan sebelum waktu mulai terjadwal. Tes RBAC memeriksa hasil helper disclosure yang dipakai inbox, sedangkan UI tetap menampilkan waktu dalam zona tenant. `npm run test:rbac-permissions`, `npm run test:header-notifications`, dan `npm run lint` lulus setelah perbaikan. Ini memperjelas perilaku yang juga diwajibkan backend; belum membuktikan replay PostgreSQL/pgTAP atau UAT browser, dan runtime konseling tetap nonaktif.

### Cetak kartu pada browser — pengulangan terbaru

`npm run test:printable-card-designs` dan `npm run test:rbac-permissions` lulus. Browser suite `scripts/test-card-print-sheet-browser.mjs` juga lulus di Chrome headless: sembilan kartu sintetis, ukuran kartu, jumlah halaman A4/Letter, dan output PDF sesuai assertion. Percobaan sebelumnya dengan Edge keluar sebelum DevTools siap; itu tidak mencapai fixture cetak. Bukti ini memvalidasi alur render/cetak sintetis, bukan hasil printer fisik, penyimpanan desain Storage, atau UAT lembaga.

`npm run build` lulus sesudah perubahan disclosure konseling dan tesnya. Build menghasilkan 3.714 modul serta `dist/server.cjs`; peringatan komentar anotasi paket Zod dan ukuran chunk `react-pdf` sekitar 1,46 MB tetap ada. Pemeriksaan asset aktual menunjukkan `CandidatePDFDownload` diunduh secara dinamis setelah formulir pendaftaran berhasil, lalu renderer dan `CandidatePDFCard` dimuat melalui `import()` saat tombol unduh ditekan. Jadi chunk besar itu tidak menjadi dependency statis entry aplikasi; build tetap memberi peringatan berdasarkan ukuran absolut chunk. Tidak ada deploy atau perubahan lingkungan.

### Navigasi Finance desktop dan mobile — pemeriksaan terbaru

Pengelompokan Finance sekarang dibangun oleh `src/lib/financeNavigation.ts` dan dipakai oleh `src/pages/SupabaseFinanceManager.tsx` serta fixture browser hierarki. Bagian yang dihasilkan adalah Tagihan, Pembayaran, Pengeluaran, Buku & Rekonsiliasi, Laporan, dan Pengaturan. Visibilitas laporan penerimaan dan pengaturan tetap mengikuti gate koleksi/admin yang sudah ada. Ini memindahkan susunan yang sebelumnya tersebar menjadi satu sumber UI tanpa mengubah API atau skema.

`npm run test:rbac-permissions`, `npm run test:ui-copy`, `npm run lint`, `node scripts/test-hierarchical-navigation-browser.mjs`, dan `npm run build` lulus; build menghasilkan 3.715 modul dan `dist/server.cjs`. Peringatan anotasi dependency Zod dan chunk React PDF sekitar 1,46 MB tetap muncul. Uji browser dijalankan di Edge pada layout desktop/mobile dan sekarang menggunakan helper Finance produksi yang sama. Bukti browser memakai data sintetis; belum memvalidasi policy/izin tenant melalui Supabase, isi laporan, transaksi, atau UAT pengguna. Tidak ada database, flag runtime, Production, commit, push, atau deployment yang diubah.

### Validitas tampilan Pusat Analitik — pemeriksaan terbaru

Audit `src/pages/IntelligenceManager.tsx` menemukan angka pendapatan, risiko santri, persentase model, kapasitas data, klaim sinkronisasi, dokumen acuan, serta hasil pencarian yang sebelumnya dibuat statis dan tidak membaca data pesantren. Seluruh tampilan simulasi tersebut diganti dengan status kemampuan yang jelas. Ringkasan, analitik Tahfidz dan laporan lintas modul kini membedakan bagian yang tersedia dari gap yang belum dibangun; navigasinya memakai kelompok responsif. Laporan sumber tetap dirujuk ke modul terkait, tanpa menambah API atau data baru.

`npm run test:ui-copy` sekarang memastikan angka contoh dan jawaban pencarian simulasi tidak kembali. Pemeriksaan sesudahnya menemukan browser fixture saat itu masih merender komponen `IntelligenceManager` lama, bukan jalur aktif `SupabaseDashboardOverview`; hasil navigasi lama hanya berlaku pada fixture tersebut. Pemetaan fixture terhadap konfigurasi tab aktif diperbaiki dan diuji ulang pada bagian “Fixture navigasi Pusat Analitik ditautkan ke konfigurasi aktif” di bawah. `npm run lint` dan `npm run build` sebelumnya lulus sesudah penghapusan angka statis, build menghasilkan 3.715 modul serta `dist/server.cjs`. Bukti lokal tidak menyatakan bahwa layanan prediktif, analitik lintas modul, atau layanan AI sudah tersedia. Area Analitik dan AI tetap parsial.

### Regresi lokal ulang pada worktree aktif — 26 Desember 2026, 11:57 UTC

Pada keadaan worktree aktif, `npm run test:kitchen-material-requirements`, `npm run test:printable-card-designs`, `npm run test:accounting-report-export`, `npm run test:ui-copy`, dan `npm run lint` lulus. Uji browser `scripts/test-hierarchical-navigation-browser.mjs` dan `scripts/test-card-print-sheet-browser.mjs` juga lulus setelah dijalankan satu per satu dengan akses browser loopback untuk proses tes lokal. Menjalankan keduanya bersamaan menyebabkan kontensi port Vite/DevTools; pengulangan serial menyelesaikan kontensi itu. Cakupannya mencakup bahan resep Kitchen sintetis, validasi desain unggahan dan rasio kartu, ekspor laporan, navigasi Finance/Accounting serta layout desktop/mobile, dan lembar cetak sintetis A4/Letter.

Pengulangan ini tidak menjalankan pgTAP PostgreSQL, tidak membaca/menulis Supabase, dan tidak membuktikan cetak fisik, UAT peran aktual, posting jurnal nyata, atau deployment. Status penerimaan lembaga dan lingkungan tujuan tetap terbuka.

### Fixture navigasi Pusat Analitik ditautkan ke konfigurasi aktif — 26 Desember 2026, 12:13 UTC

Audit menemukan fixture sebelumnya merender `src/pages/IntelligenceManager.tsx`, sementara `src/App.tsx` membuka `SupabaseDashboardOverview` untuk modul analitik. Tab dan kelompok sekarang didefinisikan satu kali di `src/lib/intelligenceNavigation.ts`, lalu dipakai halaman aktif dan fixture browser. Pemeriksaan `scripts/test-ui-copy.mjs` juga diarahkan ke halaman aktif dan memeriksa pemuatan `/api/dashboard/snapshot` serta kelompok navigasi.

Lulus: `npm run test:ui-copy` dan `npm run lint`. Browser fixture Edge lulus pada viewport 1100 dan 600 px setelah label aksesibilitas assertion diselaraskan dengan label aktif. Fixture menguji pilihan kelompok dan tab yang menggunakan konfigurasi bersama. Percobaan pertama tanpa izin loopback gagal sebelum halaman dimuat karena sandbox menolak koneksi DevTools lokal; pengulangan dengan izin untuk tes lokal lulus. Tidak ada Supabase, database, flag runtime, Production, commit, push atau deployment yang diubah. UAT tenant dan analitik runtime end-to-end tetap terbuka.

### Regresi laporan dan navigasi analitik — 26 Desember 2026, 12:16 UTC

Setelah penyelarasan fixture, `npm run test:ui-copy`, `npm run lint`, dan `node scripts/test-hierarchical-navigation-browser.mjs` lulus; browser memakai Edge dan hanya memanggil Vite/DevTools localhost. Uji Accounting lokal juga lulus: `npm run test:accounting-report-comparison`, `npm run test:accounting-accrual-plan`, `npm run test:accounting-report-export`, dan `npm run test:report-ui`. Cakupan tambahan Finance/ZISWAF: `npm run test:finance-discount-report` dan `npm run test:fund-period-report` lulus dengan aturan/record sintetis.

Suite ini membuktikan perbandingan laporan, validasi usulan akrual dan aturan yang disetujui, ekspor/validasi pratinjau, laporan potongan, serta pencocokan dana per periode pada source lokal. Tidak membuktikan posting jurnal PostgreSQL hingga laporan, pembayaran provider, penerimaan akuntan, atau isolasi tenant runtime end-to-end. Tidak ada koneksi atau perubahan Supabase.

### Build production lokal dan pengaman target UAT — 26 Desember 2026, 12:20 UTC

`npm run build` lulus: 3.716 modul client dipaketkan dan `dist/server.cjs` dihasilkan. Build masih mencatat warning ukuran chunk `react-pdf` sekitar 1,46 MB dan anotasi komentar paket Zod; build tidak gagal. `npm run test:migration-preflight`, `npm run test:api-route-auth-policy`, dan `npm run test:rbac-permissions` juga lulus terhadap source lokal, termasuk pemeriksaan lineage/duplikasi migrasi, daftar route privat/publik, dan batas role/tab/tindakan/field.

Suite `scripts/test-intelligence-rbac-uat-http.mjs` dicoba dengan opt-in UAT sintetis, tetapi berhenti sebelum koneksi karena project ref efektif pada konfigurasi checkout ini tidak sama dengan ref VQE yang diwajibkan. Tidak ada HTTP request, fixture, atau mutasi Supabase. UAT staging perlu konfigurasi checkout yang benar; guard produksi tetap aktif.

### Regresi Dashboard, Finance, Accounting, dan Kartu — 26 Desember 2026, 12:22 UTC

`npm run test:dashboard-cashflow`, `npm run test:dashboard-finance-trend`, `npm run test:dashboard-data-quality`, `npm run test:supabase-finance-unit-scope`, `npm run test:finance-unit-filter`, `npm run test:accounting-donation-plan`, `npm run test:payroll-annual-report`, dan `npm run test:printable-card-designs` lulus pada worktree aktif. Tes cash flow memeriksa periode tenant Jakarta dan pemisahan arus titipan agar tidak dihitung dua kali; tes lain memakai payload/aturan sintetis untuk tren, kualitas data, scope unit, usulan jurnal donasi, rekap penggajian, serta validasi desain dan izin kartu.

Hasil ini memperkuat bukti logika lokal, tetapi tidak membuktikan saldo ledger aktual, posting jurnal PostgreSQL, database runtime VQE, pembayaran nyata, printer lembaga, atau penerimaan akuntan. Status tiap area tetap Parsial.

### Rapor, simulasi pajak, dan unduhan laporan browser — 26 Desember 2026, 12:23 UTC

`node scripts/test-report-download-browser.mjs` lulus dengan Edge terhadap fixture lokal sintetis. Runner memeriksa notifikasi persetujuan, formulir simulasi pajak, unduhan PDF/Excel, serta keluaran rapor/surat/kartu yang disiapkan fixture. Proses browser berakhir sukses; Windows menahan satu profil sementara di `node_modules` yang diabaikan Git. Bukti ini tidak menguji printer fisik atau data lembaga.

### Regresi rapor, surat, dan cetak target — 26 Desember 2026, 12:27 UTC

`npm run test:document-letter-template-fields`, `npm run test:academic-portal`, `npm run test:academic-record-pagination`, dan `npm run test:tahfidz-target-print` lulus. Cakupannya meliputi field templat surat, pembatasan tenant/santri/cursor portal akademik, paginasi rekaman akademik dengan role/unit/urutan stabil, serta cetak target Tahfidz dari daftar tenant dan target tersimpan.

Tes memakai data sintetis lokal. Publikasi rapor dan surat dengan simpan-baca database, akses Wali pada runtime VQE, printer fisik, serta UAT lembaga tetap terbuka.

### Investigasi UAT dashboard VQE — 26 Desember 2026, 12:52 UTC

Pemeriksaan schema read-only memastikan `profiles.dashboard_layout` belum ada di VQE. Panggilan langsung ke `getDashboardLayout` dengan tenant sintetis tetap menghasilkan fallback bawaan (`layout: null`, `customizable: false`), sesuai kompatibilitas sebelum migration preferensi diterapkan. Namun HTTP UAT melalui server lokal masih mendapatkan 503 dengan kode internal `PGRST204`; penyebab pada jalur HTTP belum terisolasi dan tes belum lulus.

UAT diulang dengan guard target yang mengunci project ref VQE. Pemeriksaan pascates read-only menemukan seluruh 19 tenant `intelligence-uat-*` dan satu tenant `dashboard-layout-uat-*` berstatus suspended; tidak ada fixture sintetis aktif. Production tidak disentuh. Belum ada migration, flag, deploy, push, atau perubahan data operasional.

Regresi sesudah penambahan diagnostic internal yang hanya memuat status/kode aman: `npm run lint`, `npm run test:api-route-auth-policy`, `npm run test:rbac-permissions`, dan `npm run test:dashboard-cashflow` lulus. Diagnostic menempatkan 503 pada kegagalan data Dashboard dengan `PGRST204`; source fallback langsung tetap lulus tetapi rute HTTP belum. Jangan menandai UAT Dashboard selesai sebelum ketidaksesuaian ini diselesaikan dan suite staging lulus.

### Klarifikasi kegagalan UAT Dashboard dan antrean VQE terkini — 26 Desember 2026

Trace terarah pada route menunjukkan GET `/api/dashboard/layout` selesai dengan HTTP 200 memakai fallback (`customizable=false`). Kegagalan UAT terjadi pada PUT berikutnya yang menyimpan preferensi pengguna: VQE menolak query karena `profiles.dashboard_layout` tidak ada. Pemeriksaan ledger terbaru tetap menunjukkan VQE berhenti di `20270730000000`; source aktif mempunyai 49 migrasi setelah versi tersebut. Karena itu ini adalah prasyarat schema yang belum diterapkan, bukan kegagalan GET fallback.

Saya tidak menerapkan DDL langsung atau menulis ledger secara manual. MCP migration tidak menerima versi source sebagai parameter dan CLI Supabase tidak tersedia pada PATH checkout; penerapan satu migrasi saja akan melewati antrean 49 file yang belum direkonsiliasi. UAT simpan-baca Dashboard tetap terbuka sampai urutan migrasi direhearsal pada baseline yang sesuai lalu staging diselaraskan melalui jalur migrasi resmi. Production tidak disentuh.

### Supabase CLI mengonfirmasi antrean VQE — 26 Desember 2026

Dry-run melalui Supabase CLI `3.8.0`, dengan target pooler yang diverifikasi sebagai VQE dan `--skip-vault`, menghasilkan 49 migrasi tertunda yang tepat sesuai inventory source. Ini menguatkan bukti ketertinggalan schema dan memastikan urutan yang akan dipilih CLI. Tidak ada migrasi diterapkan. Penerapan staging tetap menunggu tinjauan prasyarat/data guard pada rangkaian berurutan dan tidak menyentuh Production.

### Regresi lokal setelah audit ledger — 26 Desember 2026

`npm run lint` dan `npm run test:migration-preflight` lulus. Build pertama berjalan bersamaan dengan TypeScript lint dan berhenti karena kehabisan memori; setelah lint selesai, `npm run build` dijalankan sendiri dengan batas heap Node 4 GB dan lulus. Vite membangun 3.716 modul lalu esbuild menghasilkan `dist/server.cjs`. Warning anotasi Zod dan chunk `react-pdf` sekitar 1,46 MB masih muncul, tetapi tidak menggagalkan build. Ini mengonfirmasi paket lokal terkini bisa dibangun; belum membuktikan start server Hostinger, akses backend, atau UAT semua modul. Tidak ada perubahan remote, commit, push, atau deploy.

### Gerbang build target Hostinger/local dan verifikasi dry-run ulang — 26 Desember 2026

`npm run test:deployment-target` dan `npm run test:build-source-fingerprint` lulus setelah build. Ini membuktikan konfigurasi publik tidak mengungkap kredensial dan sidik build sesuai source pada checkout ini; bukan bukti situs Hostinger sudah menjalankan build tersebut. Sesudah CLI dry-run, MCP read-only kembali menunjukkan ledger VQE tetap 283 baris, terbaru `20270730000000`; versi dashboard layout tetap belum tercatat. Dengan demikian dry-run tidak mengubah remote. Tidak ada deployment atau push GitHub.

### Revalidasi migration replay dan kesiapan suite DB — 26 Desember 2026

Helper rehearsal yang diperiksa terlebih dahulu hanya membaca berkas SQL dan menjalankan PGlite in-memory; tidak membuka koneksi remote atau menulis file. Pengulangan menerapkan berurutan seluruh **332 migrasi** source terkini dan lulus. Katalog hasil: 301 tabel publik, seluruhnya RLS aktif dan FORCE RLS, 6 policy, 615 fungsi, serta 7 bucket simulasi. Replay kosong ini bukan baseline salinan VQE, PostgreSQL Supabase, pgTAP, atau UAT.

Docker CLI tidak terpasang, sehingga pgTAP lokal via Supabase stack tidak tersedia. `npm run test:ci-coverage` lulus dan mengonfirmasi seluruh 134 skrip test package terjadwal pada workflow database CI. Status cakupan ini memverifikasi daftar jadwal, bukan hasil run GitHub CI untuk commit worktree aktif.

### Regresi target V2 pada worktree aktif — 26 Desember 2026

Tes lokal berurutan lulus: `test:accounting-report-export`, `test:report-ui`, `test:printable-card-designs`, `test:rbac-permissions`, `test:ui-copy`, `test:kitchen-material-requirements`, dan `test:header-notifications`. Cakupannya memverifikasi ekspor/pratinjau laporan sintetis, validasi desain dan akses kartu, RBAC tab/tindakan/kolom termasuk konseling, copy customer-facing dan hirarki navigasi, kebutuhan bahan Kitchen, serta disclosure persetujuan konseling. Hasil ini tidak membuktikan posting jurnal/data asli, simpan-baca database, policy PostgreSQL, atau penerimaan lembaga.

### Smoke preview lokal — 26 Desember 2026

Server dev dimulai pada `127.0.0.1:3010` dengan konfigurasi VQE yang sudah diguard untuk target staging. Browser Chrome menerima `ERR_CONNECTION_TIMED_OUT` pada loopback yang sama; pemeriksaan HTTP dari proses shell juga sebelumnya tidak dapat tersambung. Karena itu status browser preview belum terverifikasi, walaupun build lokal lulus. Proses dev dihentikan setelah pemeriksaan. Tidak ada autentikasi, request ke database, perubahan VQE/Production, commit, push, atau deployment dalam percobaan ini.

### Regresi accounting/finance serial pada worktree aktif — 26 Desember 2026

Pengulangan serial lulus: `test:accounting-report-comparison`, `test:accounting-accrual-plan`, `test:accounting-donation-plan`, `test:supabase-finance-unit-scope`, `test:finance-unit-filter`, `test:finance-discount-report`, dan `test:fund-period-report`. Percobaan paralel sebelumnya mengalami `spawn UNKNOWN` dari launcher child-process Windows; suite diulang satu per satu, seluruhnya keluar dengan kode 0. Hasil memeriksa fixture sintetis dan fungsi lokal, bukan posting jurnal PostgreSQL, saldo aktual, atau UAT tenant. Tidak ada Supabase yang diakses atau diubah.

### Regresi konseling dan akses server serial — 26 Desember 2026

Lulus: `test:counseling-attachment-crypto`, `test:rbac-permissions`, `test:ui-copy`, `test:api-route-auth-policy`, dan `test:migration-preflight`. Hasil crypto mencakup validasi lampiran privat, enkripsi autentik, ikatan tenant/kasus, penolakan tamper, catatan, serta ringkasan terpilih. RBAC memeriksa batas role, tab/tindakan/kolom dan akses konseling. Guard route menghitung 403 route privat, 10 route publik yang diizinkan eksplisit, dan tiga route deny-only. Preflight memeriksa lineage versi/nama/SQL serta parser aman. Suite ini tetap pengujian lokal; SQL/pgTAP PostgreSQL, runtime staging, dan persetujuan lembaga belum dibuktikan.

### Panduan kesiapan laporan merged — 26 Desember 2026

PR #633 (`Document financial report readiness checks`) hanya mengubah `docs/active/10_MODULES/FINANCE_ACCOUNTING_USER_GUIDE.md`. Head `6fdc4442a6116355135a9fbf7ba0fbf85b5d60dc` memiliki workflow Supabase database tests berstatus sukses; tidak ada review thread, dan GitHub menyatakan PR mergeable. PR di-squash merge ke `main` sebagai `3c73faf5f81eb78b89fa0d814b26e5dfa8896907`. Perubahan itu menambah langkah diagnosa UI saat laporan kosong dan larangan membuat transaksi dummy di Production; tidak mengubah aplikasi, database, atau deployment.

Setelah merge PR #633, `main` berada pada `3c73faf5f81eb78b89fa0d814b26e5dfa8896907`, yang juga menjadi base PR #623 pada pemeriksaan ini. Pada saat pekerjaan CI yang dirangkum di bawah berjalan, head PR #623 adalah `bd575c6779626078d9fb97d7b9120b020310a549` dan PR masih draft serta open.

### Rehearsal migrasi lokal diperbarui — 26 Desember 2026

Pin rehearsal disegarkan sebagai r121 untuk 332 migrasi source dan 232 versi yang belum ada pada snapshot ledger baca-saja; urutan terakhir `20270916000000`. Dua perubahan pada migrasi `20270815000000` dan `20270817000000` dicatat sebagai revisi source eksplisit. Snapshot ledger VQE yang tersedia tidak mencatat kedua versi tersebut; bukti ledger Production tersimpan berhenti sebelum versi itu. Test membandingkan seluruh sejarah lain secara ketat dan mengizinkan perubahan hash hanya pada dua versi tersebut. Rehearsal menghasilkan manifest dan sequence sintetis saja.

Lulus setelah pembaruan: `node scripts/test-ptsas-cutover-rehearsal.mjs`, `node scripts/test-ptsas-strict-rehearsal-sequence.mjs`, dan `npm run test:migration-preflight`. Ini hanya memvalidasi snapshot lokal; bukan bukti ledger live terbaru, bukan persetujuan promosi, dan tidak menjalankan SQL pada Supabase. Production dan VQE tidak diubah.

### CI GitHub head PR #623 — 26 Desember 2026, 16:44 UTC

Pada head `bd575c6779626078d9fb97d7b9120b020310a549`, workflow [Supabase database tests](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51977177353) selesai sukses. Ketiga job lulus: instalasi NPM untuk lingkungan pelanggan; migrasi, autentikasi API dan pgTAP; serta build frontend dan guard bundle Firebase.

Workflow [PTSAS migration replay diagnostic](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51977177615) juga selesai sukses pada job **Synthetic ledger replay diagnostic**. Hasil itu bukti rehearsal sintetis; bukan eksekusi DDL langsung, pembacaan terbaru ledger live, atau persetujuan promosi.

Kedua workflow menguatkan validasi teknis pada commit tersebut, tetapi tidak menyelesaikan semua gerbang 29 area. Register tetap mencatat 29/29 area parsial, 0/29 memenuhi kriteria pengembangan penuh, dan 0/29 diterima lembaga. CI ini tidak membuktikan UAT semua role/tenant di Hostinger atau lingkungan Production. Tidak ada perubahan database live, feature flag, atau deployment Production.

### CI GitHub head PR #623 diperbarui — 27 Desember 2026, 00:38 WIB

Pada head `3a34a993b55ec2902bebc4830d56287b65c73fde`, [Supabase database tests](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51981624123) dan [PTSAS migration replay diagnostic](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51981624045) keduanya selesai dengan status sukses. Job DB mencakup migrasi dan pgTAP pada Supabase lokal terisolasi, suite UAT sintetis lokal, verifikasi build/runtime pelanggan, navigasi responsif, RBAC, serta simulasi backup dan pemulihan sintetis. Replay diagnostik membandingkan urutan migrasi dan pemulihan pada database sintetis.

Ini memperbarui bukti CI setelah dua commit dokumentasi yang mengikuti head `bd575c...`. Hasilnya tetap bukan UAT tenant di Hostinger, bukan pembacaan atau perubahan Production, dan bukan bukti posting jurnal dengan transaksi lembaga. Status penerimaan tetap 29/29 parsial, 0/29 memenuhi gerbang pengembangan penuh, dan 0/29 diterima lembaga. PR #623 tetap draft; tidak ada migrasi cloud, perubahan feature flag, atau deployment.

### Rekonsiliasi VQE terbaru dan batas UAT — 27 Desember 2026

Pembacaan `list_migrations` VQE melalui MCP staging berhasil lagi tanpa query aplikasi atau mutasi. Ledger memuat 283 versi sampai `20270730000000_accounting_fixed_asset_reconciliation`. Perbandingan terhadap checkout PR #623 menemukan 333 file migrasi source: 50 belum tercatat, dari `20270731000000_document_letter_versions` sampai `20270917000000_boarding_counseling_private_read_order`; tidak ditemukan versi remote-only atau pasangan nama yang berbeda. Angka 332/49 pada catatan sebelumnya adalah snapshot sebelum migrasi terakhir di source dan kini superseded.

CI pada head source `3a34a993...` sudah meluluskan workflow database (migrasi dan pgTAP pada Supabase lokal terisolasi) serta rehearsal replay sintetis. Bukti itu tidak mengubah kesimpulan UAT: VQE masih tertinggal 50 versi, sehingga route yang bergantung pada migrasi tersebut belum bisa dinyatakan lulus di staging. Tidak ada migrasi diterapkan, feature flag diaktifkan, atau data Production disentuh.


### Addendum CI PR #623 — head `640ff631a27f02d25ea058b7e67ca44c855ffd83`

Pada 26 Desember 2026 pukul 21:37 UTC, kedua workflow untuk head ini terverifikasi selesai sukses:

- [Supabase database tests — run 52010347702](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52010347702): instalasi lockfile, build/frontend, replay migrasi pada Supabase lokal terisolasi, tes database/pgTAP, migrasi dengan data sintetis, API auth dan isolasi tenant, UAT HTTP sintetis lintas modul, navigasi semua modul di Chrome terisolasi, RBAC role/tab/field, serta backup dan restore lokal sintetis.
- [PTSAS migration replay diagnostic — run 52010347682](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52010347682): validasi manifest dan ledger yang direkam, perbandingan katalog terhadap snapshot, replay urutan ketat dengan drift sintetis, dan pemulihan backup pada basis data lokal terisolasi.

Hasil sukses mengikat pemeriksaan tersebut ke source head yang tercantum. Ini memperkuat bukti pengembangan CI untuk sejumlah skenario, tetapi tidak mengubah status area menjadi lulus penuh: tidak ada penerimaan lembaga, UAT pada runtime VQE, atau verifikasi angka pada Production dalam kedua workflow. Migrasi tidak diterapkan ke VQE atau Production, feature flag tidak diaktifkan, dan tidak ada deployment. Snapshot register tetap 29/29 area parsial, 0/29 lulus pengembangan penuh, dan 0/29 diterima lembaga; PR #623 masih terbuka dan berstatus draft.
