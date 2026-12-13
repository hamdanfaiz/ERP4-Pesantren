Warning: truncated output (original token count: 22579)
Total output lines: 466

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
- Gerbang Production tetap terbuka: selisih ledger metadata yang tercatat sebelumnya belum menjelaskan D…8579 tokens truncated…, pengaturan Auth, migration, atau flag yang diubah.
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

### Revalidasi ledger dan katalog Supabase — 14 Desember 2026

- Pembacaan baca-saja terbaru pada source PR #320 `c1124028` mengonfirmasi VQE cocok **177/177** pasangan versi/nama migration. PTSAS mencatat 100 versi; **77** versi source belum tercatat, termasuk 49 versi pada/sebelum high-water Production `20270316000000`; tiga baris Production tidak mengembalikan nama.
- Katalog `public` mencatat 191 tabel VQE dan 162 PTSAS. Query katalog mengonfirmasi RLS dan FORCE RLS aktif pada seluruh tabel kedua proyek. Ada **29 tabel VQE-only**, tanpa tabel Production-only, serta **10 tabel bersama** dengan perbedaan kolom atau batas nilai. Yang memengaruhi perilaku meliputi batas role `Pegawai`, nullable `cost_price`, `opening_balance` pada ledger Koperasi, dan nilai baseline pada riwayat kamar.
- Advisor baca-saja menemukan 2 warning di VQE dan 5 di PTSAS. PTSAS masih memiliki empat helper `SECURITY DEFINER` yang callable oleh `authenticated`, satu duplicate index, satu trigger PPDB dengan `search_path` mutable, dua init-plan RLS, serta leaked-password protection yang nonaktif. VQE memiliki satu init-plan dan pengaturan Auth leaked-password protection yang sama-sama perlu ditinjau.
- Snapshot skema dan ledger tidak memeriksa data untuk kompatibilitas atau membuktikan pemulihan backup. Dengan 49 gap migration sebelum/sama dengan high-water, urutan Production tidak dapat dianggap sebagai ekor linear. Tidak ada perubahan Production.
- Rincian baru dan tabel yang berbeda disimpan dalam [snapshot baca-saja PTSAS–VQE 14 Desember](../06_DATABASE/PTSAS_PRODUCTION_VQE_READ_ONLY_SNAPSHOT_2026-12-14.md). Rehearsal migration pada backup Production yang berhasil dipulihkan dan UAT pada build Hostinger PR terbaru masih menjadi gerbang.

### Checkpoint validasi — 14 Desember 2026 (PR #320)

- Head PR #320 saat validasi: `28199814e7d39da1feb97bb720fbb3537d29f69f`. CI run [49151022312](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49151022312) selesai dengan **3/3 job lulus**: build/guard runtime Firebase, migration/API auth/pgTAP, dan instalasi NPM pelanggan. PR #320 tetap open dan Draft.
- Pembacaan metadata Supabase baca-saja: VQE `vqemuyzveuirlkvdggjd` memiliki 177 migration dan 191 tabel public; PTSAS `ptsasgdvgrbdtgyqieie` memiliki 100 migration dan 162 tabel public. Semua tabel pada kedua katalog dilaporkan mengaktifkan RLS. PTSAS belum mencatat 77 versi source; 49 versi itu berada sebelum atau pada high-water `20270316000000`. Tidak ada data baris aplikasi, migration, Auth, Storage, flag, atau konfigurasi Production yang diubah.
- Supabase Advisor saat pembacaan ini melaporkan **0 temuan kritis** pada kedua proyek; warning berjumlah 2 kelompok di VQE dan 5 di PTSAS. Warning PTSAS dan rincian katalog tetap mengikuti snapshot baca-saja 14 Desember; hasil ini bukan bukti DDL Production sama dengan source.
- Uji lokal yang berhasil pada checkout ini: konfigurasi flag deployment pelanggan, Compose, alur judul jabatan HRIS, leaderboard Tahfidz, target Tahfidz massal, dan katalog Naming Series. Sebagian uji lain belum dapat dimulai karena instalasi dependency lokal tidak lengkap (antara lain `tsx`, `typescript`, `dotenv`) atau artefak build `dist/server.cjs` belum tersedia; ini bukan kegagalan assertion aplikasi. CI head yang sama lulus seluruh tiga job.
- Catatan Hostinger terbaru yang tersedia untuk preview PR masih menyebut commit `0618053` pada 6 Desember. Build head PR terbaru belum dapat diverifikasi melalui preview, sehingga UAT antarmuka penuh belum selesai. Guard CI membuktikan graph runtime aktif tidak memakai Firebase; source masih memuat residu referensi legacy/importer, sehingga jumlah kemunculan teks Firebase di seluruh repo belum nol.
- Persentase belum berubah: source/runtime **86%**; staging/UAT/handoff/cutover **68%**. Angka tidak dinaikkan karena CI dan pembacaan metadata tidak menutup gerbang UAT build terbaru atau rekonsiliasi/restore Production.

