## Snapshot proyek per 9 Desember 2026

> Status pada tanggal ini adalah catatan historis. Gunakan pembaruan 13 Desember di bagian akhir untuk posisi terbaru.

### Kemajuan yang dapat dipertanggungjawabkan

- **Kematangan source/runtime: sekitar 86%. Kesiapan UAT, handoff, dan cutover: sekitar 62%.** Ini estimasi berbobot, bukan hitungan fitur yang lulus atau klaim siap Go Live.
- PR [#320](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/320) masih **open/draft**, base `main` pada `f07d362e7989b3278661c4094688fe62b6458200`. Perubahan kode/regresi RBAC terbaru ada pada `d735a82daea175f1419571cf99a7b7e52620b5d8`; pembaruan setelahnya bersifat dokumentasi.
- CI run [`48251776344`](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/48251776344) pada perubahan kode tersebut lulus **3/3 job**. Run dokumentasi [`48253267313`](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/48253267313) juga lulus **3/3 job**: replay migration dan tes database, instalasi NPM pelanggan, build/Firebase guard, serta build dan smoke test Docker/Compose. Backup/restore yang dijalankan CI memakai database lokal sintetis, bukan Production PTSAS.
- Guard build memverifikasi graph runtime aktif menggunakan Supabase tanpa paket/import Firebase. Berkas aturan/config dan kode Legacy lama masih ada di repository untuk jejak historis, tetapi tidak masuk ke runtime aktif yang diuji. Klaim yang terbukti adalah **runtime aktif bebas Firebase**, bukan penghapusan semua artefak Firebase dari repository.
- Test RBAC terbaru menambah pemeriksaan matriks izin Sarana & Prasarana, batas role Pegawai, masking nilai aset/biaya/pemegang aset, dan guard API. Ini memperluas verifikasi source, namun belum menggantikan UAT pada akun dan preview yang menjalankan head PR.

### Status Supabase dan cutover Production

- VQE staging: ledger **174/174** pasangan versi/nama migration cocok dengan source sampai `20270412000000`.
- PTSAS Production: **100 entri**, **74 versi source belum tercatat**, **3 versi ledger tanpa nama**, dan tidak ada versi ledger yang tidak dikenal source. Selisih ledger adalah metadata; tidak membuktikan bahwa DDL belum diterapkan manual atau aman dijalankan ulang.
- Katalog baca-saja PTSAS menunjukkan **162/162** tabel public memakai RLS dan FORCE RLS. Lima tabel memberi authenticated akses SELECT dengan policy terbatas; tidak ada grant tabel langsung ke anon/PUBLIC. Sebanyak 157 tabel RLS tanpa policy tidak memiliki grant Data API langsung, sehingga jalur server/role istimewa tetap perlu ditinjau.
- Ketidaksesuaian katalog Production yang sudah terkonfirmasi mencakup **8 dari 28** tanda tangan fungsi target SuperAdmin yang belum tersedia (7 fungsi tidak ada dan 1 hanya tersedia dengan signature berbeda), `private.has_module_access(text)` yang belum ada, serta constraint role yang belum menerima Pegawai. Empat helper `SECURITY DEFINER` masih dapat dipanggil authenticated melalui schema public; ada pula trigger PPDB dengan search_path yang belum dipatok dan indeks dokumen duplikat.
- Supabase Advisor baca-saja 9 Desember juga mencatat perlindungan kata sandi bocor belum aktif di PTSAS dan VQE; Production memiliki 2 peringatan initplan RLS, 269 foreign key tanpa indeks penutup, serta 89 indeks belum digunakan. VQE memiliki 1 peringatan initplan, 275 foreign key tanpa indeks penutup, dan 86 indeks belum digunakan. Temuan indeks harus ditinjau terhadap pola beban, bukan diperbaiki massal.
- Tidak ada DDL, migrasi, data aplikasi, Auth, Storage, feature flag, atau deployment Production yang diubah. Tim backend/database masih perlu membandingkan DDL penuh, mereview dependency/urutan migration, dan membuktikan backup Production dapat dipulihkan sebelum cutover.

### Status UAT dan deployment

- Staging Hostinger yang terakhir dikonfirmasi berjalan pada `main`/commit `f07d362`, bukan head PR #320. Preview PR #320 sebelumnya gagal dibuka dengan `ERR_HTTP2_PROTOCOL_ERROR`; belum ada bukti bahwa preview saat ini melayani head PR.
- UAT terbatas Admin, Santri, dan Ustadz sudah pernah dilakukan pada build staging/preview sebelumnya. UAT izin rinci lintas tab/tindakan/data pada head PR terbaru, Pegawai, Wali, penolakan endpoint setelah override dicabut, serta isolasi negatif lintas tenant belum lengkap.
- PR tetap draft sampai preview head terbaru dapat diuji, penolakan UI/API dibuktikan, dan gerbang Production di atas memiliki rencana per versi serta bukti pemulihan. Jangan menerapkan seluruh versi yang hilang hanya untuk menyamakan ledger.

### Langkah berikutnya

1. Pastikan preview staging memakai commit head PR yang sama, lalu lanjutkan UAT RBAC simpan-baca dan penolakan akses untuk Admin/Ustadz/Pegawai/Wali.
2. Rekonsiliasi DDL dan dependency per migration terhadap Production; lakukan rehearsal/restore pada salinan yang mewakili Production sebelum menyiapkan perubahan sempit.
3. Tinjau temuan keamanan Supabase dan konfigurasi Auth secara terpisah dari deployment; verifikasi ulang setelah perbaikan yang disetujui.


---

## Revalidasi progress — 30 November 2026

### Estimasi kemajuan yang dapat dipertanggungjawabkan

- **Sekitar 60% menuju handoff Go Live**, dihitung sebagai indikator kerja berbobot (pengembangan source/runtime 50%, UAT lintas modul/role 25%, kesiapan cutover Production 25%). Komponen saat ini diperkirakan **85%**, **40%**, dan **30%**; ini bukan klaim bahwa 60% fitur individual sudah selesai. Tambahan UAT simpan-baca satu override tab belum mengubah angka UAT yang dibulatkan karena cakupan keseluruhan tetap parsial.
- Estimasi keseluruhan sebelumnya 65% diturunkan setelah pemeriksaan ulang menemukan ledger PTSAS hanya memuat 100 dari 171 versi source dan belum ada bukti DDL/backup-restore Production. UAT Ustadz dan satu override tab per akun pada preview PR #320 kini sudah dilakukan; ringkasan hasil dan batasnya tercatat di matriks UAT. Uji penolakan request API langsung dengan override, UAT lintas role/tenant, dan reset-link baru PR #319 tetap belum terverifikasi. Tidak ada perubahan Production.

### Bukti baru pada source, CI, dan Supabase

- Verifikasi lokal pada source PR #320 lulus: `test:ci-coverage` (semua 86 skrip test terjadwal), `test:supabase-runtime-no-firebase`, `test:rbac-permissions`, `test:api-route-auth-policy`, `lint`, dan `build`. Runtime guard memeriksa 193 modul aktif dan 275 file source tanpa impor paket Firebase; tidak ada dependency Firebase, dan kebijakan routing/persistence lulus. Tes RBAC kini mencakup tab Pencapaian Ustadz dengan izin modul aktif, baik tanpa override maupun dengan penolakan khusus. Build masih memberi peringatan chunk PDF sekitar 1,46 MB dan anotasi komentar dependency Zod.
- Batas klaim Firebase: sejumlah layar/helper legacy masih mengandung logika dan nama Firestore serta mengacu ke adapter lokal yang dinonaktifkan. Graph runtime dan bundle yang diuji tidak memuat Firebase; kode historis yang tidak aktif belum seluruhnya dihapus dari repository. Jadi runtime aktif bebas paket Firebase, sementara penghapusan semua jejak kode lama belum selesai.
- GitHub memiliki dua PR terbuka: [#320](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/320) masih draft dan [#319](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/319) siap ditinjau. Head PR #320 (`45e7d1b`, run `46410579032`) dan #319 (`28271da`, run `46328101223`) lulus 3/3 check wajib: build/Firebase bundle guard, instalasi NPM pelanggan, dan migrasi/API auth/pgTAP. Preview Hostinger PR #319 menyajikan commit `28271da`. Email reset diterima, tetapi percobaan terbaru mengarah ke `localhost:3000` dan tidak membuka form; itu belum membuktikan UAT pada preview PR. Uji ulang dari halaman masuk preview #319. CI backup-restore menggunakan database lokal terisolasi, bukan backup Production.
- VQE staging: pemeriksaan baca-saja menemukan 171/171 versi source cocok. UAT Ustadz membuktikan daftar 2 santri pada 1 halaqah dan tab Pencapaian tampil. Pemilik mengonfirmasi tab muncul setelah bar digulir ke kanan melewati Al-Qur’an; pemeriksaan visibilitas bawaan selesai dan tab berada di luar viewport awal. Profil Ustadz tidak memiliki override tab. Uji UI setelah override `false` pada login ulang, request negatif langsung lintas halaqah/tenant, dan tampilan ulasan disetujui dari sisi Santri masih belum terverifikasi.
- PTSAS Production: pemeriksaan baca-saja terbaru menemukan 100 entri ledger sampai `20270316000000`, 71 versi source yang tidak ada di ledger, tiga versi tanpa nama, serta tidak ada versi asing atau nama berbeda pada entri bernama. Metadata ledger tidak membuktikan DDL aktual setara atau aman dijalankan ulang.
- Supabase Advisor baca-saja 30 November: Production masih memberi WARN untuk `search_path` fungsi yang mutable, empat helper `SECURITY DEFINER` yang dapat dieksekusi `authenticated`, perlindungan kata sandi bocor yang belum aktif, dua policy RLS initplan, dan indeks duplikat. VQE juga belum mengaktifkan perlindungan kata sandi bocor dan memiliki satu peringatan initplan. Health Advisor kedua proyek kosong; temuan INFO indeks/FK tidak diubah otomatis.
- Pekerjaan lokal yang sudah didorong ke draft PR #320 mencakup regresi RBAC dan catatan UAT. Tidak ada migrasi atau perubahan Production.

### Gerbang berikutnya

1. Lengkapi uji negatif endpoint lintas halaqah/tenant untuk Ustadz dan verifikasi tampilan ulasan yang disetujui pada akun Santri; tentukan perilaku sesi lampau/riwayat santri arsip.
2. Source PR #320 sudah tersinkron dan worktree lokal bersih. UAT Admin simpan-baca satu izin tab sudah lulus dan dipulihkan ke bawaan peran; tes UI setelah override ditolak serta cakupan banyak role/tenant tetap belum lengkap. PR masih draft.
3. Selesaikan audit reset-link baru PR #319 pada preview sebelum merge.
4. Untuk Production, tim database tetap perlu membandingkan DDL, menguji urutan 71 migrasi yang belum tercatat pada clone, dan membuktikan backup dapat dipulihkan. Tidak ada `db push` massal atau aktivasi flag Production sebelum gate tersebut lulus.
5. UAT Wali dan petugas per bagian masih membutuhkan relasi kanonis/guard role yang belum tersedia; pembuatan akun saja tidak cukup. Production belum dinyatakan siap Go Live.

## Pembaruan checkpoint — 30 November 2026

### Status setelah UAT Santri dan pemeriksaan VQE

- **Estimasi penyelesaian keseluruhan untuk handoff: sekitar 65%** (indikator berbobot, bukan hitungan fitur yang terverifikasi satu per satu). Source/runtime lokal sekitar **85%**; cakupan UAT role dan modul sekitar **40%**; paket promosi Production sekitar **45%**. Belum siap dinyatakan selesai atau deploy Production.
- UAT Santri VQE membuktikan baca akun sendiri, satu permohonan izin dan tiket fasilitas tersimpan/terbaca, serta ulasan peer terkirim ke antrean moderasi. Pada preview PR #320, tab Asrama/LMS tersaring sesuai role dan Perpustakaan termuat; staging utama masih berbeda build. UAT Ustadz/Wali/pegawai bagian belum lengkap.
- Pemeriksaan terarah pada record sintetis menemukan membership Tahfidz aktif dan setoran tertaut, meski preview menampilkan “Belum ada halaqah aktif”. Source lokal diperbaiki agar daftar Halaqah Santri/Wali diturunkan dari roster yang dibatasi RPC dan daftar Halaqah tidak dikirim bila izin tab ditolak. Regresi integrasi mencakup simpan-baca serta penolakan tab; tes API menunggu Supabase lokal/CI dan verifikasi preview.
- Setelah perbaikan itu, `npm run test:rbac-permissions`, `npm run test:api-route-auth-policy`, `npm run test:supabase-runtime-no-firebase`, `npm run test:tahfidz-leaderboard`, `npm run lint`, dan `npm run build` lulus. Uji HTTP API terhadap Supabase lokal belum berjalan.
- Pemeriksaan baca-saja VQE menunjukkan 171/171 versi migrasi cocok dengan source serta 188 tabel; PTSAS Production tercatat 100 versi source dari 171 dan 162 tabel. Ini **bukan** DDL diff lengkap atau rencana aman menjalankan 71 versi yang belum tercatat. Backup/restore Production, review urutan/dependensi, dan promosi sempit masih menjadi gerbang.
- Data sintetis VQE yang dipertahankan untuk UAT: permohonan izin Santri, tiket fasilitas, dan ulasan peer menunggu tinjauan. Tidak ada perubahan Production, migration live, feature flag, commit, push, atau deployment pada checkpoint ini.
- Worktree lokal masih banyak perubahan belum di-commit. Jangan membersihkan atau menimpa perubahan tersebut; siapkan commit/PR terpisah setelah regression test Supabase lokal dan UAT Ustadz selesai.

### Pekerjaan verifikasi yang masih terbuka

- UAT Ustadz untuk moderasi peer review, pemrosesan izin, dan cakupan halaqah; lalu UAT Wali dan peran bagian hanya setelah relasi dan guard backend tersedia.
- Jalankan regression assertion snapshot Halaqah pada Supabase lokal/CI dan verifikasi preview yang memakai build perbaikan.
- Cocokkan perubahan RBAC lokal dengan PR #320 yang masih draft, selesaikan UAT simpan-baca override serta penolakan API, dan tinjau PR reset kata sandi untuk tes tautan segar.
- PTSAS Production tetap menunggu rekonsiliasi DDL, urutan migrasi berbasis dependensi, serta bukti backup dan restore dari tim database. Tidak ada penerapan massal.

- Source lokal yang dilanjutkan: branch `codex/rbac-user-feature-hierarchy-20261129`, HEAD `fd949888cbb98f93c6faea1cb01f875bc9f172b0`, dengan perubahan lokal belum di-commit. Perubahan yang ada dipertahankan.
- Pemeriksaan ulang `npm run test:supabase-runtime-no-firebase` lulus: 191 modul pada graph entry frontend/server, 26 route Supabase, 26 route impor lama tertutup, tidak ada paket Firebase pada manifest, serta kebijakan persistence browser lulus. Ini membuktikan graph runtime **lokal** yang diuji saja; source masih memuat residu layar/helper Firebase dan deployment staging/Production belum dibuktikan memakai artifact yang sama.
- Verifikasi lokal pada worktree ini juga lulus: `npm run test:rbac-permissions`, `npm run test:api-route-auth-policy` (232 route privat terjaga autentikasinya), `npm run test:ci-coverage` (84 skrip terjadwal), `npm run lint`, dan `npm run build`. Build mengeluarkan peringatan chunk `react-pdf.browser` sekitar 1,46 MB dan komentar anotasi Zod; build tetap selesai sukses. Pemeriksaan ini belum menjalankan UAT antarmuka simpan-baca atau integrasi live.
- `npm run test:hris-job-title-catalog` lulus pada worktree ini: penyimpanan katalog jabatan, pemuatan ulang snapshot tenant, pembaruan pilihan saat formulir pegawai dibuka, pengaitan jabatan pada RPC simpan pegawai, dan penolakan referensi dari tenant lain. Pengujian ini memakai fetch/API tiruan; validasi UAT live pada staging tetap belum terbukti.
- Uji Master Data lokal lulus: `test:master-data-transfer-csv` (round-trip, formula escaping, validasi header/shape, format kutip rusak, batas ukuran/baris), `test:master-data-student-import-plan` (referensi tenant, kapasitas kamar, alias status Indonesia), `test:master-data-pagination` (paginasi dan minimisasi PII), serta `test:master-data-no-browser-drafts` (data PII tidak tersimpan di browser).
- Audit paritas unit organisasi: `SupabaseEnterpriseUnitsManager` mengelola registri unit datar; migration `20270126000000_tenant_enterprise_units.sql` tidak memiliki relasi induk-anak. Komponen `UnitRegistrationForm` lama mendukung `parentUnitId` dan `UnitHierarchyTree` merender hierarki, tetapi keduanya tidak memiliki pemanggil aktif dan menggunakan Firestore. Keduanya sedang terhapus **hanya pada worktree lokal** dan belum di-commit. Bila hubungan Yayasan → Kampus/Unit masih menjadi kebutuhan produk, parity hierarki belum terpenuhi; sebelum menggabungkan penghapusan, pastikan kebutuhan ini tidak lagi berlaku atau rancang pengganti tenant-scoped di Supabase.
- Pembacaan ulang metadata migrasi Supabase pada 30 November: VQE staging mempunyai 171 entri dan cocok versi/nama 171/171 dengan file source; PTSAS Production mempunyai 100 entri hingga `20270316000000`, tanpa versi asing, tetapi 71 versi source belum tercatat dan tiga entri Production tidak mengembalikan nama. Ini tidak membuktikan kesamaan DDL atau aman untuk `db push`; tidak ada baris aplikasi atau database yang diubah.
- Checkout lokal ini tidak memiliki command `supabase`, `docker`, atau `psql`, dan tidak memuat `.env`/`.env.local`. Karena itu pgTAP/HTTP integration dengan Supabase lokal dan API test staging belum dijalankan dari checkout ini. Tidak ada nilai rahasia yang dibaca untuk pemeriksaan ini.
- Audit read-only Sarana & Prasarana dibuat di [GENERAL_AFFAIRS_SUPABASE_FEATURE_PARITY_AUDIT_2026-11-30.md](GENERAL_AFFAIRS_SUPABASE_FEATURE_PARITY_AUDIT_2026-11-30.md). Aset/inventaris, pemesanan, serta tiket/audit fasilitas memiliki jalur Supabase; Procurement, Fleet, Housekeeping, dan Kitchen masih parsial atau memakai alur Asrama/inventaris yang lebih sempit dari label fitur.
### Audit source sebelum sesi UAT Santri

- Pada baseline awal checkpoint, audit mencatat PR #316, #319, dan #320 serta testasi lokal. Catatan status #316 di bawah ini sudah diperbarui pada PR: UAT CBT peserta lulus, dan hasil UAT Santri terbaru dirangkum di bagian atas dokumen ini. PR #319/#320 dan status draft/merge harus dicek lagi sebelum handoff karena pencarian ini bukan bukti status final.
- Setelah baseline tersebut, sesi browser UAT Santri dan pemeriksaan Supabase VQE dijalankan. Tidak ada perubahan Production, migrasi, flag, commit, push, atau deployment.

## Supabase advisor baca-saja Production dan staging — 29 November 2026

- **Progress pengembangan source tetap diperkirakan sekitar 85%** sebagai estimasi kasar, bukan hitungan fitur berbobot. Build dan beberapa pemeriksaan lokal lulus, tetapi UAT simpan-baca lintas seluruh modul/role/tenant belum selesai dan pekerjaan ini belum siap go-live.
- Pemeriksaan katalog dan advisor memakai konektor baca-saja. Tidak ada baris data aplikasi yang dibaca dan tidak ada perubahan pada database, Auth, flag, hosting, atau deployment.
- Endpoint publik `/runtime-config.json` pada Hostinger staging `lightgreen-jay-425688.hostingersite.com` mengarah ke VQE (`vqemuyzveuirlkvdggjd`) dengan 18 flag browser aktif. `erp4-pesantren.tlusur.com` mengarah ke PTSAS Production (`ptsasgdvgrbdtgyqieie`) dengan 14 flag browser aktif. Empat flag UI hanya aktif di staging: Alumni Events, Alumni Tracer, HRIS Shifts, dan Tahfidz Bulk Targets. Endpoint ini hanya membuktikan konfigurasi publik Vite; flag server, commit yang berjalan, kemampuan backend, dan kesesuaian deployment belum diverifikasi. Flag Production tidak diubah.
- **VQE staging** memiliki 188 tabel `public`; RLS dan `FORCE ROW LEVEL SECURITY` aktif pada seluruh 188 tabel. Hanya lima tabel memiliki grant `SELECT` ke role `authenticated` (`candidate_documents`, `candidates`, `profiles`, `tenants`, `user_profiles`), dengan policy tenant/akun yang membatasi baris. Tidak ditemukan grant tabel ke `anon` atau `PUBLIC`. Sebanyak 182 tabel RLS tanpa policy tertutup untuk akses langsung role API; jalur server yang memakai secret key tetap memerlukan otorisasi route dan tenant. Advisor menandai perlindungan kata sandi bocor Supabase Auth belum aktif, 275 foreign key belum berindeks, 86 indeks belum terpakai, dan satu optimasi initplan RLS. Health advisor tidak mengembalikan temuan.
- **PTSAS Production** memiliki 162 tabel `public`; seluruhnya mengaktifkan RLS dan `FORCE ROW LEVEL SECURITY`. Lima tabel memiliki grant `SELECT` untuk role `authenticated` (`candidate_documents`, `candidates`, `profiles`, `tenants`, `user_profiles`) dan lima policy SELECT membatasi barisnya; tidak ditemukan grant tabel ke `anon` atau `PUBLIC`. Advisor tetap menandai satu fungsi dengan `search_path` yang dapat berubah (`public.erp4_ppdb_update_updated_at_column`); empat helper `SECURITY DEFINER` masih dapat dieksekusi melalui Data API oleh `authenticated` (`current_app_role`, `current_tenant_id`, `has_module_access`, `is_tenant_admin`); perlindungan kata sandi bocor belum aktif; dua policy RLS terindikasi initplan; serta satu pasangan indeks duplikat pada `document_records`. Advisor juga mencatat 157 tabel RLS tanpa policy, 269 foreign key tanpa indeks, dan 89 indeks tidak terpakai. Health advisor tidak mengembalikan temuan.
- Temuan RLS tanpa policy dan indeks tidak terpakai perlu dikonfirmasi terhadap pola akses serta beban kerja; jangan menghapus indeks atau mengubah policy otomatis. Helper publik yang masih dapat dieksekusi konsisten dengan migration source `20270210000000_internalize_tenant_rls_helpers.sql` yang belum tercatat pada ledger Production, tetapi ini bukan bukti lengkap kesamaan DDL atau urutan aman untuk menerapkan migration.
- **Gerbang rilis:** tim backend/database meninjau setiap warning Production, memeriksa dependensi pemanggil RPC/helper, membandingkan DDL aktual dengan migration source, lalu menyusun perubahan sempit yang aman. Jangan menjalankan seluruh migration tertinggal atau mengubah setting Auth Production sebelum tinjauan dan rencana pemulihan disetujui.
- Rincian status migration dan batas bukti tetap ada pada [status cutover runtime](../05_ARCHITECTURE/SUPABASE_RUNTIME_CUTOVER_STATUS.md). Pekerjaan aplikasi belum dinyatakan siap go-live hanya berdasarkan advisor atau status `ACTIVE_HEALTHY`.

---

## Pembacaan ledger Production dan staging — 29 November 2026

- Konektor baca-saja `Supabase` dapat melihat PTSAS Production `ptsasgdvgrbdtgyqieie` dan mengembalikan status `ACTIVE_HEALTHY`; konektor `Primary` dapat melihat VQE `vqemuyzveuirlkvdggjd` dengan status yang sama. Pemeriksaan ini hanya membaca status proyek dan metadata migrasi, bukan baris aplikasi.
- Worktree lokal pada branch audit ini memuat 171 file migration. VQE memiliki 171 entri dengan versi dan nama yang cocok 171/171 dengan source.
- PTSAS Production memiliki 100 entri: 71 versi source belum ada pada ledger Production, tidak ada versi Production yang tak dikenal source, dan tiga entri hanya mengembalikan versi tanpa nama (`20261205000000`, `20261206000000`, `20270118000000`). Nama source terkait adalah `data_api_default_privilege_hardening`, `ppdb_legacy_candidate_import`, dan `crm_contact_management`.
- Kesamaan ledger tidak membuktikan kesamaan DDL atau keamanan urutan promosi. Tidak ada migrasi, data, feature flag, atau konfigurasi Production yang diubah. Penerapan 71 migrasi ditahan sampai tim database menyelesaikan rekonsiliasi DDL, nama/lineage tiga entri, urutan promosi, dan bukti backup/restore.
- PR #316, #319, dan #320 masih terbuka. #316 menunggu UAT portal Santri untuk mulai–simpan–kumpulkan ujian; #319 menunggu verifikasi tautan reset baru; #320 menunggu simpan-baca override izin dan bukti API menolak akses yang dicabut. Worktree audit RBAC tetap lokal dan belum dicakup CI PR #320.

## Handoff terbaru — 28 November 2026, UAT pratinjau CBT dan rekonsiliasi ledger

- Source resmi yang diperiksa adalah `main` pada `45bcf83a1da7e969d2200dd299c3245c4edde764`. Keempat pemeriksaan CI pada commit ini berhasil: Supabase Preview, build frontend/Firebase bundle guard, migrasi/API auth/pgTAP, dan instalasi NPM untuk lingkungan pelanggan.
- Guard `npm run test:ci-coverage` lulus: 81 skrip tes package dijadwalkan dalam workflow database. Sebanyak 13 tes CBT dan 9 tes unit/validasi tambahan dijalankan ulang di checkout lokal; semuanya lulus. File CBT dan workflow yang dibandingkan identik byte demi byte dengan source `main`.
- UAT layar Admin di VQE staging `lightgreen-jay-425688.hostingersite.com` membuka `CBT → Sesi Ujian → Ujian Sampel Fiqih Semester Ganjil → Pratinjau sisi peserta`. Pratinjau menampilkan 3 soal; jawaban tidak disimpan dan timer tidak berjalan.
- Ujian tersebut berstatus Terbit tetapi menunjukkan **0 peserta ditugaskan** dan **0 selesai**. Karena belum ada peserta Santri yang ditugaskan, alur ujian nyata melalui CBT → Ujian Saya—termasuk mulai, menjawab, mengirim, dan hasil—belum diuji.
- Pemeriksaan baca-saja ledger terbaru: source mempunyai 170 file migrasi dan VQE mempunyai 170 versi dengan versi/nama yang cocok; PTSAS Production mempunyai 100 versi sampai `20270316000000`. Ada 70 versi source/VQE yang belum tercatat di Production, tanpa versi Production di luar VQE/source. Tiga baris Production belum memiliki nama: `20261205000000`, `20261206000000`, dan `20270118000000`.
- Tidak ada migrasi atau data Production yang diubah. Selisih ledger bukan bukti kesetaraan atau perbedaan DDL. Tinjauan DDL aktual, urutan promosi 70 migrasi, serta bukti backup dan pemulihan Production tetap perlu dikerjakan tim database. UAT seluruh alur dan matriks role/tenant juga belum tuntas; ERP belum dinyatakan siap Production/komersial.

---

## Handoff terbaru — 28 November 2026, setelah UAT Perpustakaan Digital VQE

- Sumber kode utama memuat pratinjau CBT dari PR #309. PR #313 ditutup tanpa merge setelah perbandingan membuktikan isinya duplikat dari fitur di main. Pemeriksaan sesudah penutupan dan sebelum PR dokumentasi ini dibuat menemukan 0 PR terbuka.
- **Perpustakaan Digital VQE staging**: runtime Perpustakaan sudah aktif; flag sisi server `SUPABASE_LIBRARY_DIGITAL_ASSETS_ENABLED=true` ditambahkan pada Hostinger staging dan deployment selesai. Sebagai Admin UAT, tab **Perpustakaan Digital** dan formulir unggah tampil. UI menyatakan PDF/EPUB/MP3/M4A, maksimal 25 MB, penyimpanan privat. Formulir ditutup tanpa mengunggah berkas.
- Uji integrasi `npm run test:api:library-storage` lulus langsung terhadap VQE staging: bucket privat, unggah/unduh bertanda tangan, pembatasan tenant dan role, idempotensi, verifikasi hash/tanda berkas, serta pembersihan berkas ditolak. Fixture dua tenant dan akun sintetis ditangguhkan/diblokir setelah pengujian; pembacaan hitung-baca memastikan tidak ada fixture berstatus aktif atau akun uji yang tidak diblokir. Production tidak disentuh.
- Pemeriksaan source lokal terkait juga lulus: `test:library-assets`, `test:cbt-participant-preview`, `test:supabase-runtime-no-firebase` (170 modul, 26 route Supabase, route Firebase lama tertutup), `test:customer-compose-env`, `test:ui-copy`, `lint`, dan `build`. Pemeriksaan graph aset deployment staging lulus untuk 105 aset same-origin.
- Build tetap memberi peringatan ukuran chunk PDF besar dan anotasi komentar dependency Zod; build berhasil. Peringatan ini perlu dimasukkan pada optimasi performa, bukan penghalang fungsi.
- **Belum berarti siap Production/komersial.** UAT simpan-baca seluruh modul dan matriks role/tenant belum tuntas. DDL Production, urutan promosi migrasi, serta bukti backup/restore Production tetap harus ditinjau tim database. Tidak ada migrasi, setting, atau data Production yang diubah.

---

## Handoff terbaru — 28 November 2026, setelah PR #309

- Sumber kode resmi main berada di commit 5faadf0148651b6aa4dba97704c92213e549697c. PR #309 (Pratinjau sisi peserta CBT) sudah digabung; pemeriksaan PR terbuka tidak menemukan PR yang masih terbuka.
- CI PR #309 lulus untuk build frontend/Firebase bundle guard, instalasi NPM pelanggan, dan suite Supabase lokal terisolasi (API/auth/isolasi tenant/Storage/pgTAP). Supabase Preview tidak dijalankan karena branch PR tidak terhubung ke Supabase Preview Branch; ini bukan validasi terhadap database staging atau Production.
- hPanel Hostinger staging lightgreen-jay-425688.hostingersite.com menunjukkan deployment main pada commit 5faadf01 berstatus Completed / Current. PTSAS Production tidak diubah.
- Melihat pratinjau: sebagai Admin, buka CBT → Sesi Ujian, pilih ujian tersimpan, lalu Pratinjau sisi peserta. Pratinjau baca-saja menampilkan soal dan pilihan tanpa kunci jawaban/penjelasan; ia tidak membuat attempt, timer, atau menyimpan jawaban. Untuk ujian yang benar-benar ditugaskan, akun Santri membuka CBT → Ujian Saya; memulai ujian nyata membuat attempt dan menjalankan aturan waktu.
- Perlu dibedakan: deployment staging dan CI belum membuktikan ujian Santri nyata bisa dimulai/diakhiri pada akun peserta yang mendapat penugasan. UAT CBT peserta pada alur nyata masih perlu dilakukan dengan fixture sintetis dan akun/tenant yang sesuai.
- Gerbang Production tetap terbuka: selisih ledger metadata yang tercatat sebelumnya belum menjelaskan DDL aktual; urutan promosi migrasi dan bukti pemulihan Production belum diverifikasi oleh tim database. Jangan menerapkan migrasi massal untuk menutup selisih tersebut.
- UAT simpan-baca lintas seluruh modul serta matriks role/tenant juga belum lengkap. Karena itu ERP belum dinyatakan 100% selesai atau siap Production/komersial.

---

## Pembaruan handoff — 27 November 2026, setelah PR #305

- Sumber kode resmi berada di `main`, commit `42d3d32ebd19ca07151e3b478382834574afb0b6`. PR #305 sudah di-squash-merge; pemeriksaan GitHub terbaru menunjukkan tidak ada PR terbuka.
- Perbaikan CBT kini memakai formatter bersama untuk menampilkan teks soal dan pilihan jawaban legacy sebagai teks terbaca di sisi peserta, tanpa merender HTML. CI PR #305 lulus; CI pasca-merge [#46008734782](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/46008734782) juga lulus untuk build/Firebase bundle guard, instalasi NPM pelanggan, dan migrasi/API-auth/isolasi tenant/Storage/pgTAP pada Supabase lokal terisolasi.
- hPanel staging `lightgreen-jay-425688.hostingersite.com` menunjukkan branch `main`, commit `42d3d32`, status **Completed / Current**. Layar Admin staging saat pemeriksaan memuat 6 soal dan 1 ujian, tetapi **0 peserta ditugaskan**. Karena itu, tampilan peserta belum dapat diuji dengan ujian nyata. Untuk melihat soal dari akun Santri, ujian harus diterbitkan dan ditugaskan; memilih Mulai Ujian membuat percobaan ujian. Sistem belum menyediakan pratinjau peserta tanpa membuat percobaan.
- Perubahan ini tidak mengubah skema, data, Storage, environment, atau Production. PTSAS Production tetap memiliki gate terdahulu: rekonsiliasi DDL aktual, tinjauan urutan migrasi, dan bukti pemulihan Production belum diverifikasi. Perbandingan ledger yang tercatat sebelumnya bukan bukti kesetaraan DDL. Jangan jalankan migrasi massal ke Production sebelum gate tersebut diselesaikan.
- Status keseluruhan tetap **belum 100% dan belum dinyatakan siap Production/komersial**. CI lokal, deployment staging, dan perbaikan CBT tidak membuktikan UAT lintas modul/role/tenant atau kesiapan Production.

---

## Pembaruan handoff — 27 November 2026, setelah PR #302

- Sumber kode resmi berada di `main`, commit `32b687653adf8ecb553b8c26a3202b070289d865`. PR #302 di-squash-merge; PR mengubah satu file dokumentasi UAT dan tidak mengubah aplikasi, skema, environment, atau Production. Pemeriksaan daftar PR sesudah merge menunjukkan tidak ada PR terbuka.
- CI pada head PR `5c8003f4cbcc4a2f9c073481553fc14b0e83cab6`, run [#45996413205 attempt 3](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/45996413205), sukses untuk NPM pelanggan, frontend/build dan Firebase bundle guard, serta job database. Job database mereplay migrasi pada Supabase lokal terisolasi dan meluluskan tes API/auth/tenant, modul Tahfidz/Keuangan, Storage, dan backup-restore lokal. Supabase Preview dilewati karena branch tidak terkait dengan preview branch; ini bukan bukti database Production.
- UAT VQE dengan data sintetis menambah bukti simpan-baca: Tahfidz menyimpan dua setoran dan leaderboard mengurutkan 25 ayat unik di atas 5; Asrama menyimpan status kehadiran, penyelesaian insiden rendah, dan tiket fasilitas prioritas rendah setelah muat ulang; peminjaman dan pengembalian Perpustakaan, SDM serta PPDB–Keuangan–Ringkasan juga tercatat pada audit staging. Penugasan lokasi Ustadz tidak dibuat karena dampaknya pada cakupan akses.
- Fitur Perpustakaan Digital masih belum tersedia di staging. Matriks role/tenant penuh dan seluruh alur semua modul belum lulus UAT.
- PTSAS Production tetap tidak diubah. Rekonsiliasi DDL aktual, urutan promosi, serta bukti backup/restore Production belum diverifikasi oleh pemilik/tim database. CI backup-restore hanya mencakup database lokal sintetis. Jangan jalankan migrasi massal ke Production sebelum gate tersebut diselesaikan.
- Status keseluruhan tetap **belum 100%, belum siap Production/komersial** sampai seluruh alur yang dipasarkan dan gate Production terbukti. Rincian UAT: [audit modul staging 27 November](STAGING_MODULE_SCREEN_AUDIT_2026-11-27.md).

## Pembaruan handoff — 27 November 2026, setelah PR #299 dan UAT SDM

- PR #299 sudah merged ke `main` pada commit dokumentasi `baf90c9b54588ed842d711ee9f47608e69b047ce`. CI lulus untuk build frontend/Firebase bundle guard, instalasi NPM pelanggan, dan migrasi/API-auth/pgTAP pada Supabase lokal terisolasi.
- UAT Admin di VQE membuktikan satu alur simpan-baca SDM: pilihan jabatan katalog dan unit tersimpan pada catatan pegawai sintetis, lalu tetap muncul setelah daftar dimuat ulang. Nomor pegawai otomatis `PEG-2026-00004`. Ini satu skenario pada staging, bukan cakupan seluruh fungsi atau matriks role/tenant.
- Tidak ada konfigurasi hosting, database Production, atau data Production yang diubah.
- Gerbang Production tetap belum lulus: ledger source/Production berbeda, DDL aktual belum direkonsiliasi, tinjauan urutan promosi belum tersedia, dan bukti backup-restore Production belum diserahkan. Jangan menutup selisih ledger dengan push massal atau repair.
- Pekerjaan source diperkirakan sekitar 85% secara kasar; persentase ini bukan perhitungan fitur berbobot. Karena UAT tulis-baca lintas modul dan gerbang Production belum terbukti, sistem belum dinyatakan siap Production atau komersial.

## Pembaruan handoff — 27 November 2026, setelah PR #297 dan pemeriksaan staging

- Sumber kode resmi main berada pada commit 71582104668b66bffc6b22678c216df07076a2f7. PR #296 (perbaikan workflow CI) dan PR #297 (snapshot flag UI staging) sudah merged; pemeriksaan GitHub setelah PR #297 tidak menemukan PR terbuka.
- Pemeriksaan PR #297 lulus pada tiga job utama: frontend/Firebase bundle guard, instalasi npm pelanggan, dan migrasi/API-auth/pgTAP. Supabase Preview dilewati karena pembuatan branch preview nonaktif. PR #297 hanya mengubah dokumentasi, sehingga tidak memerlukan deployment aplikasi.
- hPanel staging memastikan project ref adalah VQE. Sebelas flag server untuk PPDB, Keuangan, Anggaran, UKS, Koperasi, Multi-Unit, HRIS, Pemesanan Fasilitas, Aset GA, Donasi/Wakaf, dan Marketplace terbaca aktif. Tidak ada konfigurasi yang diubah dan Production tidak disentuh.
- Smoke check Admin UAT membuka 11 menu tersebut tanpa pesan umum fitur/layanan tidak tersedia atau batas galat. Tahfidz menampilkan peringkat berdasarkan ayat hafalan unik. Ini bukti pemuatan dan navigasi layar; belum menguji CRUD, transaksi, unggah berkas, atau isolasi semua role/tenant. Rincian: [audit menu dan tab staging](./STAGING_MODULE_SCREEN_AUDIT_2026-11-27.md).
- Gerbang Production tetap belum lulus: ledger metadata yang terakhir dicatat memiliki 170 migrasi source dan 100 entri Production (70 belum tercatat, tiga nama kosong), tanpa rekonsiliasi DDL aktual. Bukti restore Production dan tinjauan urutan promosi juga belum tersedia. Jangan menjalankan db push massal atau migration repair untuk menutup selisih.
- Pekerjaan source masih diperkirakan sekitar 85% secara kasar; ini bukan hitungan fitur berbobot. Karena CRUD lintas modul/role/tenant dan gerbang Production belum terbukti, sistem belum dinyatakan siap Production atau komersial.

## Snapshot historis — 27 November 2026, setelah PR #294

- Source of truth berada di `main`, commit `d2d1b8c7cf14b4ce36b19d467c0d3e095cce3c25`. PR #294 memperbaiki teks yang salah pada formulir tambah/ubah Halaqah dan telah merged. Pemeriksaan GitHub mengonfirmasi **0 PR terbuka**.
- Lint dan build produksi lokal lulus. CI PR #294 lulus untuk frontend/Firebase bundle guard, instalasi npm pelanggan, dan suite migrasi, API-auth/isolasi tenant, pgTAP, penyimpanan berkas, serta backup-restore pada Supabase lokal terisolasi. Pemeriksaan Supabase Preview **dilewati**, karena pembuatan branch preview dinonaktifkan.
- UAT staging sebelum perbaikan menemukan pesan “Perubahan berhasil disimpan” tampil saat formulir Halaqah baru dibuka. Setelah merge, hPanel mengonfirmasi deployment branch `main` pada commit `d2d1b8c` berstatus **Completed / Current**. Setelah memuat ulang situs dan membuka Tahfidz → Manajemen Halaqah → Tambah Halaqah, panduan “Isi nama, pembimbing, jadwal, lokasi, dan target harian.” tampil benar. Form ditutup tanpa menyimpan.
- Audit layar staging yang tercatat di bawah membuktikan pemuatan menu dan navigasi, bukan UAT CRUD menyeluruh atau matriks role/tenant. Tab nonaktif seperti notifikasi umum, pengingat Tahfidz, dan penilaian audio AI tetap memerlukan keputusan/implementasi; daftar gap modul pada audit paritas tetap berlaku.
- Audit ledger baca-saja terakhir mencatat 170 file migrasi source; VQE cocok 170/170. PTSAS Production mencatat 100 versi, sementara 70 versi source belum tercatat dan 3 nama ledger kosong. Ini bukan perbandingan DDL. Production tidak diubah; jangan menutup selisih dengan `db push` massal.
- Gerbang tersisa: UAT simpan-baca dan akses lintas modul/role/tenant, rekonsiliasi DDL serta urutan migrasi Production, dan bukti backup-restore Production…22761 tokens truncated…/offline lulus** pada batch ini: 46 alur unit lintas Akademik, CBT, PPDB, Tahfidz, HRIS, Perpustakaan, Data Induk, Koperasi, Alumni, dan CRM; 18 validasi konfigurasi, keamanan API, migrasi, pesan, serta Finance/Dashboard; dan pemeriksaan dependensi produksi secara langsung. Kumpulan tes RBAC, TypeScript, build, dan whitespace di atas juga lulus terpisah.
- `npm run test:api-route-auth-policy` mengonfirmasi 232 route privat mewajibkan autentikasi, dengan 9 route publik eksplisit dan 3 route deny-only dalam allowlist. `npm run test:supabase-runtime-no-firebase` mengonfirmasi 191 modul graph client/server bebas paket Firebase, 26 route runtime Supabase, 26 route migrasi lama tertutup, dan kebijakan penyimpanan browser. `node scripts/test-production-dependencies.mjs` mengonfirmasi Firebase tidak terpasang dan `@supabase/supabase-js` tetap dependency runtime.
- `npm run test:ci-coverage` lulus: seluruh 83 script test pada manifest dijadwalkan di workflow CI database. Ini membuktikan cakupan workflow, bukan hasil CI terbaru pada perubahan worktree lokal.
- Supabase CLI, Docker, dan `psql` tidak tersedia pada PATH workspace saat diperiksa. Karena itu, pgTAP, tes API/Auth yang memakai database, concurrency database, serta backup/restore belum dijalankan lokal pada batch ini. Tes server yang memerlukan HTTP loopback juga tidak disertakan karena loopback workspace pernah ditolak dengan `EACCES`.
- Tidak ada koneksi baca/tulis database live, perubahan fixture, aktivasi flag, atau deployment. Progress pengembangan source tetap perkiraan **85%**; integrasi runtime, seluruh UAT, CI pada head perubahan yang sama, serta pemeriksaan migrasi dan pemulihan Production masih menjadi gerbang rilis.

## Rekonsiliasi katalog Production–staging — 30 November 2026

Pembacaan katalog langsung yang hanya mengambil metadata mengonfirmasi bahwa PTSAS Production **belum setara dengan VQE staging/source**: Production memiliki 162 tabel; seluruhnya ada di staging, yang memiliki 26 tabel tambahan. Semua tabel di kedua project mengaktifkan RLS dan FORCE RLS. Production mencatat 100 versi migration hingga `20270316000000`; staging cocok dengan 171 file source hingga `20270409000000`; 71 versi source belum tercatat di ledger Production. Katalog juga menunjukkan kolom/foreign key yang hanya ada di staging dan perubahan nullability pada Koperasi.

Temuan ini menahan klaim “sudah sepenuhnya pindah” dan deployment final. Persentase kematangan fitur/source tetap perkiraan **85%**, bukan persentase UAT atau kesiapan Production. Go-live masih menunggu rekonsiliasi DDL lengkap dan migration lineage, rehearsal serta bukti restore Production, pemeriksaan runtime deployment/flags, dan UAT terarah. Tidak ada row aplikasi dibaca dan tidak ada migration, flag, data, atau deployment yang diubah. Rincian serta daftar versi ada di [laporan rekonsiliasi katalog Production–staging](../06_DATABASE/PTSAS_PRODUCTION_SCHEMA_CATALOG_RECONCILIATION_2026-11-30.md).

## Eksekusi ulang skrip paket lokal — 30 November 2026

- Dari 83 skrip `test:*` di manifest, 72 skrip yang tidak memerlukan database live/stack Supabase lokal dijalankan pada worktree saat ini. **71 lulus.** `test:trusted-proxy-hops` tidak mencapai assertion karena workspace menolak koneksi loopback `127.0.0.1` dengan `EACCES`; jangan klasifikasikan sebagai lulus maupun sebagai kegagalan logika aplikasi.
- Sebelas skrip tidak dijalankan: `test:db`, tiga race test database, `test:api:auth-tenant`, tiga Storage/API HTTP test, `test:db:backup-restore`, `test:api:tahfidz-runtime`, dan `test:runtime-config-http`. Ini memerlukan Supabase/Docker lokal atau server loopback yang tidak tersedia/diizinkan pada sesi ini.
- Secara terpisah, `npm run test:rbac-permissions`, `npm run lint`, guard graph Firebase, pemeriksaan dependency, `npm run test:ci-coverage`, dan `npm run build` lulus. Build memberi peringatan ukuran chunk `react-pdf.browser` sekitar 1,46 MB dan anotasi komentar dependensi Zod; proses build selesai.
- Ini memperkuat bukti pengujian logika lokal, tetapi tidak membuktikan semua 430 izin melalui UI/API, perilaku tiap role/tenant pada server hidup, skema Production, Storage, atau backup/restore. Status kesiapan Production tidak dinaikkan karena gerbang integrasi itu tetap terbuka.

## Checkpoint validasi ulang dan triase migrasi — 30 November 2026

- Validasi ulang worktree lokal lulus: `npm run test:rbac-permissions`, `npm run test:api-route-auth-policy`, `npm run test:supabase-runtime-no-firebase`, `npm run lint`, dan `npm run build`. Build selesai dengan peringatan anotasi Zod dan chunk `react-pdf.browser` 1.458,94 kB. Ini adalah source lokal yang belum di-commit; belum ada CI untuk hash worktree saat ini.
- Guard runtime mengonfirmasi 191 modul graph aktif bebas paket Firebase, 26 route Supabase, dan 26 route migrasi lama tertutup. Repository masih memiliki layar/service legacy yang mengimpor Firestore; belum dihapus karena parity fitur terhadap layar pengganti belum selesai. Jadi bukti saat ini adalah runtime aktif lokal bebas Firebase, bukan seluruh pohon source tanpa referensi Firebase.
- PTSAS Production mencatat 100 migration hingga `20270316000000`; VQE staging mencatat 171 hingga `20270409000000`. Perbandingan katalog Finance baca-saja menunjukkan keenam tabel Finance yang diperiksa sama pada dua environment; RLS/FORCE RLS aktif, tidak ada policy tabel langsung, dan grant tabel yang terlihat hanya `service_role`. Katalog `finance_ledger` tidak menunjukkan akun/jurnal/debit/kredit. Hasil ini tidak membuktikan route deployment, transaksi, backup/restore, atau DDL database secara menyeluruh.
- Inventaris [triase statis 71 migration Production](../06_DATABASE/PTSAS_PRODUCTION_PENDING_MIGRATION_STATIC_TRIAGE_2026-11-30.md) mengelompokkan marker SQL agar file dengan DML/seed, `DROP`, perubahan fungsi/trigger, grant, policy, constraint, atau index mendapat review. Marker DML dapat berasal dari badan routine, sehingga daftar tersebut **bukan** urutan aman atau perintah `db push`; setiap migration masih harus dibandingkan dengan DDL aktual dan dependency.
- Pemeriksaan GitHub baca-saja masih menunjukkan PR #316, #319, dan #320 terbuka. CBT memerlukan UAT peserta, reset password memerlukan tautan baru pada preview PR, dan RBAC memerlukan simpan-baca override serta pembuktian penolakan API. UAT/browser manual tetap ditunda selama pemilik beristirahat; tidak ada PR yang diubah atau digabung.
- Status source/fitur tetap perkiraan **85%**. Kesiapan Production/Go Live belum dinyatakan selesai: 71 versi migration belum direkonsiliasi dengan DDL, backup/restore Production belum dibuktikan, UAT antarmodul belum lengkap, dan seluruh file legacy Firebase belum diparitas. Tidak ada row aplikasi, migration, flag, secret, hosting, commit, push, atau deployment yang diubah pada checkpoint ini.

## Validasi lokal lanjutan — 30 November 2026

- Pada worktree `codex/rbac-user-feature-hierarchy-20261129` (HEAD `fd949888cbb98f93c6faea1cb01f875bc9f172b0`), **45 perintah validasi lokal** selesai dengan exit code 0: 43 script pengujian/guard, lint, dan build. Script-nya: `test:supabase-runtime-no-firebase`, `test:rbac-permissions`, `test:api-route-auth-policy`, `test:document-list-filters`, `test:user-messages:security`, `test:ui-copy`, `test:cbt-participant-preview`, `test:cbt-initial-question-load`, `test:cbt-monitor`, `test:auth-recovery-redirect`, `test:ci-coverage`, `test:customer-deployment-flags`, `test:customer-compose-env`, `test:private-api-schema`, `test:master-data-no-browser-drafts`, `test:naming-series-catalog`, `test:public-ppdb-validation`, `test:dashboard-cashflow`, `test:dashboard-finance-trend`, `test:ppdb-csv-import`, `test:ppdb-onboarding-rooms`, `test:master-data-transfer-csv`, `test:master-data-student-import-plan`, `test:supabase-finance-unit-scope`, `test:finance-unit-filter`, `test:business-date`, `test:academic-portal`, `test:academic-record-pagination`, `test:academic-roster-pagination`, `test:academic-class-pagination`, `test:academic-schedule-conflicts`, `test:tahfidz-record-pagination`, `test:tahfidz-session-pagination`, `test:tahfidz-achievements`, `test:tahfidz-leaderboard`, `test:supabase-quran-catalog`, `test:hris-shift-scheduling`, `test:alumni-workflow`, `test:cooperative-legacy-import`, `test:library-assets`, `test:library-circulation-import`, `test:crm-broadcast-audience`, dan `test:guardian-student-selection`. Guard CI mengonfirmasi seluruh 83 script test package dijadwalkan dalam workflow.
- `npm run lint` (`tsc --noEmit`) dan `npm run build` lulus; build mengubah hanya artefak lokal yang diabaikan Git. Build tetap memberi peringatan chunk `react-pdf.browser` sekitar 1,46 MB dan anotasi komentar dependensi Zod. `npm run test:supabase-runtime-no-firebase` memeriksa 191 modul aktif, 26 route runtime Supabase, dan 26 route impor lama yang tertutup. Hasil ini membuktikan graph runtime lokal, bukan seluruh repository atau deployment.
- Konektor Supabase baca-saja melaporkan PTSAS Production `ptsasgdvgrbdtgyqieie` dan VQE staging `vqemuyzveuirlkvdggjd` berstatus `ACTIVE_HEALTHY`. Tidak ada baris aplikasi dibaca dan tidak ada database, Auth, feature flag, atau Storage yang diubah.
- Pemeriksa aset deployment yang dijalankan dari workspace tidak dapat me-resolve domain Hostinger staging maupun domain preview Production (`ENOTFOUND`). Ini batas DNS/jaringan workspace dan **bukan bukti** kedua situs sedang mati. Chrome menampilkan preview PR #320 yang sudah login; formulir izin hanya diamati dan tidak disimpan.
- GitHub masih menunjukkan PR #316, #319, dan #320 terbuka. UAT portal CBT peserta, reset melalui tautan baru pada preview #319, serta simpan-baca override RBAC dan penolakan API masih menunggu bukti. Perubahan izin cloud memerlukan konfirmasi tepat saat penyimpanan; operasi tersebut ditunda karena pemilik sedang beristirahat.
- Progress source/fitur tetap sekitar **85%**. UAT live lintas seluruh modul/role/tenant, CI pada hash worktree yang sama, verifikasi runtime staging/Production, dan sebagian gate pemilik database masih belum tercapai. Tidak ada commit, push, merge, migrasi, atau deployment pada sesi ini.

### Perbaikan alur jabatan HRIS — 30 November 2026

- Tombol **Tambah pegawai** sekarang memuat ulang snapshot tenant sebelum membuka formulir, sehingga pilihan jabatan terbaru dari katalog Supabase tersedia ketika formulir dibuka. Penyimpanan jabatan tetap memicu pembaruan snapshot pada halaman yang sama.
- Ditambahkan regresi yang menjalankan alur katalog jabatan sintetis → snapshot HRIS → penyimpanan pegawai, termasuk penolakan jabatan dari tenant lain. `test:hris-job-title-catalog` lulus.
- `npm run test:ci-coverage` lulus dan memastikan 84 skrip paket dijadwalkan di workflow CI; `npm run lint`, `npm run build`, dan `git diff --check` lulus. Build masih memberi peringatan ukuran chunk PDF sekitar 1,46 MB dan anotasi komentar Zod.
- Perbaikan ini hanya ada di worktree lokal. Belum ada CI pada commit kandidat atau UAT di VQE/hosting; belum ada perubahan pada database, flags, Production, PR, atau deployment. Karena staging masih perlu memverifikasi tombol dan dropdown pada build yang sama, gap UAT tetap terbuka.

### Audit paritas PPDB Supabase — 30 November 2026

- Sumber aktif PPDB sudah mencakup pendaftaran/impor, penilaian, dokumen privat, tagihan terhubung Finance, dan onboarding santri. Tes lokal `test:ppdb-csv-import`, `test:ppdb-onboarding-rooms`, dan `test:rbac-permissions` lulus.
- Audit menemukan papan jadwal wawancara dan penugasan pewawancara belum ada di UI Supabase aktif. Skema/RPC lama memiliki kolom teks `interviewer`/`interview_slot`, tetapi adapter PPDB aktif belum mengizinkan pembaruannya dan belum ada relasi staf/slot yang tervalidasi. Alur WhatsApp legacy menandai undangan terkirim saat `wa.me` dibuka; perilaku itu tidak dipindahkan.
- Pembayaran tetap berada di Finance. UI PPDB menerbitkan tagihan dan menampilkan status; audit belum menemukan pratinjau/cetak kuitansi pada layar aktif. Pertahankan satu transaksi/nomor kuitansi Finance jika tampilan PPDB kemudian dibutuhkan.
- Detail dan rekomendasi tanpa implementasi ada di [Audit Paritas Fitur PPDB Supabase](PPDB_SUPABASE_FEATURE_PARITY_AUDIT_2026-11-30.md). Tidak ada fixture, flag, database, PR, atau deployment yang diubah; UAT staging menunggu pemilik menyatakan siap.

### Rekonsiliasi residu Firebase dan unit organisasi — 30 November 2026

- Graph runtime lokal yang aktif tetap lulus guard Firebase, tetapi pencarian seluruh source menemukan 16 file dengan import Firebase SDK/Admin dan 20 file dengan referensi helper/adapter Firebase. Karena itu, source tree belum sepenuhnya Firebase-free.
- `UnitHierarchyTree.tsx` dan `UnitRegistrationForm.tsx` telah dihapus dari worktree lokal setelah dipastikan tidak memiliki pemanggil di `src`. Penghapusan ini tidak mengubah data; kesetaraan fitur hierarki organisasi juga belum terbukti. `organization_units` saat ini datar, sedangkan Gedung → Kamar adalah relasi Master Data yang berbeda.
- Layar aktif pengganti sudah tersedia untuk sebagian besar modul legacy, tetapi kesamaan nama tidak membuktikan seluruh submodul/fitur sudah setara. Inventaris residu dan batas parity diperbarui di [Audit Statis Runtime Firebase](../05_ARCHITECTURE/FIREBASE_RUNTIME_STATIC_AUDIT_2026-11-29.md); hapus file legacy tersisa setelah audit tiap fitur selesai.
- Tidak ada database, flag, staging, Production, PR, commit, push, atau deployment yang diubah. Estimasi source/fitur tetap sekitar **85%**; status ini bukan persentase UAT atau kesiapan Production.

### Revalidasi metadata Production dan staging — 30 November 2026

- Konektor baca-saja sesi ini dapat melihat PTSAS Production (`ptsasgdvgrbdtgyqieie`) dan VQE staging (`vqemuyzveuirlkvdggjd`); keduanya berstatus aktif sehat. Ledger terbaru tetap **100/171** di Production dan **171/171** di VQE/source.
- Katalog `public` menunjukkan 162 tabel Production dan 188 staging. Metadata source-to-target menemukan 26 tabel yang hanya ada di staging; pada tabel bersama juga terlihat perbedaan kolom, nullability, tiga ekspresi `CHECK`, serta satu FK Quran yang tidak ada di Production.
- Rincian versi serta drift yang dapat dilihat pada katalog, termasuk migration yang terkait, tercatat di [Rekonsiliasi skema PTSAS–VQE](../06_DATABASE/PTSAS_PRODUCTION_SCHEMA_CATALOG_RECONCILIATION_2026-11-30.md). Bukti ini mengonfirmasi Production belum setara; bukan instruksi untuk menjalankan migration massal. DDL lengkap, fungsi/trigger/index, isi policy, backup/restore, dan UAT Production tetap belum terbukti.
- Pemeriksaan hanya membaca ledger dan metadata tabel; tidak ada baris data aplikasi yang dibaca atau diubah. Tidak ada migration, flag, secret, commit, push, atau deployment yang dijalankan. Progress source/fitur tetap **sekitar 85%** dan produk belum siap Go Live.
- Guard runtime yang diulang pada worktree ini lulus: **191 modul aktif**, 26 route Supabase, 26 route migrasi lama yang ditutup, dan aturan persistensi browser tanpa penulisan `localStorage`. Bukti ini terbatas pada graph source lokal; tidak menutup 16 import Firebase pada file legacy atau memverifikasi artifact deployment.

### Revalidasi tambahan saat pemilik beristirahat — 30 November 2026

- Uji lokal terbaru lulus: `test:rbac-permissions`, `test:api-route-auth-policy`, `test:supabase-runtime-no-firebase`, `test:hris-job-title-catalog`, `test:ci-coverage`, `lint` (`tsc --noEmit`), `build`, dan `git diff --check`. Build menghasilkan artifact lokal saja; chunk `react-pdf.browser` tetap sekitar 1.46 MB dan memicu peringatan ukuran bundel. Tidak ada CI pada hash worktree ini.
- Pemeriksaan katalog fungsi Production baca-saja: keempat helper tenant/role `SECURITY DEFINER` (`current_app_role`, `current_tenant_id`, `has_module_access`, `is_tenant_admin`) masih berada pada `public` dan executable untuk `authenticated`/`service_role`, tetapi tidak untuk `anon`/`PUBLIC`; seluruhnya memakai `search_path=pg_catalog, public` dan definisi yang dibaca mengikat profil aktif ke `auth.uid()` serta tenant aktif. Pada VQE helper yang sama berada di `private`; `anon` tidak mendapat schema usage/execute, sedangkan `authenticated` mendapatnya untuk RLS.
- Pengaturan PostgREST `db_schemas` tidak dapat dibaca dari konektor database. Karena itu, tidak ada klaim bahwa schema `private` pasti dikecualikan dari HTTP API Production/staging. Tim operator perlu memeriksa daftar exposed schemas pada pengaturan API proyek saat pemilik siap.
- Advisor terbaru mempertahankan status blocker: PTSAS memiliki satu `search_path` WARN, empat authenticated `SECURITY DEFINER` WARN, dua RLS-initplan WARN, satu duplicate-index WARN, dan Auth leaked-password WARN. Source memiliki migration terkait yang belum tercatat di ledger Production; lihat [revalidasi Advisor Production/VQE](../06_DATABASE/PTSAS_PRODUCTION_READ_ONLY_ADVISOR_REVIEW_2026-11-28.md). Temuan INFO untuk RLS tanpa policy, indeks tak terpakai, dan foreign key tak berindeks perlu dinilai bersama pola akses backend, bukan dianggap sebagai celah akses langsung.
- Hasil Finance & Accounting revisi 1.1 sudah terdokumentasi sebagai assessment baca-saja untuk ditinjau. Tidak ada modul/tabel/API akuntansi baru dibuat; `finance_ledger` dan consumer-nya tetap dipertahankan. Belum ada persetujuan untuk implementasi desain GL.
- Progress source/fitur tetap sekitar **85%** dan tidak dinaikkan oleh pemeriksaan ini. Worktree masih memiliki banyak perubahan lokal belum di-commit; Production masih tertinggal 71 versi ledger dan ada drift katalog. Tidak ada permintaan tindakan manual, perubahan database/flag, commit, push, merge, atau deployment selama pemilik beristirahat.

### Validasi lokal saat menunda operasi manual — 30 November 2026

- Pemeriksaan ulang lokal lulus untuk `test:rbac-permissions`, `test:supabase-runtime-no-firebase` (191 modul runtime, 26 route Supabase, 26 route legacy ditutup), `test:master-data-transfer-csv`, `test:master-data-student-import-plan`, `test:master-data-pagination`, dan `lint` (`tsc --noEmit`). Tidak ada build/CI baru pada hash ini; hasil tersebut tidak membuktikan UAT atau perilaku deployment.
- Kebutuhan hierarki unit organisasi tetap **Unknown / Requires Verification**: dokumen paritas menempatkan registri Yayasan/unit pada Multi-Unit tetapi tidak mengatur parent-child atau pewarisan izin/data. Implementasi aktif dan tabel `organization_units` bersifat datar. Komponen Firestore lama yang pernah menampilkan parent-child tidak aman untuk dipulihkan karena `UnitHierarchyTree` membaca koleksi tanpa tenant filter; bukti rinci ada di [Audit Statis Runtime Firebase](../05_ARCHITECTURE/FIREBASE_RUNTIME_STATIC_AUDIT_2026-11-29.md).
- Tidak ada perubahan database, feature flag, staging, Production, commit, push, merge, atau deployment. Perkiraan kematangan source/fitur tetap **sekitar 85%**; Production, UAT lintas-role, dan bukti migrasi/restore masih menjadi gerbang tersendiri.

### Perbandingan fingerprint katalog live baca-saja — 30 November 2026

- Konektor Supabase baca-saja membandingkan metadata `public`/`private` PTSAS Production dan VQE staging; ledger tetap 100/171 di Production dan 171/171 di staging/source. `list_tables` menunjukkan 162 tabel Production dan 188 staging; semua tabel yang dikembalikan mengaktifkan RLS. Tidak ada baris aplikasi yang dibaca.
- Fingerprint katalog menemukan perbedaan nyata: fungsi/prosedur 244 vs 303 (7 hanya Production, 66 hanya staging, 70 signature bersama berbeda); trigger 83 vs 98 (15 hanya staging, 1 definisi berbeda); 5 policy `authenticated SELECT` bersama memiliki ekspresi SQL berbeda dan VQE memiliki 1 policy internal tambahan; constraint 1.554 vs 1.766; indeks 611 vs 725; relasi katalog 164 vs 191. Banyak constraint/indeks tambahan berada pada objek staging-only, jadi angka total bukan diff semantik per tabel bersama.
- Lima policy utama tetap memeriksa tenant/role/modul yang sama pada tingkat maksud, tetapi helper Production berada di `public` dan VQE memakai counterpart `private`; equivalence keamanan belum dibuktikan. ACL tabel bersama `ppdb_onboarding_events` juga berbeda: grant `SELECT` untuk `service_role` terlihat di VQE, tidak di Production. Perlu review route/RPC sebelum promosi.
- Detail fingerprint dan batas cakupannya ada di [rekonsiliasi katalog skema Production–staging](../06_DATABASE/PTSAS_PRODUCTION_SCHEMA_CATALOG_RECONCILIATION_2026-11-30.md). Ini metadata-only, bukan full DDL diff atau bukti restore. Tidak ada migration, perubahan akses, data, flag, commit, push, merge, atau deployment.
- Persentase source/fitur tetap **sekitar 85%**. Migration Production tidak boleh dianggap siap diterapkan hanya berdasarkan ledger; DDL penuh, compatibility, restore drill, dan UAT tetap menjadi gerbang Go Live.

### Build dan preflight lokal saat pemilik beristirahat — 30 November 2026

- `npm run build` lulus pada worktree yang sama: 3.518 modul frontend diproses dan bundle server selesai dibuat. Peringatan yang tetap ada: komentar anotasi Zod dihapus oleh bundler, dan chunk `react-pdf.browser` sekitar 1,46 MB melewati batas rekomendasi ukuran. Ini menghasilkan artifact lokal; tidak membuktikan deployment Hostinger.
- Pemeriksaan `npm run test:migration-preflight`, `npm run test:private-api-schema`, `node scripts/test-production-dependencies.mjs`, serta `npm run test:ci-coverage` lulus. Guard CI terbaru mencakup 84 skrip test di workflow. Pemeriksaan tersebut memvalidasi kontrak source dan cakupan workflow, bukan hasil eksekusi CI pada hash worktree ini.
- `git diff --check` lulus setelah validasi. Pemeriksaan asset deployment tidak dijalankan karena skrip memerlukan URL deployment eksplisit; tidak ada URL atau artifact Production yang dipilih untuk pemeriksaan ini.
- Tidak ada perubahan database, flag, fixture, PR, commit, push, merge, atau deployment. Progress source/fitur tetap **sekitar 85%**; UAT manual, rekonsiliasi DDL Production, bukti backup/restore, serta kelengkapan Firebase pada seluruh source tree masih belum tuntas.

### Pembersihan residu Firebase yang tidak terpakai — 30 November 2026

- Setelah pencarian repository memastikan tidak ada caller, worktree memensiunkan `BulkOperationsModal.tsx`, `CRUD/GenericCRUD.tsx` beserta barrel ekspornya, dan `FacilityBookingLegacy.tsx`. Untuk pemesanan fasilitas, route aktif memuat `FacilityBooking.tsx` yang membungkus `SupabaseFacilityBooking.tsx`; alur aktif menyediakan daftar fasilitas tenant, buat/ubah/batalkan, dan pemeriksaan konflik jadwal.
- Pencarian ulang menemukan **13 file dengan import langsung Firebase SDK/Admin** tersisa. Semuanya berada pada helper/service atau halaman legacy; graph aktif tetap lulus dengan 191 modul tanpa paket Firebase. Ini memperkecil residu, tetapi belum membuktikan parity semua fitur legacy dan belum membuat seluruh source tree bebas Firebase.
- Verifikasi setelah penghapusan lulus: `npm run test:supabase-runtime-no-firebase`, `npm run lint` (`tsc --noEmit`), `npm run build`, dan `git diff --check`. Build tetap memberi peringatan ukuran chunk PDF dan anotasi komentar Zod.
- Tidak ada perubahan database, feature flag, staging, Production, PR, commit, push, atau deployment. Progress source/fitur tetap **sekitar 85%**; parity halaman legacy yang tersisa, UAT manual, rekonsiliasi DDL Production, dan bukti backup/restore masih menjadi pekerjaan.

### Advisor Supabase baca-saja dan penelusuran migration — 30 November 2026

- Snapshot advisor Production yang diambil melalui konektor read-only (advisory diamati 29 November) masih menunjukkan 6 temuan security berlevel WARN dan 3 performance WARN: mutable `search_path` pada `erp4_ppdb_update_updated_at_column`; empat helper `SECURITY DEFINER` (`current_app_role`, `current_tenant_id`, `has_module_access`, `is_tenant_admin`) masih dapat dieksekusi lewat Data API; password leaked-protection Auth nonaktif; dua RLS initplan pada `user_profiles`/`profiles`; dan satu indeks duplikat pada `document_records`.
- Source yang diperiksa memiliki perbaikan: `20270209000000_harden_ppdb_trigger_search_path.sql`, `20270210000000_internalize_tenant_rls_helpers.sql`, `20270211000000_optimize_profile_rls_initplans.sql`, dan `20270227000000_remove_redundant_document_number_index.sql`. Pembacaan ledger Production mengonfirmasi keempat versi ini tidak tercatat; migration yang sama ada di VQE. Production ledger 100 versi tidak berurutan sama dengan kumpulan 171 versi VQE/source, jadi nomor versi terbaru Production saja tidak membuktikan migration perbaikan sudah diterapkan.
- Advisor VQE juga menunjukkan password leaked-protection Auth nonaktif dan satu RLS initplan pada `tahfidz_student_ayah_progress`; source perbaikannya ada di `20270404000000_tahfidz_unique_ayah_projection_indexes.sql`, yang tercatat di VQE. Peringatan Auth adalah pengaturan proyek dan perlu ditangani operator; saya tidak mengubahnya.
- Remediasi Production tidak aman dilakukan per migration hanya dari advisor/ledger: katalog PTSAS–VQE menunjukkan drift schema dan helper Production masih berbeda. Tim database perlu lebih dulu menyelesaikan rekonsiliasi DDL/urutan migration dan rehearsal restore yang sudah dicatat di laporan database. Tidak ada SQL, data, pengaturan Auth, migration, atau flag yang diubah.
- Persentase source/fitur tetap **sekitar 85%**. Security review, UAT lintas-role, source legacy Firebase, DDL Production, backup/restore, dan konfigurasi Auth tetap terpisah sebagai gate rilis.

### UAT peserta CBT dan pemeriksaan hPanel staging — 30 November 2026

- Pemilik proyek melaporkan UAT peserta CBT berhasil di browser. Pada `lightgreen-jay-425688.hostingersite.com`, akun Santri sintetis melihat ujian `UAT CBT Santri 20261129` berstatus **Selesai**, nilai **100**, dan **Lulus**. Ini membuktikan alur ujian staging menghasilkan hasil tersimpan yang dapat dibaca kembali.
- hPanel menunjukkan staging berjalan pada branch `main`, commit aplikasi `76257ba4`, status **Completed**. PR #316 masih Draft/Open; Hostinger mencatat preview PR itu pada commit `dcdd2f7`. Karena pengujian dilakukan pada staging `main`, hasil tersebut belum membuktikan perubahan autosave/timezone khusus PR #316. Gate kandidat PR tetap terbuka sampai diuji pada preview/commit yang sesuai.
- Pemeriksaan baca-saja hPanel menemukan sebelas flag server yang sebelumnya dilaporkan hilang kini tersedia dan bernilai `true`; `VITE_SUPABASE_PPDB_RUNTIME_ENABLED` juga `true`. Tidak ada nilai environment yang diubah. Flag hanya membuka jalur runtime dan bukan bukti bahwa seluruh fitur modul lulus UAT.
- Tidak ada perubahan data, Auth, Storage, flag, Production, PR, commit, push, atau deployment. Progress source/fitur tetap **sekitar 85%**; status ini bukan persentase UAT atau kesiapan Go Live. Seluruh modul masih memerlukan verifikasi per fitur/role/tenant; Production memiliki selisih 71 versi migrasi dan drift katalog, serta bukti backup/restore belum tersedia.

### Pembaruan guard source dan status sesi UAT — 30 November 2026

- Pengetatan guard `test:supabase-runtime-no-firebase` sekarang mencakup seluruh 273 berkas source. Pemeriksaan lulus tanpa paket Firebase langsung di source atau manifest; 191 modul dalam graph aktif tetap lulus memakai runtime Supabase. Tiga belas layar/helper legacy mengarah ke shim Firestore yang menolak operasi. Ini membuktikan batas dependency/runtime, bukan port parity tiap fitur legacy.
- `npm run lint` dan `npm run build` lulus pada worktree lokal. Peringatan chunk PDF sekitar 1,46 MB dan komentar anotasi Zod tetap ada; artifact belum diterbitkan.
- Regresi `test:ci-coverage`, `test:rbac-permissions`, `test:api-route-auth-policy`, `test:ui-copy`, `test:tahfidz-leaderboard`, dan `test:tahfidz-achievements` lulus. Sebanyak 61 skrip regresi lokal tambahan juga lulus untuk CBT, PPDB, Master Data, Finance, Akademik, HRIS, Tahfidz, Perpustakaan, Wali, konfigurasi deployment, dan API. Uji loopback trusted-proxy/runtime-config lulus setelah izin jaringan workspace mengatasi `EACCES`; tidak ada koneksi luar yang dibutuhkan oleh kedua uji tersebut. Guard CI mencakup semua 84 skrip test dalam workflow. Integrasi lokal dengan Supabase belum dapat dijalankan pada workspace ini: Supabase CLI, Docker, `psql`, dan `.env` tidak tersedia; pemeriksaan tersebut tetap menjadi gap bukti.
- Pembacaan MCP read-only terbaru mengonfirmasi ledger migrasi PTSAS Production tetap 100/171 dan VQE staging 171/171 cocok dengan source; tidak ada baris aplikasi dibaca dan tidak ada perubahan pada proyek. Kekurangan ledger Production dan drift DDL tetap menghalangi promosi massal.
- Sesi yang terlihat di staging utama adalah Ustadz UAT; preview PR #320 masih di halaman login ketika diperiksa. UAT role Santri pada preview PR #320 belum dapat dicatat lulus dari bukti browser yang tersedia.
- Progress kematangan source/fitur tetap **sekitar 85%**; perkiraan kesiapan handoff Go Live tetap **sekitar 60%** karena UAT lintas-role, parity modul, serta gerbang rekonsiliasi skema/migrasi, backup-restore, dan Production masih belum selesai. Kedua angka adalah indikator terpisah, bukan pengganti checklist gerbang.
- Tidak ada perubahan database, feature flag, fixture staging, Production, deployment, commit, atau push pada pembaruan ini.

### UAT Ustadz pada preview kandidat PR #320 — 30 November 2026

- Sesi PR #320 sudah terverifikasi sebagai Ustadz sintetis. Menu hanya menampilkan Tahfidz; tab Portal Wali tidak tersedia. Sembilan tab Tahfidz yang teramati dapat dibuka, dengan roster dan pilihan santri dibatasi pada satu halaqah aktif dan dua santri yang ditugaskan.
- Ringkasan membaca cakupan akun (2 santri, 1 halaqah, 1 setoran hari ini, 4 dalam 7 hari, target 1/2). Riwayat setoran sintetis Al-Fatihah 1–5 terbaca kembali; pemilih surat/ayat berisi pilihan katalog dan ayat Al-Fatihah dibatasi 1–7. Peer review pending kosong, ulasan sintetis yang telah disetujui terbaca pada riwayat, dan capaian tampil untuk dua santri.
- Form target dibuka dan dibatalkan tanpa menyimpan. Jadwal Talaqqi 25 Nov untuk santri berstatus arsip dan jadwal Munaqasyah 24 Nov masih berstatus Terjadwal pada 30 Nov. Source memakai penutupan manual melalui Selesaikan/Batalkan; belum ada transisi otomatis saat waktunya lewat. Perlu keputusan UX tentang sesi lampau dan jadwal historis santri arsip, bukan dianggap bug terkonfirmasi. Tidak ada tindakan menyelesaikan/membatalkan jadwal.
- Bukti dan sisa gerbang role tersimpan di [Matriks Cakupan UAT Role dan Akun](ROLE_BASED_UAT_COVERAGE_2026-11-30.md). UAT UI ini tidak membuktikan penolakan endpoint lintas halaqah, akses tenant lain, akun Wali, role pegawai khusus, semua modul, DDL Production, atau pemulihan backup Production.
- Tidak ada perubahan database, Auth, fixture, izin, flags, Production, deployment, PR, commit, atau push pada pemeriksaan browser ini. Fixture setoran yang tampak dibuat pada langkah UAT staging sebelumnya. Estimasi tidak dinaikkan: kematangan source/fitur tetap sekitar **85%**, handoff kesiapan Go Live sekitar **60%**, karena cakupan UAT dan gerbang Production tetap terbuka.

### UAT simpan-baca setoran dan leaderboard Tahfidz — 30 November 2026

- Pada preview PR #320 (`fe7bd84`) sebagai Ustadz UAT, satu setoran sintetis berhasil disimpan dan muncul kembali di Riwayat Setoran. Ringkasan aktivitas diperbarui dan leaderboard memeringkat dua santri menurut ayat unik yang dihafal (25 berbanding 5), bukan banyaknya catatan.
- Pemilih santri dibatasi ke halaqah yang ditugaskan; pemilih surah dan rentang ayat memakai katalog Al-Qur'an. Tidak ada error konsol yang teramati pada alur ini.
- Data sintetis tetap berada di VQE untuk skenario UAT berikutnya. Production tidak disentuh. Bukti ini belum menggantikan pengujian endpoint negatif lintas halaqah/tenant maupun UAT semua role dan modul.
- PR #320 tetap draft sampai uji simpan-baca hak akses granular oleh Admin dan uji penolakan di luar batas role/tenant selesai.

### Checkpoint verified — 9 Desember 2026 (pembaruan setelah CI)

- PR #320 tetap **open/draft**, base `main` pada `f07d362e7989b3278661c4094688fe62b6458200`. Head kode terakhir `bcf7e6472d73b4dddcae7a235f8f2f11c32295f2` menambahkan guard CI bahwa shim kompatibilitas Firebase dan layar `*Legacy` tidak masuk graph runtime. Kode aplikasi utama tidak berubah pada commit guard ini.
- CI pada head tersebut lulus **3/3 job** pada [run 48339514888](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/48339514888): build dan runtime guard Firebase, instalasi NPM pelanggan, serta replay migration/API/auth/pgTAP di Supabase lokal terisolasi. Uji mencakup Storage, isolasi tenant, tes database, dan backup/restore sintetis lokal; ini bukan bukti backup/restore PTSAS Production.
- Percobaan CI sebelumnya menemukan duplikasi deklarasi pada guard baru. Duplikasi dihapus, pola path dikoreksi, dan run pada head saat ini lulus. Tidak ada test failure yang belum ditangani pada head ini.
- Pemeriksaan lokal pada guard lulus: graph aktif memiliki 194 modul, 276 file source tidak mengimpor paket Firebase, 26 route Supabase, dan helper Firestore lama fail-closed tanpa jalur persistensi. Ini mendukung klaim runtime aktif Supabase-only; repository masih menyimpan sebagian artefak historis/legacy.
- Pemeriksaan hPanel staging hanya-baca menunjukkan `lightgreen-jay-425688.hostingersite.com` melayani branch `main`, commit `f07d362`, status **Completed / Current**. Tab **Open pull requests** tidak menampilkan preview PR #320. URL preview yang tersedia, `modular-mistyrose-heron-40.hostingersite.com`, gagal dengan `ERR_HTTP2_PROTOCOL_ERROR`; karenanya UAT pada head PR terkini belum bisa dilakukan. Tidak ada setting atau deployment yang diubah.
- Ledger baca-saja: source PR #320 dan VQE cocok 174/174 versi/nama sampai `20270412000000`; PTSAS Production mencatat 100 entri, dengan 74 versi source belum tercatat dan 3 nama ledger kosong. Ini hanya metadata, bukan bukti DDL, urutan migration, atau izin untuk menjalankan migration massal.
- PTSAS Production tidak diubah. Peninjauan baca-saja sebelumnya masih mencatat proteksi kata sandi bocor belum aktif dan satu fungsi trigger belum mematok `search_path`; rekonsiliasi DDL penuh serta bukti pemulihan Production tetap menjadi gate tim backend/database.
- Estimasi tetap **86% source/runtime** dan **62% UAT, handoff, serta cutover**. PR #320 tetap draft sampai build head dapat diuji pada preview dan UAT UI/API lintas-role pada lingkungan staging selesai.

## Status aktual dan gerbang rilis — 13 Desember 2026

Bagian ini menggantikan snapshot sebelumnya. Status diperiksa ulang pada head PR dan proyek Supabase.

### Status source dan validasi

- Satu-satunya PR terbuka adalah [PR #320](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/320), masih **Draft/Open**. Perubahan kode terakhir yang diuji berada pada commit `32f44cdda47b837d75a814a359d2738b6c94aa47`; setelahnya hanya dokumen kesiapan yang diperbarui.
- [CI terbaru, run 49073400077](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49073400077), lulus **3/3 job**: pemasangan NPM pelanggan, build/Firebase guard, serta replay migrasi dan suite API auth/tenant, pgTAP, Storage, dan restore sintetis lokal.
- Supabase Preview dilewati karena branch PR tidak ditautkan ke Supabase Branch. UAT VQE pada antarmuka PR hanya mencakup sebagian alur; UAT seluruh role, modul, fungsi, dan isolasi tenant belum lengkap.
- Pemeriksaan baca-saja memindai 274 source files. Tidak ditemukan import Firebase SDK, package Firebase, atau URL host layanan Firebase. Pemeriksaan CI menolak package Firebase di seluruh `src/`, memastikan shim/layer lama tak masuk graph runtime, dan kini juga menolak URL layanan Firebase pada source. Layar/service legacy masih menyimpan pemanggilan adapter fail-closed; itu bukan koneksi aktif dan bukan bukti bahwa seluruh fitur lama telah memiliki paritas.

### Rekonsiliasi database baca-saja

- Source memiliki 176 file migrasi. VQE memiliki **176/176** versi dan nama migrasi yang cocok persis.
- PTSAS Production memiliki 100 baris ledger sampai `20270316000000`; **76 versi source belum tercatat**, tiga entri tidak memiliki nama, dan tidak ada versi ledger ekstra.
- Katalog `public` berisi 162 tabel di Production dan 189 di VQE. RLS dan FORCE RLS aktif pada semua tabel; 27 tabel hanya ada di VQE. Ini tidak membuktikan kesetaraan DDL, policy, atau endpoint.
- PTSAS belum memiliki schema/helper privat RBAC yang sudah ada di VQE; eksekusi langsung helper Donasi oleh `service_role` juga masih berbeda dari VQE.

### Advisor Supabase baca-saja

- PTSAS: **0 critical**, 5 warning groups, 3 info groups. VQE: **0 critical**, 2 warning groups, 3 info groups.
- Source/VQE telah memperbaiki indeks duplikat `document_records` (`20270227000000_remove_redundant_document_number_index`) dan `search_path` trigger PPDB (`20270209000000_harden_ppdb_trigger_search_path`); kedua versi belum tercatat di PTSAS.
- Advisor menandai empat fungsi SECURITY DEFINER pada PTSAS karena role `authenticated` dapat memanggilnya. Definisi yang dibaca hanya mengembalikan role/tenant aktif berdasarkan `auth.uid()`, membatasi `search_path`, dan menolak `anon`. Jangan mencabut grant sebelum menguji pemanggilan RLS yang bergantung pada helper tersebut.
- Temuan lainnya mencakup leaked-password protection nonaktif, policy RLS dengan auth init-plan, tabel RLS tanpa policy, FK tanpa indeks, dan indeks belum digunakan. Tinjau dampak bersama grants, API server, volume, dan pola query; jangan mengubah massal hanya untuk menghilangkan lint.
- Di VQE, override uji sementara `tahfidz.tab.badges` telah dipastikan tidak ada; `tahfidz.field.recorded-by=false` tetap sesuai keadaan awal yang diminta. Pemeriksaan ini baca-saja.

### Sisa gerbang komersial

1. Rekonsiliasi DDL dan dependensi 76 versi source yang belum tercatat terhadap keadaan Production; ledger saja tidak cukup untuk menentukan apa yang harus diterapkan.
2. Buktikan backup Production dapat dipulihkan dan uji rencana migrasi terhadap baseline yang mewakili DDL Production. Restore sintetis CI bukan bukti restore backup Production.
3. Lengkapi UAT simpan-baca dan penolakan akses untuk role, modul, tab, tindakan, bidang, dan isolasi tenant pada build yang sama dengan kode yang akan dirilis.
4. Perbarui atau pulihkan preview Hostinger PR: komentar integrasi terakhir masih menunjukkan commit `0618053`, bukan head sekarang. UAT terhadap build terbaru belum terbukti.
5. Tinjau temuan Advisor dan pengaturan Auth Production sesuai pola akses yang dirancang.
6. Setelah gerbang skema dan UAT ditutup, siapkan rencana deployment aplikasi customer-hosted dengan konfigurasi Production dan feature flags yang telah diverifikasi.

**Estimasi saat ini:** source/runtime **86%**; staging, UAT, handoff, dan cutover **68%**. Ini perkiraan gerbang yang sudah dibuktikan, bukan klaim bahwa fitur atau Go Live selesai.

Tidak ada migrasi, perubahan data, Auth, Storage, feature flag, atau deployment Production dalam refresh ini. Rincian katalog/ledger ada di [rekonsiliasi Production/VQE](../06_DATABASE/PTSAS_PRODUCTION_MIGRATION_SOURCE_GAP_2026-12-11.md).

### Penutupan CI dan pemeriksaan ulang ledger — 13 Desember 2026

- Head dokumentasi `5624c031c63db0bfe58d9fe0849b480c1bf1132c` dibuat setelah kode terakhir yang diuji `32f44cdda47b837d75a814a359d2738b6c94aa47`; run CI [49074803149](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49074803149) lulus **3/3 job**: instalasi NPM pelanggan, build/Firebase guard, serta replay migrasi, API auth dan isolasi tenant, pgTAP, Storage, dan backup/restore sintetis lokal.
- Pembaruan dokumentasi berikutnya, commit `f3c8731dcb77ab45d3861aa0e00ed6ccc4ce1be2`, juga lulus **3/3 job** pada [run 49076232321](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49076232321); kode aplikasi tidak berubah.
- Pembacaan ledger terbaru mengonfirmasi VQE memiliki 176/176 versi/nama yang sama dengan source; PTSAS memiliki 100 versi, 76 versi source belum tercatat, tiga entri tanpa nama, dan tidak ada versi ekstra. Ini metadata saja, bukan bukti bahwa DDL aktual identik atau migrasi aman diterapkan.
- Supabase Preview dan UAT UI di preview PR belum terkonfirmasi. Helper computer-use pada sesi ini gagal dimulai dan pembacaan web publik tidak dapat menjangkau domain Hostinger; versi commit yang dilayani preview tetap belum terbukti. Tidak ada deployment atau perubahan proyek Supabase.
- Semua gerbang Production dan UAT pada bagian sebelumnya tetap terbuka. Estimasi tidak berubah: source/runtime **86%**; staging, UAT, handoff, dan cutover **68%**.

### Pemeriksaan matriks RBAC — 13 Desember 2026

- Commit kode `25d3f47f759733b4dc1af6f74ed7f5544d158985` memperluas `test:rbac-permissions`: seluruh izin diuji terhadap tujuh role, termasuk batas izin role, grant palsu di luar role, ketergantungan izin pada modul induk, override per akun, dan larangan override SuperAdmin.
- CI run [49078906330](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49078906330) lulus **3/3 job**. Log job frontend memastikan skrip matriks RBAC berjalan; typecheck, build/Firebase guard, instalasi NPM, replay migrasi, tes API/tenant, Storage, pgTAP, dan backup/restore lokal sintetis juga lulus.
- Perubahan ini menambah pengujian dan tidak mengubah perilaku aplikasi, schema, atau data cloud. Runtime aktif tetap terverifikasi bebas Firebase oleh guard CI; klaim ini tidak berarti semua artefak historis Firebase telah dihapus.
- PR #320 tetap open/draft. UAT antarmuka menyeluruh, verifikasi preview pada commit yang sama, rekonsiliasi DDL Production, dan pemulihan backup Production masih belum dibuktikan. Tidak ada perubahan Production.
- Estimasi tidak berubah: source/runtime **86%**; staging, UAT, handoff, dan cutover **68%**.


## Revalidasi head PR, CI, dan preview — 13 Desember 2026

- Head PR #320 adalah `8575ecd208157b481372efc3a510ca3d11fa5de1`; commit ini hanya memperbarui matriks UAT jabatan SDM. Perubahan kode aplikasi terakhir tetap berada pada commit terdahulu yang sudah diuji.
- CI run [49101762823](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49101762823) lulus **3/3 job**: build dan guard Firebase, instalasi dependensi untuk lingkungan pelanggan, serta replay migrasi/API auth/pgTAP. Job database juga lulus `Verify HRIS job title catalog handoff to employee form`.
- Pemeriksaan Supabase Preview berstatus **skipped** karena branch belum ditautkan ke Supabase Branch; ini bukan tes yang lulus.
- Komentar Hostinger pada PR masih menunjukkan preview `modular-mistyrose-heron-40.hostingersite.com` menyajikan commit `0618053` (6 Desember), bukan head PR. Pemeriksaan browser otomatis tidak berhasil dijalankan pada sesi ini, sehingga tampilan head terbaru belum terverifikasi.
- PR #320 tetap open/draft. Satu-satunya PR yang masih terbuka. Tidak ada perubahan database, feature flag, Auth, Storage, atau deployment Production.
- Estimasi tetap: source/runtime **86%**; staging, UAT, handoff, dan cutover **68%**. Gerbang UAT build terbaru dan rekonsiliasi DDL/dependensi serta pemulihan Production belum tertutup.


### Pemeriksaan lanjutan lokal dan staging — 13 Desember 2026

- Sebelum catatan ini, head PR #320 adalah `6d2cf553edea951ad607290fed1a20c223e73c87`. CI [run 49103450366](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49103450366) lulus **3/3 job**. Job frontend menyelesaikan typecheck/build dan seluruh pemeriksaan CI yang dijadwalkan; job database menyelesaikan replay migration pada baseline historis, pgTAP, isolasi tenant, Storage, konkurensi, dan backup/restore lokal sintetis. Uji pemulihan lokal ini bukan bukti pemulihan backup PTSAS.
- Pemeriksaan lokal pada checkout yang sama lulus: `npm run lint`, `npm run build`, `test:ci-coverage` (87 skrip tercakup), tes RBAC, PPDB CSV dan kelayakan ruang onboarding, HRIS jabatan, auth recovery, route auth, helper schema privat, migration preflight, pemilihan anak Wali, customer flags, pemeriksaan runtime Supabase-only, dan salinan UI.
- Build lokal berhasil tetapi memberi peringatan ukuran chunk PDF sekitar 1,46 MB. Perlu ditinjau sebagai optimasi performa; tidak menggagalkan build.
- Pemeriksaan metadata baca-saja pada VQE mengonfirmasi ledger **176 versi**, maksimum `20270414000000`, tanpa nama kosong. Tabel `candidates` mengaktifkan RLS dan FORCE RLS. Penjadwalan PPDB masih hanya punya `interviewer`/`interview_slot` bertipe teks dan `interview_notified`; belum ada kolom waktu atau foreign key ke `hris_employees`. Tidak ada baris aplikasi yang dibaca.
- Tidak ada perubahan data, schema, Auth, Storage, feature flag, atau deployment pada VQE maupun PTSAS. Hostinger PR preview masih belum bisa diverifikasi pada head PR; percobaan browser gagal di tingkat runtime computer-use. UAT UI head saat ini tetap terbuka.
- PR #320 tetap **open/draft**. Estimasi tidak berubah: source/runtime **86%**; staging, UAT, handoff, dan cutover **68%**.


### Revalidasi ledger dan race test — 13 Desember 2026 (terbaru)

- Source dan VQE staging kini sama-sama memiliki **177 migrasi**; pasangan `version/name` VQE cocok **177/177** dengan source. PTSAS Production masih memiliki **100 entri** sampai `20270316000000`; **77 versi source belum tercatat berdasarkan versi**, tidak ada versi ekstra, dan tiga entri tidak memiliki nama (`20261205000000`, `20261206000000`, `20270118000000`). Ini pembacaan metadata ledger saja, bukan bukti DDL lengkap atau urutan aman untuk dijalankan.
- CI [run 49130185609](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49130185609) lulus **3/3 job** pada head `0621acfdeb94750e0edfc982ecdc9742e96a4bf9`. Job database mereplay source pada stack Supabase lokal sintetis berbasis baseline historis Production, menjalankan 84 file pgTAP dengan 2.229 assertion, uji API/isolasi tenant, Storage, konkurensi, dan backup/restore lokal sintetis.
- Tes konkurensi baru membuktikan dua calon dengan waktu wawancara tumpang-tindih untuk pewawancara yang sama menghasilkan tepat satu jadwal tersimpan, satu penolakan bentrok, dan satu event audit; cleanup fixture tenant serta seri penomoran berjalan sampai tuntas.
- Pemeriksaan PR terbaru tetap menemukan preview Hostinger menyajikan commit lama `0618053`, bukan head PR #320. Karena itu UI pada build terkini belum terverifikasi. Job uji lokal dan CI bukan pengganti UAT peran/modul pada deployment terbaru.
- PR #320 tetap **open/draft**. Rekonsiliasi DDL/dependensi PTSAS, bukti pemulihan backup Production, UAT antarmuka pada head yang sama, dan rencana deploy Production masih terbuka. Run CI menggunakan database lokal sintetis; tidak ada migrasi, data, flag, Auth, Storage, atau deployment Production yang diubah.
- Estimasi tetap: source/runtime **86%**; staging, UAT, handoff, dan cutover **68%**. Persentase belum dinaikkan karena gerbang staging UI dan Production belum tertutup.


## Rekonsiliasi katalog Production–staging terkini — 13 Desember 2026

- Audit SELECT-only pada katalog public menemukan 162 tabel PTSAS dan 191 di VQE; RLS dan FORCE RLS aktif di semua tabel pada kedua proyek. Tidak ada record isi tabel aplikasi yang dibaca atau diubah.
- Selisih struktural masih material: 29 tabel hanya di VQE; 265 kolom hanya di VQE dan satu kolom bersama berbeda nullability; 237 constraint, 129 indeks, dan 16 trigger hanya di VQE. Ada pula objek Production-only dan definisi policy, trigger, constraint, fungsi, serta privilege yang berbeda.
- Dari 244 signature fungsi PTSAS, 7 tidak ada di VQE dan 87 signature bersama berbeda pada fingerprint definisi/config/akses; ada 65 signature VQE-only. Empat helper SECURITY DEFINER Production masih dapat dieksekusi authenticated dan memerlukan penelusuran dependensi sebelum perubahan. Satu selisih hak tabel: service_role SELECT pada `ppdb_onboarding_events` hanya ditemukan di VQE.
- Ledger terkini: source dan VQE **177/177** versi/nama cocok. PTSAS mencatat 100 versi; **77 versi source belum ada** dan tiga baris ledger tidak mengembalikan nama.
- Ini katalog baca-saja, bukan rehearsal migration atau bukti backup/restore. Jangan jalankan migrasi massal atau memindahkan objek VQE ke PTSAS sampai setiap dependency, data compatibility, policy, dan consumer ditinjau serta backup Production berhasil dipulihkan pada salinan representatif.
- Rincian dan metode ada di [rekonsiliasi katalog PTSAS–VQE 13 Desember](../06_DATABASE/PTSAS_PRODUCTION_VQE_CATALOG_DIFF_2026-12-13.md). Tidak ada perubahan pada schema, data, flags, Auth, Storage, atau deployment Production.
- PR #320 tetap open/draft. Preview Hostinger untuk head terbaru tidak dapat dijangkau melalui pemeriksaan web; UAT pada commit terbaru belum terverifikasi. Estimasi tetap source/runtime **86%**; staging, UAT, handoff, dan cutover **68%**.


### Pembaruan Supabase Advisor — 13 Desember 2026

- PTSAS Advisor baca-saja masih menandai search_path trigger PPDB, empat SECURITY DEFINER helper yang bisa dipanggil authenticated, dua policy RLS yang mengevaluasi fungsi auth per baris, satu indeks duplikat, dan proteksi kata sandi bocor nonaktif. VQE telah memperbaiki trigger dan indeks melalui migration source yang belum tercatat di PTSAS; proteksi kata sandi bocor nonaktif di kedua environment.
- Koreksi audit 14 Desember: `authenticated` memang memiliki SELECT pada lima tabel ber-policy (`candidate_documents`, `candidates`, `profiles`, `tenants`, `user_profiles`) di PTSAS dan VQE; `anon` tidak memiliki SELECT. Semua tabel tetap RLS/FORCE RLS. Tabel tanpa policy tidak dapat dibaca role API browser, tetapi `service_role` memiliki SELECT pada 157/162 tabel PTSAS dan 184/191 tabel VQE dan melewati RLS; route backend tetap wajib membatasi tenant/aktor. Catatan sebelumnya yang menyebut tidak ada privilege `authenticated` langsung terlalu luas.
- Rincian dan batas temuannya ada di [laporan katalog dan Advisor](../06_DATABASE/PTSAS_PRODUCTION_VQE_CATALOG_DIFF_2026-12-13.md). Tidak ada perubahan konfigurasi Auth, schema, privilege, index, data, atau hosting.

### Verifikasi preview staging Hostinger — 14 Desember 2026

- Endpoint publik `lightgreen-jay-425688.hostingersite.com/health/live` mengembalikan HTTP 200. `/runtime-config.json` juga merespons HTTP 200 dan menunjuk ke proyek VQE; pemeriksaan hanya membaca URL publik dan flag klien yang memang diizinkan untuk dikirim ke browser, bukan key, secret, atau data pengguna.
- Respons runtime memuat 18 flag klien yang semuanya aktif. Source head PR mendeklarasikan 19 flag klien; `VITE_SUPABASE_PPDB_INTERVIEW_SCHEDULE_ENABLED` tidak muncul pada respons. Layanan belum menyajikan runtime-config dari source head saat ini.
- Build lokal bersih pada head PR `4143ddfed803ea0b518a372f2c457a36c476504d` memakai asset entry `/assets/index-Cj-vG_df.js`, sedangkan root preview memakai `/assets/index-BkR59Stu.js`. Hash berbeda, jadi build yang dilayani bukan build PR yang diuji lokal.
- Pemeriksaan graph aset preview lulus: 105 aset same-origin dimuat dengan tipe JavaScript yang benar. Ini memastikan aset lama dapat dimuat, bukan bahwa versinya sama dengan PR.
- UAT UI untuk head PR terbaru belum terverifikasi. Preview PR #320 sendiri tidak dapat dijangkau dari pemeriksaan jaringan. Tim deployment perlu menerbitkan build head PR yang disepakati ke preview staging, lalu memverifikasi ulang asset hash dan konfigurasi runtime sebelum UAT. Flag server-only tidak diekspos di endpoint publik dan belum diverifikasi lewat Hostinger.
- Pemeriksaan ini baca-saja. Tidak ada perubahan pada VQE, PTSAS, Auth, Storage, data, feature flags, atau hosting.