**Langkah berikutnya:** lanjutkan audit source dan validasi lokal yang tidak membutuhkan akun operator; untuk menutup UAT perlu preview staging yang menyajikan head PR terbaru dan sesi role uji. Cutover PTSAS menunggu rehearsal pada backup Production yang berhasil dipulihkan, rekonsiliasi DDL/dependency 77 versi, dan rencana urutan yang terverifikasi. Jangan menerapkan `db push` linear atau menyamakan ledger hanya untuk menutup gap.


## Audit paritas PPDB dan Keuangan — 14 Desember 2026

Audit source membedakan kemampuan runtime Supabase, kemampuan prototipe lama, dan gap yang perlu validasi proses. Matriks bukti dan rekomendasi ada di [FEATURE_PARITY_REVIEW_PPDB_FINANCE_2026-12-14.md](FEATURE_PARITY_REVIEW_PPDB_FINANCE_2026-12-14.md). Ringkasan: alur transaksi utama PPDB dan Keuangan sudah tersedia; beberapa alat lama PPDB (operasi massal, promosi/kuota otomatis, sinkronisasi CBT, cetak/notifikasi) belum memiliki padanan Supabase; laporan keuangan berada di Keuangan & Anggaran; analisis arus kas multi-periode dan self-service dompet oleh Wali/Santri belum terverifikasi. Komposisi persentase statis dan e-wallet yang memang dinyatakan belum aktif pada layar lama tidak diperlakukan sebagai fitur siap pakai.

Tidak ada perubahan database atau Production. CI head sebelumnya sukses. Uji lokal CSV, onboarding dan Firebase runtime guard lulus; sebagian uji/build lain masih terhalang dependency lokal yang tidak lengkap. PR #320 tetap Draft sampai UAT preview head dan gerbang rekonsiliasi/pemulihan Production selesai.

### Revalidasi setelah guard artefak masuk CI — 14 Desember 2026

- Head PR #320 `9243e2d9a11c64de7742e07d55b45c8704b69246` tetap open/Draft. GitHub Actions run [49170521835](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49170521835) lulus **3/3 job**; job frontend menjalankan build dan pemindaian artefak JavaScript hasil build untuk paket SDK serta endpoint Firebase.
- Pemeriksaan source/runtime lokal dan guard artefak pada 107 berkas JavaScript hasil build lulus. Ini membuktikan runtime aktif dan output build tidak membawa koneksi SDK/endpoint Firebase yang dipindai; kode importer/label arsip historis yang tidak masuk graph runtime masih ada.
- Pembacaan Supabase read-only terbaru: VQE **177/177** migration source cocok; PTSAS memiliki **100** versi dan **77** versi source belum tercatat. Tidak ada schema, data, Auth, Storage, flag, atau deployment cloud yang diubah.
- Server lokal dapat mulai dengan env VQE, tetapi sandbox menolak probe HTTP loopback; preview Hostinger tidak dapat dibuka lewat konektor web. Karena itu health check lokal, runtime-config, dan UAT browser pada head PR belum terverifikasi.
- Rekonsiliasi 77 migration Production, urutan versi yang tidak linear, rehearsal dengan backup PTSAS yang berhasil dipulihkan, dan UAT head terbaru tetap menghalangi cutover. Tidak ada `db push` ke PTSAS.

**Progress tidak berubah:** source/runtime **86%**; staging, UAT, handoff, dan cutover **68%**.
