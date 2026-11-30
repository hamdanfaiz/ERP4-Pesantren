## Revalidasi progress — 30 November 2026

### Estimasi kemajuan yang dapat dipertanggungjawabkan

- **Sekitar 60% menuju handoff Go Live**, dihitung sebagai indikator kerja berbobot (pengembangan source/runtime 50%, UAT lintas modul/role 25%, kesiapan cutover Production 25%). Komponen saat ini diperkirakan **85%**, **40%**, dan **30%**; ini bukan klaim bahwa 60% fitur individual sudah selesai.
- Estimasi keseluruhan sebelumnya 65% diturunkan setelah pemeriksaan ulang menemukan ledger PTSAS hanya memuat 100 dari 171 versi source dan belum ada bukti DDL/backup-restore Production. UAT Ustadz pada preview PR #320 kini sudah dilakukan; ringkasan hasil dan keterbatasannya tercatat di addendum UAT Ustadz paling bawah. Cakupan UAT/API lintas role masih parsial. Tidak ada perubahan Production.

### Bukti baru pada source, CI, dan Supabase

- Verifikasi lokal pada worktree saat ini lulus: `test:supabase-runtime-no-firebase`, `test:rbac-permissions`, `test:api-route-auth-policy`, `test:private-api-schema`, `test:hris-job-title-catalog`, `test:auth-recovery-redirect`, `test:ui-copy`, `test:customer-deployment-flags`, `test:ci-coverage`, tes leaderboard/paginasi/katalog Tahfidz, filter dokumen, portal akademik, pesan pengguna, `lint`, `build`, dan `git diff --check`. Runtime guard memeriksa 191 modul dari entry frontend/server; tidak menemukan impor paket Firebase dalam 273 file `src` maupun dependency Firebase, dan mengonfirmasi 26 route Supabase serta route migrasi lama yang ditutup. Build masih memberi peringatan chunk PDF sekitar 1,46 MB dan anotasi komentar dependency Zod.
- Batas klaim Firebase: sejumlah layar/helper legacy masih mengandung logika dan nama Firestore serta mengacu ke adapter lokal yang dinonaktifkan. Graph runtime dan bundle yang diuji tidak memuat Firebase; kode historis yang tidak aktif belum seluruhnya dihapus dari repository. Jadi runtime aktif bebas paket Firebase, sementara penghapusan semua jejak kode lama belum selesai.
- GitHub saat pemeriksaan hanya menemukan dua PR terbuka: [#320](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/320) masih draft dan [#319](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/319) bukan draft. CI ketiganya lulus pada head PR #320 (`85a7364`, run `46327002442`) dan PR #319 (`28271da`, run `46328101223`): build/Firebase bundle guard, instalasi npm pelanggan, serta migrasi/API auth/pgTAP. UAT reset-link baru PR #319 belum dibuktikan di preview. CI backup-restore memakai database lokal terisolasi, bukan backup Production.
- VQE staging: pemeriksaan baca-saja menemukan 171/171 versi source cocok. UAT Ustadz pada preview PR #320 membatasi daftar pada 2 santri di 1 Halaqah; tab Portal Wali tidak ditampilkan. Ringkasan, target, riwayat setoran, katalog surat/ayat, pencapaian, dan ulasan disetujui dapat dibaca. Sesi Talaqqi/Munaqasyah bertanggal lampau masih berstatus `Terjadwal`; source memakai penutupan manual, sehingga perlu keputusan UX/status tetapi belum terbukti sebagai bug. Uji request negatif langsung lintas halaqah/tenant dan tampilan ulasan disetujui dari sisi Santri belum terverifikasi.
- PTSAS Production: pemeriksaan baca-saja terbaru menemukan 100 entri ledger sampai `20270316000000`, 71 versi source yang tidak ada di ledger, tiga versi tanpa nama, serta tidak ada versi asing atau nama berbeda pada entri bernama. Metadata ledger tidak membuktikan DDL aktual setara atau aman dijalankan ulang.
- Supabase Advisor baca-saja 30 November: Production masih memberi WARN untuk `search_path` fungsi yang mutable, empat helper `SECURITY DEFINER` yang dapat dieksekusi `authenticated`, perlindungan kata sandi bocor yang belum aktif, dua policy RLS initplan, dan indeks duplikat. VQE juga belum mengaktifkan perlindungan kata sandi bocor dan memiliki satu peringatan initplan. Health Advisor kedua proyek kosong; temuan INFO indeks/FK tidak diubah otomatis.
- Worktree lokal branch `codex/rbac-user-feature-hierarchy-20261129` memiliki 83 jalur berubah/tidak terlacak dan tidak ada `.env`, Docker, Supabase CLI, atau `psql` pada checkout ini. Perubahan dipertahankan; tidak ada commit, push, merge, migrasi, atau deployment.

### Gerbang berikutnya

1. Lengkapi uji negatif endpoint lintas halaqah/tenant untuk Ustadz dan verifikasi tampilan ulasan yang disetujui pada akun Santri; tentukan perilaku sesi lampau/riwayat santri arsip.
2. Rekonsiliasi perubahan lokal yang belum di-commit dengan PR #320. UAT Admin simpan-baca satu izin tab sudah tercatat pada audit RBAC; tes API langsung serta cakupan banyak role/tenant tetap belum lengkap. PR masih draft.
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
- Gerbang tersisa: UAT simpan-baca dan akses lintas modul/role/tenant, rekonsiliasi DDL serta urutan migrasi Production, dan bukti backup-restore Production. Deployment staging untuk commit saat ini telah dikonfirmasi; deployment berikutnya tetap perlu diverifikasi setelah perubahan. Bagian database Production memerlukan tinjauan pemilik/tim database; sampai terverifikasi, sistem **belum dinyatakan siap Production atau komersial**.
- Perkiraan pekerjaan source masih sekitar 85% secara kasar; ini bukan persentase fitur berbobot dan tidak mencakup gerbang Production yang belum dibuktikan.

Rincian pemeriksaan layar dan cakupannya: [audit menu dan tab staging](./STAGING_MODULE_SCREEN_AUDIT_2026-11-27.md).

---

## Pembaruan handoff — 27 November 2026, setelah PR #290 dan audit ledger

- Source `main` saat ini berada pada commit `a9e682a2dd20bbceaa17e3a9ca682afe98c39dfb`; PR #289 (perbaikan pesan audit Asrama) dan PR #290 (checkpoint pasca-merge) telah di-merge. CI pasca-merge PR #289, termasuk Supabase Preview, selesai sukses. Deployment aplikasi staging Hostinger telah ditandai **Completed / Current** pada commit aplikasi `2da76d8`; PR #290 hanya mengubah dokumentasi.
- Pencarian GitHub terbaru mengembalikan nol PR terbuka. Clone lokal telah diselaraskan ke `main` pada `a9e682a` dan bersih sebelum pembaruan dokumen ini.
- Pembacaan hPanel staging secara baca-saja menemukan 11 flag runtime server modul yang diperiksa bernilai aktif dan flag UI `VITE_SUPABASE_PPDB_RUNTIME_ENABLED` aktif. Source hanya memerlukan flag `VITE_` tambahan untuk UI PPDB pada kelompok yang diperiksa; modul lain menggunakan gate server. Tidak ada environment variable yang diubah.
- Audit ledger terbaru dihitung terhadap 170 file source pada commit `a9e682a`: VQE cocok 170/170; PTSAS Production memiliki 100 entri, 97 pasangan versi/nama cocok, 70 source version belum tercatat, tiga nama ledger kosong, dan tidak ada versi ekstra atau nama nonkosong yang berbeda. Rincian lengkap: [rekonsiliasi ledger 27 November](../06_DATABASE/ENVIRONMENT_MIGRATION_PARITY_2026-11-27.md). Pemeriksaan ini tidak membaca DDL atau data aplikasi dan tidak mengubah database.
- UAT Admin staging pada PR #289 mengonfirmasi halaman Asrama dan alur simpan-baca satu audit sintetis. Ini bukan UAT semua modul/role/tenant. CI Supabase lokal juga bukan bukti restore Production.
- Gate sebelum menyebut produk selesai: rekonsiliasi DDL aktual terhadap source, tinjauan urutan promosi, dan bukti backup/restore oleh pemilik Production; dilanjutkan UAT modul/role/tenant serta alur tulis-baca. Jangan menutup gap ledger dengan `db push` massal.
- Perkiraan pekerjaan source terakhir sekitar 85% tetap perkiraan kasar, bukan persentase berbobot dan bukan kesiapan Production/komersial.

---

## Pembaruan handoff — 27 November 2026, setelah PR #287

- Sumber kode resmi tetap branch `main` pada commit `9e1b688aaeb8a95b4a63cdae8ef3277e91419691`. PR #287 sudah di-squash-merge dan ditutup. CI run [#45951479988](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/45951479988) lulus untuk build/runtime guard, instalasi npm bagi environment pelanggan, dan suite migrasi/API/pgTAP pada Supabase lokal terisolasi. PR memperbaiki pemuatan nama santri yang diarsipkan pada riwayat Tahfidz dengan lookup yang tetap dibatasi tenant dan ID pada record; layar memberi label “Diarsipkan”.
- Pencarian pull request repository pada 27 November mengembalikan nol PR terbuka.
- UAT baca UKS di VQE staging setelah Admin masuk berhasil memuat ringkasan, tab, daftar santri, dan formulir kunjungan. Tidak ada galat console baru dan tidak ada data yang disimpan. Ini hanya membuktikan layar UKS termuat pada sesi tersebut, bukan seluruh alur UKS.
- Audit metadata migrasi: repo dan VQE memiliki 170 versi yang sama. PTSAS Production memiliki 100 entri; 70 versi source belum tercatat, 3 entri ledger tidak memiliki nama, dan tidak ditemukan versi tambahan yang hanya ada di Production. Ini hanya perbandingan metadata ledger, bukan bukti DDL Production sama atau berbeda. Tidak ada perubahan Production.
- hPanel mengonfirmasi deployment Hostinger staging berstatus **Completed / Current** pada branch `main`, commit `9e1b688`. Build memuat chunk PPDB `SupabasePpdbManager-BtsOS9-d.js`. Tab preview yang belum dimuat ulang masih merujuk bundle lama dan gagal membuka PPDB; setelah reload, bundle `index-QDGIiid8.js` berhasil membuka modul dengan keadaan kosong tanpa galat baru. Tidak ada data yang ditulis dan Production tidak disentuh. Merge tetap berbeda dari bukti deployment: keduanya sekarang telah diperiksa terpisah.
- Gerbang Production tetap: rekonsiliasi DDL/ledger per migrasi, tinjauan urutan promosi, dan bukti backup serta restore Production oleh pemilik database. Jangan menjalankan `db push` massal untuk menutup selisih 70 versi.
- Perkiraan pengembangan yang disampaikan kepada pemilik adalah sekitar 85%; ini estimasi kasar pekerjaan source, bukan hasil perhitungan fitur berbobot atau status siap Production/komersial.

---

## Snapshot historis — 27 November 2026, setelah PR #283

- PR #283, perapian pesan UKS dan terjemahan status stok, telah di-squash-merge ke `main` pada commit `8dc2f59cdce3329d82a5daa91d4598704cc295ce`. CI lulus untuk pemeriksaan build, instalasi npm, API, dan pgTAP; pemeriksaan Supabase Preview dilewati karena branch database otomatis dinonaktifkan. Perubahan ini tidak mengubah skema.
- Hostinger staging `lightgreen-jay-425688.hostingersite.com` menampilkan deployment branch `main`, commit `8dc2f59`, dengan status **Completed / Current**.
- UAT setelah deployment belum lulus: Dasbor sempat tampil saat Admin UAT aktif, tetapi indikator masih berstatus memuat. Membuka Data Alumni dua kali menampilkan “Modul Data Alumni belum dapat ditampilkan”; tombol **Coba lagi** tidak memulihkan tampilan. Pemeriksaan sebelumnya juga mendapati kegagalan saat membuka UKS. Setelah **Muat ulang aplikasi**, browser kembali ke halaman publik dan sesi Admin tidak lagi aktif.
- Pembacaan log browser tidak menghasilkan rincian error, jadi penyebabnya belum terkonfirmasi. Perubahan label UKS dari PR #283 belum dapat diverifikasi secara visual setelah deployment. Tidak ada data yang dibuat atau diubah saat pemeriksaan.
- Langkah berikutnya: setelah sesi Admin staging dibuka kembali, periksa UKS dan Data Alumni; bila error berulang, tim teknis perlu menangkap stack trace/log server yang sesuai untuk mengidentifikasi penyebab sebelum UAT dinyatakan lulus.
- PTSAS Production tidak disentuh. Rekonsiliasi DDL dan urutan migrasi serta bukti pemulihan Production tetap menjadi gerbang terpisah untuk tim backend.

## Status handoff terbaru — 27 November 2026, setelah PR #281

Sumber kode resmi tetap branch `main` di [hamdanfaiz/ERP4-Pesantren](https://github.com/hamdanfaiz/ERP4-Pesantren). PR #281, **Tracer Study Alumni dengan persetujuan eksplisit**, sudah merged pada commit `e1454ca5bc9bb192612a3ad067daaa36ecd5070f`. CI PR #281, run [#45935767719](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/45935767719), selesai sukses. Pemeriksaan GitHub setelah merge tidak menemukan PR terbuka.

**VQE staging:** migration `20270408000000_alumni_tracer_study` telah diterapkan dan terdaftar pada ledger VQE. Kedua flag Tracer Study diaktifkan hanya di environment staging. Preview Hostinger PR dan situs staging utama menampilkan formulir baru; permintaan baca memuat ringkasan kosong tanpa pesan error. Tombol simpan tetap nonaktif sebelum alumni dipilih dan persetujuan dicentang. Tidak ada jawaban atau persetujuan yang direkam selama pemeriksaan.

**Deployment staging:** Hostinger menyelesaikan deployment `main` pada commit `e1454ca` dan menandainya Current. VQE dan situs staging `lightgreen-jay-425688.hostingersite.com` yang diuji; PTSAS Production tidak disentuh.

**Batas bukti dan pekerjaan berikutnya:** UAT baca dan tampilan Tracer Study berhasil, tetapi penyimpanan jawaban belum diuji di browser karena belum ada persetujuan alumni untuk dicatat. CI menguji aturan tulis, tenant, kategori, idempotensi, dan penolakan persetujuan kosong. UAT simpan-baca lintas modul/role/tenant tetap belum lengkap. Tim backend masih perlu menyelesaikan rekonsiliasi DDL dan urutan migrasi Production serta membuktikan backup/restore Production. Karena itu ERP belum dinyatakan siap Production atau siap komersial secara keseluruhan.

Rincian per sesi ada di [checkpoint Tracer Study pasca-merge](CHECKPOINT_2026-11-27_POST_MERGE.md).

## Snapshot sebelumnya — 27 November 2026, sebelum PR #281

Sumber resmi ERP4 adalah branch `main` pada repositori [hamdanfaiz/ERP4-Pesantren](https://github.com/hamdanfaiz/ERP4-Pesantren). Gunakan HEAD branch terkini, bukan SHA lama yang tercantum pada snapshot bertanggal. PR #269–#270 mengubah aplikasi; PR #271–#277 mendokumentasikan hasil audit/UAT dan semuanya telah merged. Perubahan aplikasi terakhir yang tercatat ada pada PR #270; PR #274–#277 tidak mengubah kode runtime.

CI PR #276 [run #2545](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/45918500236) dan PR #277 [run #2547](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/45920215204) lulus. CI pasca-merge PR #277 [run #2548](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/45920984833) juga lulus seluruh pemeriksaan, termasuk Supabase Preview. Hasil tersebut tidak membuktikan migrasi atau deployment Production.

**UAT staging VQE, 27 November:** setoran sintetis Santri 02 untuk Al-Kahf ayat 16–20 tersimpan dan tampil setelah pemuatan ulang. Setelah peringkat dimuat ulang, jumlah ayat uniknya berubah dari 15 menjadi 20 dan tetap di atas Santri 01 dengan 10 ayat. Dokumen internal sintetis `DOC/2026/00004` tersimpan, bertahan setelah muat ulang, melewati status Terdaftar → Dalam telaah → Disetujui → Diarsipkan, dan terlihat di Arsip Digital. Ini membuktikan alur terbatas pada akun/tenant UAT; tidak membuktikan seluruh modul, seluruh role, atau pemulihan file. Fixture sintetis tetap berada di VQE.

**Batas Dokumen Digital:** tab Pemindai OCR hanya menampilkan PDF untuk telaah/unduh manual; ekstraksi teks/metadata otomatis belum tersedia. Tanda tangan digital kriptografis dan stempel QR juga belum diverifikasi. Status workflow “Disetujui” bukan bukti tanda tangan digital.

**Production belum dinyatakan siap.** Tidak ada perubahan database atau deployment Production pada pekerjaan ini. Identitas build/deployment hosting terbaru belum dikonfirmasi. Tim backend masih perlu menuntaskan rekonsiliasi DDL dan ledger Production, meninjau urutan promosi migrasi, serta membuktikan backup dan restore Production. UAT lintas modul, role, tenant, dan alur data juga belum lengkap; karena itu produk belum dinyatakan siap Production maupun siap komersial secara keseluruhan.

## Riwayat UAT — 25 November 2026

### UAT HRIS simpan-baca — 25 November 2026

Pada sesi Admin UAT VQE, pegawai sintetis `UAT Pegawai Uji Simpan 20261125` berhasil disimpan dengan jabatan `UAT Pengelola Asrama 20261124` dan unit `Unit UAT Pesantren`. Sistem menerbitkan nomor `PEG-2026-00003`. Setelah direktori dimuat ulang, nama, nomor, jabatan, unit, dan email sintetis tetap tampil. Record ini sengaja dibiarkan sebagai fixture staging untuk UAT lanjutan. Bukti ini mencakup satu alur Admin pada tenant VQE; tidak membuktikan isolasi tenant/role, transaksi bersamaan, atau semua proses HRIS. Production tidak disentuh.

### UAT Data Induk simpan-baca — 25 November 2026

Di staging VQE, Admin UAT membuat santri sintetis `UAT Santri Uji NIS 20261125`. Sistem menerbitkan NIS `2026910003` setelah jenjang dipilih. Santri disimpan dengan kelas `UAT ERP4 2026-11-20 Kelas`, gedung `UAT ERP4 2026-11-20 Gedung`, kamar `UAT ERP4 2026-11-20 Kamar`, dan nama wali sintetis. Setelah aplikasi dimuat ulang penuh, jumlah santri aktif menjadi tiga dan detail santri tetap menunjukkan NIS serta relasi yang dipilih. Setelah PR #265 tergabung, preview PR dan staging utama Hostinger menampilkan kolom `NIS / KODE`: NIS sebagai identitas utama dan kode data sebagai keterangan. Admin UAT mengonfirmasi NIS `2026910003` tampil pada daftar santri sintetis yang sama. Uji ini tidak mencoba menyimpan duplikasi secara bersamaan di browser; pemeriksaan CI otomatis PR #263 untuk reservasi NIS bersamaan lulus. Fixture sengaja dibiarkan pada staging untuk UAT. Production tidak disentuh.

**Produk belum siap dipromosikan.** UAT lintas modul/role/tenant dan simpan-baca masih belum lengkap. DDL serta urutan migrasi PTSAS belum direkonsiliasi, bukti pemulihan Production belum tersedia, dan instalasi/upgrade/restore untuk environment pelanggan belum disimulasikan menyeluruh. Jangan menafsirkan angka ledger sebagai izin untuk menerapkan selisih migrasi secara massal.

Bagian bertanggal setelah catatan ini adalah snapshot audit sebelumnya; gunakan handoff tim backend untuk status PR, source, dan bukti deploy terbaru.

---

## Supabase Advisor dan tindak lanjut keamanan — 23 November 2026

Pemeriksaan Advisor bersifat baca-saja dan tidak mengubah skema, Auth, atau data.

### Peringatan keamanan

- **PTSAS Production:** Advisor melaporkan satu fungsi dengan `search_path` yang dapat berubah (`public.erp4_ppdb_update_updated_at_column`) dan empat helper `SECURITY DEFINER` yang masih bisa dijalankan pengguna terautentikasi di schema `public` (`current_app_role()`, `current_tenant_id()`, `has_module_access(text)`, dan `is_tenant_admin()`). Source memiliki migrasi `20270209000000_harden_ppdb_trigger_search_path` dan `20270210000000_internalize_tenant_rls_helpers`; kedua versi tercatat di VQE dan tidak tercatat di ledger PTSAS.
- Perubahan source tersebut tampak ditujukan tepat pada dua jenis temuan di atas. Namun, perbedaan ledger bukan bukti bahwa DDL Production sama persis dengan source atau belum berubah secara manual. Pemilik database perlu membandingkan definisi aktual, lalu menilai dan menjadwalkan promosi dua migrasi itu melalui prosedur yang telah direview; jangan menjalankan seluruh migration gap sekaligus.
- **Kedua project, PTSAS dan VQE:** Advisor melaporkan perlindungan kata sandi bocor nonaktif. Ini pengaturan Auth project, bukan migrasi SQL. Supabase hanya menyediakan fitur ini pada paket Pro atau lebih tinggi ([dokumentasi Password Security](https://supabase.com/docs/guides/auth/password-security)); tier VQE tidak dapat dibuktikan melalui konektor baca yang tersedia. Pemilik perlu memeriksa kelayakan paket, lalu meninjau dan mengaktifkan fitur di staging serta menguji pendaftaran dan penggantian kata sandi sebelum merencanakan pengaturan Production.
- Info `RLS enabled without policy` ditemukan pada 157 tabel PTSAS dan 176 tabel VQE. RLS tanpa policy biasanya menolak akses langsung untuk role biasa, sehingga temuan INFO ini sendiri bukan bukti data terbuka. Tetap pastikan jalur server yang menggunakan role istimewa memeriksa identitas, tenant, dan izin modul.

### Peringatan kinerja

- PTSAS: 269 foreign key tanpa indeks, dua peringatan rencana inisialisasi fungsi Auth pada policy RLS, dan satu pasangan indeks duplikat pada `document_records`. VQE: 262 foreign key tanpa indeks, satu peringatan rencana inisialisasi Auth, dan tidak ada temuan indeks duplikat.
- Advisor juga melaporkan indeks yang belum digunakan (PTSAS 89, VQE 91). Jangan menghapus indeks hanya dari statistik ini; tinjau query workload, batas waktu pengamatan, constraint, dan pola beban dahulu.

### Verifikasi langsung katalog dan Storage VQE — 23 November 2026

Pemeriksaan PostgreSQL dan Storage ini hanya membaca katalog, grant, policy, dan konfigurasi bucket. Tidak ada baris operasional atau objek Storage yang dibaca; tidak ada konfigurasi atau data yang diubah.

- Pada proyek staging VQE `vqemuyzveuirlkvdggjd`, **182 dari 182 tabel `public` mengaktifkan RLS dan FORCE RLS**. Tidak ada grant langsung `SELECT` atau `INSERT` kepada `anon`. Role `authenticated` hanya memiliki grant `SELECT` langsung pada lima tabel (`candidate_documents`, `candidates`, `profiles`, `tenants`, dan `user_profiles`); tidak ada grant `INSERT`, `UPDATE`, atau `DELETE`.
- Katalog menemukan lima policy baca untuk pengguna terautentikasi—masing-masing dibatasi oleh kepemilikan profil atau tenant/role/izin modul—serta satu policy internal untuk role `postgres` pada progres ayat Tahfidz. Hasil ini mendukung penutupan akses tabel langsung; hasil tersebut **belum membuktikan seluruh validasi tenant dan izin pada setiap API server**.
- Ada 292 fungsi di schema `public`, 101 di antaranya berstatus `SECURITY DEFINER`. Pemeriksaan grant menemukan tidak ada hak `EXECUTE` fungsi `public` bagi `anon` atau `authenticated`; `service_role` memiliki hak pada 204 fungsi. Route server yang memakai role istimewa tetap perlu memvalidasi sesi, tenant, dan hak modul.
- Keempat bucket yang terdaftar bersifat privat: `erp4-private-document-attachments` (PDF, 25 MiB), `erp4-private-finance-proofs` (PNG/JPEG/PDF, 3 MiB), `erp4-private-library-assets` (PDF/EPUB/MP3/MP4, 25 MiB), dan `ppdb-documents` (PDF/JPEG/PNG, 2 MiB). Tabel `storage.objects` dan `storage.buckets` memiliki RLS aktif tanpa policy; grant baca katalog pada role API biasa tidak membuka objek karena kebijakan akses tidak mengizinkan baris.
- Advisor VQE juga melaporkan perlindungan kata sandi bocor Auth nonaktif (WARN), 262 foreign key tanpa indeks dan satu policy dengan peringatan rencana inisialisasi Auth (WARN), serta 91 indeks yang belum terpakai (INFO). Hasil pemeriksaan kesehatan tidak memiliki temuan. Jumlah indeks yang disarankan tidak boleh diterapkan massal tanpa memeriksa indeks yang ada, query, dan beban; indeks yang tampak belum terpakai juga tidak boleh dihapus hanya dari statistik tersebut.
- Tindak lanjut non-kode: pemilik staging meninjau dan mengaktifkan perlindungan kata sandi bocor, lalu memverifikasi pendaftaran dan pemulihan sandi di VQE. Sesudah itu, tetapkan rencana terpisah untuk Production. Uji baca-simpan-baca UI dan pemeriksaan konfigurasi Environment variables Hostinger tetap merupakan gerbang tersendiri.

### Batas dan langkah berikut

Hasil Advisor tidak membuktikan kebijakan RLS, grant, route backend, Storage, atau definisi DDL secara menyeluruh. Tidak ada query baris operasional yang dijalankan dalam pemeriksaan Advisor ini. Rekonsiliasi DDL Production, review urutan migrasi, dan latihan backup/restore tetap menjadi gate terpisah bagi pemilik database.

## Checkpoint verifikasi modul staging — 23 November 2026

### Source dan deployment
- PR #234 memperbaiki keterangan tagihan PPDB agar mengikuti flag fitur dan sudah di-merge ke `main` pada commit `01785fccacbddc41e160d6db1f22f1218921500f`. CI lulus untuk frontend/build, instalasi NPM pelanggan, serta suite database/API pada Supabase lokal terisolasi.
- hPanel situs staging `lightgreen-jay-425688.hostingersite.com` menunjukkan branch `main`, commit `01785fcc`, status **Completed / Current**. Tidak ada konfigurasi atau data Production yang diubah.
- Status sebelas flag runtime server staging — PPDB, Keuangan, Anggaran, UKS, Koperasi, Multi-Unit, HRIS, Pemesanan Fasilitas, Aset GA, Donasi, dan Marketplace — **belum terverifikasi**. Checkpoint sebelumnya mencatat semuanya `true`, tetapi Admin UAT kemudian melaporkan tidak menemukannya di hPanel. Pada pemeriksaan 23 November ini hanya halaman Deployments yang terlihat; runtime computer-use gagal dimulai sehingga halaman Environment variables dan nilainya belum dapat diperiksa ulang. Jangan menganggap flag aktif atau menambahkan semuanya sekaligus: cocokkan tiap modul dengan migrasi, role/tenant/RLS, Storage, dan hasil UAT sebelum aktivasi.
- Sesi Admin UAT staging membuka layar PPDB, Keuangan & Tagihan, UKS, Koperasi, Multi-Unit, Keuangan & Anggaran, HCM, Sarana & Prasarana, Relasi Wali & Donatur, Donasi & Wakaf, dan Marketplace. Kesepuluh modul yang diuji tidak menampilkan pesan “Fitur ini belum tersedia saat ini”. Sesudah halaman preview dimuat ulang, banner PPDB menampilkan keterangan baru yang sesuai flag.

### Batas bukti dan langkah lanjut
- Pemeriksaan ini membuktikan menu/layar termuat pada build staging yang teramati; tidak ada formulir disimpan dan tidak ada transaksi dibuat. Uji baca-simpan-baca, validasi relasi, role/tenant, dan skenario lintas modul masih perlu dijalankan dengan data sintetis staging.
- Sebelum menyatakan produk siap deploy, tim backend tetap perlu menyelesaikan gate Production yang sudah tercatat di runbook: rekonsiliasi DDL dan ledger migrasi, peninjauan urutan migrasi, serta bukti pemulihan backup. Tidak ada migrasi Production yang dijalankan pada checkpoint ini.

---

## Checkpoint pasca-UAT CBT — 22 November 2026

### Hasil PR #227 dan staging
- Perbaikan daftar soal CBT setelah tenant aktif sudah digabung ke main pada commit 9f16c51540db5f74765efe2c75a93a67d94758f0. Admin UAT mengonfirmasi pada preview PR bahwa daftar soal tampil otomatis tanpa tombol muat ulang.
- CI PR #227 lulus 3/3 job. Pemeriksaan lokal lulus: regresi awal CBT, pagination CBT (20 assertion), Alumni (21 assertion), konfigurasi deployment, runtime Supabase-only (169 modul/26 route), pesan pengguna, lint, dan build.
- Pemeriksa graph aset lulus pada preview PR (104 aset JavaScript) dan domain Production (107 aset JavaScript). Ini hanya memvalidasi status dan jenis konten aset, bukan identitas commit yang berjalan.

### Batas Production dan pekerjaan berikutnya
- Identitas build Production belum dapat dikonfirmasi: halaman erp4-pesantren.tlusur.com merujuk entry asset index-RZ8AWqJa.js; permintaan terhadap nama chunk CBT dari build lokal kandidat mengembalikan HTML fallback, bukan JavaScript. Tim hosting perlu memastikan deployment yang aktif berasal dari main commit 9f16c51 sebelum menyebut perubahan sudah live.
- Pembacaan metadata Supabase 22 Nov memperbarui status migrasi: source main memiliki 167 file; VQE mencatat seluruh 167 versi; PTSAS mencatat 100 dan belum mencatat 67 versi source, dengan tiga nama ledger tidak dikembalikan. PTSAS memiliki 162 tabel publik dibanding 182 di VQE; seluruh tabel yang diperiksa mengaktifkan RLS dan FORCE RLS. Advisor juga menemukan helper SECURITY DEFINER publik dan password protection Auth nonaktif. Ini temuan baca-saja, bukan bukti DDL/backup-restore; rinciannya ada di [runbook audit Production](../06_DATABASE/PTSAS_PRODUCTION_MIGRATION_ROLLOUT_AUDIT_2026-11-20.md).
- Enam flag VQE yang diaktifkan untuk uji tetap CBT, LMS, Komunikasi, Perpustakaan, Alumni, dan Laundry. Donasi Alumni masih menampilkan kegagalan umum; penyebab belum diketahui. Tracer Study dan Komunitas Alumni memiliki cakupan yang terbatas, dan Perpustakaan Digital memerlukan flag tersendiri yang belum diaktifkan.
- Masih perlu UAT lintas role/tenant dan simpan-baca modul lainnya. Jangan menyimpulkan seluruh produk siap komersial dari kelulusan PR #227.
- Tidak ada migrasi atau perubahan data Supabase Production pada PR #227. Rekonsiliasi DDL, ledger, dan latihan pemulihan Production tetap gate terpisah.

---

## Checkpoint UAT VQE staging — 22 November 2026

### Hasil yang sudah terlihat
- Admin UAT mengonfirmasi enam flag staging aktif (CBT, LMS, Komunikasi, Perpustakaan, Alumni, Laundry), pengumuman Komunikasi aktif, dan deployment staging telah diperbarui. Production PTSAS tidak disentuh.
- CBT menampilkan 6 soal dan 1 ujian. Pada kunjungan awal daftar soal meminta dimuat ulang; setelah tombol ditekan, keenam soal tampil. Pesan tersebut sudah sesuai dengan PR #226 di main. Source kandidat memperbaiki pemuatan ulang daftar setelah tenant selesai diinisialisasi.
- LMS menampilkan 1 kursus dan 1 tugas; pada kunjungan ulang data tampil setelah menunggu sekitar enam detik. Komunikasi menampilkan 1 pengumuman, Perpustakaan 5 judul/32 eksemplar tersedia/1 peminjaman, dan Laundry 1 pesanan.
- Tahfidz memperlihatkan leaderboard berdasarkan ayat unik: dua santri dengan 15 dan 10 ayat, serta tiga catatan setoran.
- Direktori Alumni dapat dibuka, tetapi belum ada profil alumni. Tracer Study hanya ringkasan per angkatan dan Komunitas hanya direktori. Tab Donasi Alumni menampilkan kegagalan layanan umum; penyebabnya belum dipastikan. Jangan aktifkan flag Donasi tanpa persetujuan terpisah.
- Perpustakaan Digital belum tersedia dan memakai flag server tersendiri SUPABASE_LIBRARY_DIGITAL_ASSETS_ENABLED, yang belum termasuk konfigurasi enam flag dan belum diaktifkan.
- Pemeriksaan ini menavigasi tampilan saja; tidak membuat atau mengubah catatan operasional.

### Kandidat source dan pemeriksaan lokal
- Kandidat perubahan disusun pada checkout bersih dari main commit 5311861 (PR #226). Perubahan fungsional utama menata ulang request daftar soal CBT saat tenant siap; tambahan lain menyediakan regresi otomatis serta pemeriksa graph aset pada deployment.
- Lulus: tes pemuatan awal CBT; validasi cursor CBT (20 assertion); tes workflow Alumni (21 assertion); konfigurasi deployment (17 nilai publik/38 gerbang server); runtime Supabase-only (169 modul, 26 route Supabase); pesan error pengguna (16 assertion); lint TypeScript; build frontend dan server; pemeriksaan diff.
- Build lulus dengan peringatan ukuran chunk PDF yang besar dan peringatan komentar dependensi yang diabaikan Rollup.
- Production PTSAS tidak diubah. UAT visual untuk perubahan CBT pada artefak kandidat belum dilakukan.

### Gerbang berikutnya
1. Jalankan CI pada kandidat, tinjau hasil dan pastikan preview VQE dibangun dari commit yang sama.
2. Ulangi CBT pada preview tanpa menekan muat ulang manual; pastikan daftar tampil setelah tenant siap.
3. Catat gap Alumni, Donasi, dan Perpustakaan Digital; bedakan kebutuhan fitur dari kendala konfigurasi sebelum menentukan cakupan rilis.
4. Lanjutkan uji role, tenant, dan simpan-baca modul lain pada staging dengan record sintetis yang disetujui.
5. Rekonsiliasi DDL, urutan migrasi, dan latihan pemulihan Production tetap menjadi gerbang backend. Jangan menjalankan db push massal ke PTSAS.

---

## Checkpoint terbaru — 22 November 2026, 07.57 WIB

### Source, perubahan, dan preview
- `main` berada pada merge commit `4dbe584da7813ef055ee8823815c144bebf530ae`. PR #216–#218 sudah tergabung; pencarian terakhir menunjukkan tidak ada PR terbuka.
- PR #218 menstandarkan pesan error yang ditampilkan ke pengguna. Pemeriksaan CI yang diwajibkan lulus **3/3 job**, termasuk validasi teks, typecheck, build frontend/server, dan smoke test image Docker untuk instalasi mandiri. Perubahan PR ini tidak mengubah skema atau data Supabase.
- Hostinger VQE staging menunjukkan deployment `main` commit `4dbe584` berstatus **Completed / Current** pada 22 November 2026 sekitar 07.50 WIB.
- Enam flag modul yang diaktifkan khusus pada VQE untuk UAT: CBT, LMS, Komunikasi, Perpustakaan, Alumni, dan Laundry. Flag tersebut bukan konfigurasi Production atau nilai bawaan semua instalasi.
- Belum ada bukti UAT UI pasca-deploy untuk keenam modul. Dashboard Admin perlu diperiksa pada build staging terbaru sebelum modul dinyatakan lulus. UAT lintas role, tenant, dan alur simpan-baca seluruh modul juga belum tuntas.

### Batas hasil teknis dan status migrasi
- CI memeriksa graph import aplikasi/server aktif, dependensi produksi, dan Docker sehingga runtime/build aktif tidak memakai Firebase. Berkas legacy yang masih memuat Firebase tetap ada di repository, tetapi tidak dirujuk oleh route aktif dan tidak masuk bundle produksi. Jadi status yang akurat adalah **runtime aktif bebas Firebase**, bukan “tidak ada satu pun referensi Firebase di seluruh source”.
- Suite CI pada basis database sintetis juga menjalankan replay migrasi, uji database/API, isolasi tenant, transaksi bersamaan, Storage, Tahfidz, dan backup/restore lokal. Itu bukan bukti pemulihan backup Production.
- Snapshot metadata Production terakhir yang tercatat tetap memiliki 100 versi ledger, 3 nama migrasi kosong, dan 66 migration source yang belum tercatat. DDL aktual serta urutan promosi belum direkonsiliasi. **Jangan menjalankan `db push` massal ke PTSAS Production.** Tidak ada perubahan Production pada checkpoint ini.
- Tim backend masih perlu membandingkan DDL PTSAS dengan source, menjelaskan tiap versi ledger yang berbeda, membuktikan backup dan restore Production, serta menguji urutan promosi sebelum deploy database.

### Persentase dan langkah berikutnya
- Kematangan source keseluruhan tetap **sekitar 75% (estimasi kasar)** dari checkpoint terdahulu; denominator fitur berbobot belum dibuat, jadi angka ini bukan persentase UAT atau kesiapan deploy.
- Milestone PR #218: **100% selesai** — merged, CI lulus, dan deployment staging teramati aktif.
- Berikutnya di staging: masuk sebagai Admin, verifikasi halaman dan alur utama CBT, LMS, Komunikasi, Perpustakaan, Alumni, dan Laundry; catat hasil per modul serta error yang terlihat. Setelah itu lanjutkan audit peran/tenant dan fungsi modul yang belum mendapat bukti browser.


---

## Checkpoint setelah PR #214 — 22 November 2026, 04.50 WIB

- `main` berada pada merge commit `e6062fee5f38752d0f275bebe3f65bf60a7784c5`; PR #214 sudah tergabung, pemeriksaan CI pada PR lulus **3/3 job**, dan pencarian GitHub menunjukkan **tidak ada PR terbuka**.
- PR #214 merapikan istilah pada layar agar lebih sesuai untuk pengguna dan menambahkan pemeriksaan otomatis pada teks antarmuka yang dirender. Tidak ada migrasi, data, Auth, Storage, atau konfigurasi cloud yang diubah.
- Perkiraan kematangan source tetap **sekitar 75%**. Ini estimasi lama yang dipertahankan, bukan angka UAT; denominator fitur berbobot dan bukti penerimaan lengkap belum tersedia.
- Pembacaan metadata ledger pada 22 November 2026, 04.53 WIB: VQE staging memiliki **166 versi** (unik, tanpa nama kosong), terakhir `20270404010000`; PTSAS Production memiliki **100 versi** (unik), terakhir `20270316000000`, dengan **3 nama kosong**. Pemeriksaan hanya membaca versi/nama ledger; tidak membaca baris operasional, DDL, atau menulis ke database.
- Belum ada bukti UAT browser terkini lintas Admin, Ustadz, Wali, dan role lain untuk alur simpan-baca seluruh modul. Preview yang menjalankan commit terbaru juga belum dibuktikan.
- DDL aktual PTSAS, penjelasan dan urutan untuk migration yang belum tercatat, bukti pemulihan backup Production, serta versi yang benar-benar aktif di hosting masih perlu dibuktikan oleh tim backend. **Jangan menjalankan `db push` massal ke Production.**
- Berikutnya: lanjutkan UAT staging dengan sesi pengguna yang tersedia; catat skenario lulus/gagal per role dan modul; setelah itu backend owner merekonsiliasi DDL dan rencana promosi Production secara bertahap.

---

## Pembaruan setelah PR #211 — 22 November 2026

- `main` saat snapshot ini berada pada merge commit `da399a88967f1c093cd8ef99fb620e04e67d4533`. PR #211 merged setelah PR #210; tiga job CI required lulus pada run [#44943499275](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/44943499275). Perubahannya hanya dokumentasi.
- Pencarian GitHub setelah merge tidak menemukan PR terbuka.
- Pembacaan ulang metadata ledger: VQE staging memiliki **166 versi** hingga `20270404010000`, semuanya dengan nama; PTSAS Production memiliki **100 versi** hingga `20270316000000`, dengan nama kosong pada `20261205000000`, `20261206000000`, dan `20270118000000`. Pembacaan ini tidak mengambil baris aplikasi atau DDL dan tidak menulis ke database.
- Status gerbang Production tidak berubah: 66 source migrations belum tercatat di ledger; DDL aktual, urutan/promosi migrasi, backup/restore Production, dan commit hosting yang aktif masih perlu bukti/review tim backend. Jangan jalankan `db push` massal.

---

## Pembaruan setelah PR #210 tergabung — 22 November 2026

- PR #210 telah tergabung pada merge commit `0170dc3f5a990cd4665109f6ade759d10ee3ddf5`. Snapshot checkpoint pukul 02.35 WIB di bawah ini dibuat sebelum merge, sehingga baris `main` pada snapshot itu mencatat base commit `f82b2c9e61bfa3bb864dd2132ed2d8321c8187c4` dengan benar pada saat tersebut.
- Pemeriksaan GitHub setelah merge tidak menemukan PR terbuka. Pembaruan ini hanya menyelaraskan jejak dokumentasi; tidak mengubah aplikasi atau database.

---

## Checkpoint terbaru — 22 November 2026, 02.35 WIB

### Source dan PR
- `main` berada pada merge commit `f82b2c9e61bfa3bb864dd2132ed2d8321c8187c4`.
- PR #207 (rekonsiliasi dokumentasi ledger), #208 (laporan Supabase Advisor), dan #209 (audit pengganti PR #1–#11) sudah tergabung. PR #209 lulus **3/3 job CI** pada run [#44940624451](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/44940624451).
- PR #1–#11 tetap closed/tidak merged; source lama dipetakan ke padanan saat ini dan tidak perlu digabung ulang. PR #12 dan #13 merged. Tidak ada PR terbuka pada pemeriksaan 02.35 WIB.
- Rincian: [audit PR #1–#11](../05_ARCHITECTURE/PR1_TO_PR11_SUPERSESSION_AUDIT_2026-11-22.md), [audit advisor Supabase](../06_DATABASE/SUPABASE_ADVISOR_REVIEW_2026-11-22.md), dan [rekonsiliasi ledger](../06_DATABASE/ENVIRONMENT_MIGRATION_PARITY_2026-11-22.md).

### Tahfidz dan batas bukti
- Source leaderboard Tahfidz menampilkan **Peringkat Hafalan Santri** untuk mode sepanjang waktu; urutan utama menghitung ayat hafalan unik, lalu setoran dan hari aktif sebagai pemecah seri. Endpoint membatasi data Ustadz pada halaqah yang ditugaskan kepadanya.
- Pengujian source/CI memeriksa urutan, deduplikasi ayat, serta cakupan tenant dan halaqah. Tampilan preview yang sedang tersaji **belum terverifikasi**; pemeriksaan UI otomatis gagal dimulai pada sesi ini. Tangkapan layar dari preview lama tidak membuktikan build terbaru sudah tampil.

### Progress dan pekerjaan yang tersisa
- Perkiraan pengembangan source tetap sekitar **75%**. Ini angka checkpoint kasar, bukan persentase fitur yang telah lulus UAT atau kesiapan Production.
- Ledger VQE staging 166/166 cocok dengan source pada snapshot 22 November. Ledger PTSAS Production memiliki 100 entri: 97 pasangan versi/nama cocok, tiga nama kosong, dan 66 migration source belum tercatat. Selisih ledger **bukan** instruksi menjalankan `db push` massal; DDL aktual harus direkonsiliasi satu per satu.
- UAT browser lintas role/tenant dan verifikasi preview terbaru masih terbuka. Bukti DDL Production, pemulihan backup/restore Production, dan commit hosting yang sedang aktif juga belum ada.
- PR #209 dan checkpoint ini hanya mengubah dokumentasi. Tidak ada perubahan aplikasi, database, Auth, Storage, atau data Production.

---

## Checkpoint terbaru — 22 November 2026, 01.42 WIB

### Source, fitur, dan CI

- `main` berada pada commit `6db3ac18c4b1bc194d55bae83f48a3dd777c363a`. PR #205 (siaran OpenWA idempoten) dan PR #206 (checkpoint rilis) sudah merged.
- PR #205 menambahkan ledger tahan lama per kampanye/penerima, mencegah retry kirim ulang status terminal atau ambigu, dan mempertahankan id permintaan di UI saat hasil belum pasti.
- PR #205 lulus **3/3 CI** sebelum merge (run [#44933961597](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/44933961597)); CI pasca-merge juga **3/3** (run [#44934747145](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/44934747145)). Pengujian database berjalan di Supabase lokal terisolasi dengan data sintetis.
- Estimasi source sekitar **75%** tetap perkiraan checkpoint terdahulu, bukan skor UAT dan belum dihitung ulang.

### Status ledger terbaru, baca-saja

Pemeriksaan 22 November membaca metadata `version, name` dari kedua proyek dan membandingkannya dengan 166 file migration pada `main`:

- **VQE staging** `vqemuyzveuirlkvdggjd`: proyek ACTIVE_HEALTHY; ledger **166/166** cocok persis. Ledger mencatat migration `20270404010000_crm_broadcast_idempotency`. Ini membuktikan metadata migration ada di VQE, tetapi bukan bukti UAT CRM/OpenWA atau siapa/kapan yang menerapkannya.
- **PTSAS Production** `ptsasgdvgrbdtgyqieie`: proyek ACTIVE_HEALTHY; **100** entri ledger, **97** pasangan versi/nama cocok, **3** nama kosong, **66** source migration belum tercatat; tidak ditemukan versi ekstra atau nama berbeda.
- Manifest lengkap dan daftar 66 versi terdapat pada [rekonsiliasi ledger 22 November](../06_DATABASE/ENVIRONMENT_MIGRATION_PARITY_2026-11-22.md). Konektor hanya membaca metadata. Tidak ada DDL atau data aplikasi yang dibaca, dan sesi ini tidak menjalankan SQL tulis maupun migration.

### Bukti yang masih kurang

- VQE ledger cocok, tetapi UAT browser CRM/OpenWA belum dilakukan. Tidak ada bukti kirim berhasil, penolakan provider, timeout ambigu, atau klik ulang pada UI VQE.
- Ledger PTSAS belum direkonsiliasi dengan DDL aktual. **Jangan** menjalankan `supabase db push` massal untuk 66 versi yang belum tercatat; sebagian perubahan mungkin sudah berada di skema Production tanpa ledger.
- Perbandingan DDL penuh, tinjauan backend owner, backup dan restore Production, serta verifikasi commit yang sedang disajikan hosting masih belum terbukti.
- Produk belum dinyatakan siap go-live atau komersial. Migrasi PTSAS dan konfigurasi Production tidak diubah.

### Urutan lanjutan

1. Backend owner cocokkan DDL Production, fungsi, trigger, policy, grants, dan dependensi terhadap migrasi yang belum tercatat; periksa pula tiga nama ledger kosong.
2. Lakukan UAT CRM di VQE dengan penerima uji terkendali; uji hasil sukses, penolakan, timeout ambigu, dan retry id yang sama. Pengiriman pesan eksternal harus diarahkan ke nomor yang disetujui pemilik.
3. Buktikan backup dan restore pada target aman sebelum menyusun rencana promosi Production; jalankan hanya migration yang dampaknya sudah dipahami.
4. Pastikan hosting menjalankan commit yang disetujui, lalu lakukan smoke test lintas role/tenant dan modul utama.


---

## Checkpoint terbaru — 21 November 2026, 23.11 WIB

### Source dan deployment mandiri

- `main` berada pada commit `a8c1b86d494a530a465c8ff975fae8e9762c3f0d`.
- PR #199 meneruskan `WA_GATEWAY_API_KEY` dari environment host ke container server; nilai opsionalnya kosong secara bawaan dan tidak boleh masuk ke browser. Panduan deployment dan pemeriksaan Compose juga diperbarui.
- PR #196 sebelumnya menambahkan pass-through server-only untuk `PUBLIC_PPDB_ENABLED` dan `PUBLIC_PPDB_TENANT_ID`, tetap fail-closed.
- CI PR #199 lulus **3/3 job**: instalasi NPM pelanggan, build/Docker/guard Firebase, serta migrasi sintetis, pgTAP, API tenant, Storage, dan backup-restore lokal. [Run #2162](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/44922434357).
- PR #196–#199 sudah digabung; pemeriksaan GitHub tidak menemukan PR terbuka.

### Batas bukti

- Tidak ada perubahan data, Auth, Storage, atau konfigurasi Supabase di VQE maupun PTSAS Production. CI menjalankan database lokal terisolasi; hasil backup-restore CI bukan bukti pemulihan cloud.
- Konektor web tidak dapat mengakses domain pelanggan untuk memverifikasi commit yang sedang disajikan. Deployment hosting tetap belum terkonfirmasi.
- Estimasi source tetap sekitar **75%** dan bersifat kasar, bukan skor UAT. Login browser lintas role/modul, simpan-baca penuh pada staging, rekonsiliasi DDL Production, serta rehearsal backup-restore cloud masih terbuka.
- Tidak ada langkah manual yang dilakukan; pekerjaan browser/hosting yang memerlukan sesi pemilik akun ditunda sampai pemilik aktif.

---

## Checkpoint terbaru — 21 November 2026, 22.51 WIB

### Source dan paket pemasangan mandiri

- `main` berada pada merge commit `de6c2deb8e98188ab9a730b9d024de4fc63f26e6`.
- PR #196 menutup celah konfigurasi Docker: `PUBLIC_PPDB_ENABLED` dan `PUBLIC_PPDB_TENANT_ID` kini diteruskan ke proses server. PPDB tetap nonaktif secara bawaan; variabel tenant tidak ditambahkan ke konfigurasi browser.
- PR #197 memperjelas panduan pendaftaran Wali dan PPDB publik pada [panduan deployment terkelola pelanggan](../../guides/CUSTOMER_MANAGED_DEPLOYMENT.md).
- CI PR #196 dan #197 lulus 3/3 job wajib, termasuk instalasi NPM bersih, build/Docker/guard Firebase, replay migrasi sintetis, pgTAP, isolasi API/tenant, Storage, dan backup-restore database lokal. [Run PR #197](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/44920290816).
- Pemeriksaan GitHub setelah merge tidak menemukan PR terbuka. Status domain hosting belum diverifikasi terhadap commit `main`.

### Batas hasil

- Tidak ada perubahan database, Auth, Storage, atau konfigurasi cloud pada VQE maupun PTSAS Production dalam pekerjaan ini. CI berjalan pada database lokal terisolasi.
- Estimasi kasar pengembangan source tetap sekitar **75%**; bukan skor UAT. Login browser lintas role/modul, simpan-baca penuh pada staging, verifikasi hosting, diff DDL Production, serta backup-restore cloud tetap belum terbukti.
- Tidak ada operasi manual yang dilakukan. Lanjutkan UAT browser setelah pemilik akun aktif; Production belum dinyatakan siap deploy atau komersial.

---

## Checkpoint terbaru — 21 November 2026, 20.30 WIB

### Source dan pemeriksaan otomatis
- PR #189 telah tergabung ke `main` pada commit `1223e12fbdb96e0942c5bf504ad2f77fcc0b37d4`: halaman CBT Firebase lama yang tidak dirutekan dan dependensi rentan yang hanya dipakainya dihapus; CBT aktif `SupabaseCBTManager` dipertahankan.
- GitHub Actions [run #44908590992](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/44908590992) lulus 3/3 job: instalasi NPM bersih, frontend/build/Docker dan guard runtime, serta replay migrasi, pgTAP, API/tenant, Storage, Document Center, dan backup-restore database lokal sintetis.
- Pemeriksaan tersebut berjalan pada source yang kemudian di-merge. Tidak ada migrasi, perubahan record, atau operasi Storage ke PTSAS Production. Status deployment hosting/domain pelanggan belum diverifikasi.

### Progress dan batas klaim
- Estimasi kasar pengembangan source sampai serah-terima tim: **sekitar 75%**. Ini bukan persentase fitur yang telah lulus UAT; denominator berbobot untuk semua skenario belum ditetapkan.
- CI membuktikan suite otomatis pada Supabase lokal terisolasi, bukan UAT browser semua role/modul dan bukan kesetaraan DDL atau pemulihan Production.
- Catatan fixture staging 21 November melaporkan data tenant uji pada 43 dari 177 tabel ber-tenant; beberapa modul masih belum memiliki skenario simpan-baca. Angka tabel tidak membuktikan fitur siap. Sebelum menambah fixture, hitung ulang data tenant saat ini dan buat hanya yang benar-benar belum tersedia agar tidak menduplikasi.
- UAT browser lintas role/modul, upload pada hosting, responsivitas penuh, dan alur simpan-baca UI masih belum lengkap. Pembacaan Production terakhir yang terdokumentasi di checkpoint sebelumnya hanya metadata ledger/katalog; belum ada diff DDL penuh atau rehearsal backup-restore Production.

### Langkah berikutnya
1. Lanjutkan UAT browser staging pada sesi Admin yang sudah tersedia; catat hasil per modul/role dan tandai yang belum aktif sebagai belum diuji.
2. Perbarui inventaris record tenant UAT dengan hitungan baca-saja. Tambahkan data sintetis hanya melalui UI/API staging, lalu buktikan relasi dan baca-ulang setelah refresh.
3. Uji build hosting terhadap commit `1223e12` dan environment staging; status domain pelanggan perlu bukti deployment dan smoke test terpisah.
4. Selesaikan pemeriksaan DDL/urutan migrasi dan rehearsal pemulihan Production sebelum menyimpulkan siap Production atau komersial.

**Status:** PR #189 sudah closed/merged dan semua job CI lulus. Produk masih belum dinyatakan siap go-live atau komersial; UAT browser, environment pelanggan, serta bukti Production tetap terbuka.

---

# Kesiapan Komersial dan Go-Live — ERP4 Pesantren

## Checkpoint terbaru — 21 November 2026, 19.24 WIB

### Source, Tahfidz, dan CI

- PR #185 telah **tergabung ke `main`** pada `3080422ffc552b82704da0941b574cf8d220b45a`; PR #186 pada `ee73543f75f79d9e9ca6666bb0959fb08ad6319f`; dan checkpoint pasca-UAT PR #187 pada `1365ba1e007c52c7b906f11fe29bfe5c44fbcc78`. PR #182 ditutup sebagai duplikat yang superseded oleh #185. Pencarian repo setelah merge #187 tidak menemukan PR terbuka.
- UAT browser sebelumnya pada preview Hostinger PR #185 dengan akun Ustadz sintetis VQE menunjukkan 2 santri, 1 halaqah, 3 setoran hari itu, cakupan target 2/2, satu panel leaderboard, dan peringkat 15 lalu 10 ayat unik. Riwayat setoran memakai nama Surah serta rentang ayat dari katalog. Tab preview yang tersedia sekarang kembali ke layar publik/masuk; UAT lanjutan perlu sesi login staging baru.
- Empat pemeriksaan lokal pada source aplikasi `c19f8c2` lulus: kontrak environment Compose (100 variabel tercakup, nilai secret kosong), konfigurasi deployment (31 nilai runtime publik dan 38 gerbang server fail-closed), graph runtime Supabase tanpa Firebase (169 modul, 26 rute Supabase, arsip impor ditutup), dan leaderboard Tahfidz (95 assertion database).
- CI PR #185 dan PR #186 lulus tiga job wajib: frontend/build guard, instalasi paket pelanggan, dan migrasi/API Auth/pgTAP. Tes database berjalan pada Supabase lokal terisolasi. Job Supabase Preview dilewati karena branch tidak ditautkan ke Supabase Branch.

### Staging dan Production

- Pemeriksaan baca-saja VQE `vqemuyzveuirlkvdggjd` saat ini menunjukkan status `ACTIVE_HEALTHY`, **165/165 pasangan versi dan nama migrasi** cocok dengan 165 file source, hingga `20270404000000_tahfidz_unique_ayah_projection_indexes`. Inventaris schema menemukan 180 tabel `public` dan semuanya melaporkan RLS aktif.
- Kecocokan ledger versi/nama dan RLS aktif bukan bukti checksum/DDL lengkap, ketepatan setiap policy, UAT seluruh modul, atau backup/restore cloud. Tidak ada migrasi atau baris data yang ditulis ke VQE pada pemeriksaan ini.
- PTSAS Production `ptsasgdvgrbdtgyqieie` terbaca `ACTIVE_HEALTHY` (PostgreSQL 17.11.0.003). Ledger baca-saja memuat **100 versi** sampai `20270316000000`. Dibanding 165 file migrasi source: **97 pasangan versi/nama cocok persis**, **3 nama ledger kosong** (`20261205000000`, `20261206000000`, `20270118000000`), dan **65 versi source tidak memiliki baris ledger** (mulai `20261207000000` sampai `20270404000000`). Tidak terlihat versi ledger di luar set versi source.
- Pembacaan ini hanya metadata versi/nama, bukan payload SQL, DDL aktual, policy, atau data aplikasi. Tidak ada migration/repair/data write ke PTSAS. Jangan menyusun rencana promosi dari jumlah ledger; tim backend tetap perlu membandingkan DDL/dependensi dan membuktikan restore sebelum rehearsal.

### Gerbang produk yang masih terbuka

- UAT browser lintas modul dan role belum lengkap; verifikasi leaderboard Ustadz bukan pengganti UAT Admin, Wali, Santri, keuangan, PPDB, Akademik, CBT/LMS, Storage, dan modul operasional lain.
- Clean install, upgrade, dan pemulihan pada VPS/on-premise pelanggan belum dibuktikan. Tes konfigurasi Compose lokal yang lulus hanya memverifikasi kontrak environment dan guard.
- Kesiapan Production masih memerlukan peninjauan DDL/migrasi dan bukti backup/restore oleh tim backend. Persetujuan UAT pengguna serta kesiapan operasional/komersial juga masih terbuka.
- **Produk keseluruhan belum dinyatakan siap go-live atau komersial.** Persentase total tidak dihitung karena cakupan dan bobot UAT lintas environment belum memiliki denominator terukur yang disepakati.

## Status otoritatif — 21 November 2026, 03.52 WIB

### Source dan hasil pengembangan

- Source `main` berada pada merge commit PR #178, `60d64d7c71685dcbfadb459519026ee7eeed8478`.
- PR #177 menyamarkan 105 penanganan error pada 25 modul; PR #178 menutup jalur error mentah pada tombol muat ulang pemesanan fasilitas dan menambahkan deteksi error kebijakan baris data pada pesan pelanggan.
- CI pada head PR #178, `6a7df37a27e01033641f8e2c8120d253d03504e1`, lulus 3/3 job: build frontend/Docker, instalasi paket pelanggan, serta migrasi, API auth, pgTAP, dan pengujian database di Supabase lokal terisolasi.
- PR #178 hanya mengubah source frontend, penyaring pesan, dan pemeriksaan otomatis. Tidak ada migrasi, perubahan data, Storage, hosting, atau Production.
- CI bukan UAT browser. Ia tidak membuktikan semua alur tampilan, setiap role, konfigurasi Hostinger, pemulihan cloud, atau kesetaraan skema Production.
- Pemetaan pesan error kini menjaga jalur UI yang dicakup agar tidak menampilkan error teknis provider. Ini bukan bukti bahwa seluruh teks di seluruh repository telah ditinjau secara visual.
- Runtime frontend aktif tidak memakai Firebase sebagai backend; guard CI memeriksa dependency produksi dan graph bundle. Arsip/kode Firebase legacy yang tidak aktif tetap ada di repository.
- Saya tidak menetapkan persentase akhir karena daftar penerimaan dan bobot UAT lintas environment belum disepakati secara terukur.

### Backend — pemeriksaan baca-saja terbaru

- Source `main` memuat 163 file migrasi hingga `20270402000000`.
- VQE staging `vqemuyzveuirlkvdggjd` memiliki 163 entri migrasi hingga versi yang sama; pemeriksaan sebelumnya menyebut ledger `upToDate`. Ini hanya membuktikan paritas ledger, bukan kesetaraan penuh DDL atau kelulusan modul.
- Inventaris VQE menunjukkan 179 tabel `public`, semuanya mengaktifkan RLS. Pemeriksaan per tenant pada 177 tabel dengan kolom `tenant_id` menemukan record pada 43 tabel di tenant UAT yang terdokumentasi; rincian dan kekosongan modul ada di [inventaris fixture VQE](UAT_VQE_FIXTURES_2026-11-20.md). Angka tersebut tidak membuktikan UAT UI lulus. Gunakan data yang sudah ada dan tambahkan hanya yang terbukti kurang.
- PTSAS Production `ptsasgdvgrbdtgyqieie` masih memiliki 100 entri ledger sampai `20270316000000`, dibanding 163 file source. Ada 63 versi source yang belum tercatat, termasuk tiga entri tanpa nama (`20261205000000`, `20261206000000`, `20270118000000`). Inventaris baca-saja menampilkan 162 tabel `public`, semuanya dengan RLS aktif.
- Perbandingan katalog terakhir mencatat 17 tabel source belum ada di PTSAS serta perbedaan kolom, constraint, foreign key, indeks, trigger, fungsi, dan ekspresi policy. Rincian: [audit rollout Production](../06_DATABASE/PTSAS_PRODUCTION_MIGRATION_ROLLOUT_AUDIT_2026-11-20.md). Ini bukan diff DDL lengkap atau bukti perilaku aplikasi.
- Production tidak diubah. Rehearsal migrasi, penjelasan tiga nama ledger kosong, dan bukti backup/restore tetap harus ditangani sebelum cutover; jangan mengejar jumlah ledger dengan menjalankan seluruh 63 migrasi.

### Produk dan UAT yang masih terbuka

- Fixture UAT sintetis yang terdokumentasi mencakup Data Induk, sebagian Asrama, target Tahfidz, dan Dokumen Digital; lihat [catatan fixture UAT VQE](UAT_VQE_FIXTURES_2026-11-20.md). UAT antarmuka lintas role serta alur lengkap PPDB, Keuangan, Akademik, CBT/LMS, dan modul operasional lain belum terbukti menyeluruh.
- VQE memiliki data di sejumlah tabel modul lain, tetapi belum dipastikan apakah record tersebut termasuk fixture UAT yang dimaksud atau berada pada tenant yang sama. Sebelum menambah data UAT, petakan tenant sasaran dan referensinya, gunakan fungsi aplikasi, lalu cek konflik/duplikasi.
- Matriks runtime berisi 38 gerbang server; nilai contoh di `.env.example` sengaja `false`. Aktifkan flag hanya untuk skenario staging setelah skema, Auth/tenant, izin, dan Storage siap. Lihat [matriks gerbang runtime](MODULE_RUNTIME_FLAG_MATRIX.md).
- UAT browser untuk role, navigasi, simpan-baca, transaksi, unggahan, sesi login, dan tampilan responsif belum lengkap. Gunakan [handoff UAT antarmuka](../05_ARCHITECTURE/FRONTEND_UAT_HANDOFF.md).
- Source Asrama memiliki pembungkus tema dan aturan permukaan berbasis token pada `src/index.css`. Tampilan Hostinger pada build terbaru belum diperiksa setelah PR #178; keluhan panel putih belum dapat dinyatakan selesai hanya dari pemeriksaan source.
- Commit serta konfigurasi Hosting/domain pelanggan belum diverifikasi cocok dengan `main` dan flag environment aktif. Build preview PR tidak membuktikan bahwa domain pelanggan sudah menyajikan commit yang sama.
- Bukti backup/restore yang ada berasal dari CI database lokal sintetis; pemulihan cloud staging dan Production belum dibuktikan.
- Kesiapan komersial self-hosted masih memerlukan clean install, upgrade, pemulihan database/Storage, dukungan operasional, kebijakan data/lisensi, dan pilot pesantren.

### Langkah berikutnya

1. Setelah operator aktif, lakukan UAT browser di VQE menggunakan Admin yang sudah ada; periksa tampilan Asrama pada build terbaru dan alur modul yang fixture-nya tersedia.
2. Petakan record VQE yang sudah ada per tenant sebelum membuat fixture tambahan; buat hanya yang kurang, untuk UAT sintetis, dan verifikasi melalui alur aplikasi.
3. Lengkapi UAT lintas role, modul, alur simpan-baca, upload privat, dan layar responsif; tandai hasil per skenario.
4. Tim backend menyelesaikan diff DDL Production, tiga nama ledger kosong, dan rehearsal pemulihan atas 63 versi migrasi yang belum tercatat.
5. Cocokkan build/flag domain pelanggan, lalu lakukan clean install/upgrade serta backup/restore pada environment target sebelum status rilis dinilai ulang.

**Status:** PR #177 dan #178 telah tergabung ke `main`; CI PR #178 lulus 3/3 job. Pengembangan source dan pengujian otomatis masih berlanjut. UAT browser, verifikasi hosting, backup/restore cloud, dan rekonsiliasi Production tetap terbuka; produk belum dinyatakan siap Production atau siap komersial.

## Addendum otoritatif — checkpoint 14 November 2026

Snapshot ini membedakan source aplikasi dari dokumentasi dan database live. Source aplikasi `main` tetap pada `b0824476cb6d0207925283f15cb6f0d2714e54a3`; commit `a168e48030c127cb0fe802f36e6e11f44e239d66` hanya menambahkan PR dokumentasi #119. PR #117 dan #118 juga hanya dokumentasi. Source memuat 150 file migrasi.

### Status backend live

- **PTSAS Production** memuat 100 baris ledger; 97 versi/nama cocok persis dengan source, 3 nama ledger kosong, 50 versi source belum tercatat, dan tidak ada versi ledger-only. Head ledger `20270316000000`; source tertua yang belum tercatat `20261207000000`. Selisih berada di tengah riwayat; tidak aman mengejar semuanya dengan `db push`.
- **VQE staging** memuat 150 baris ledger: 140 cocok, 6 file source belum tercatat, 4 versi bernama berbeda, dan 6 versi ledger tanpa file bernomor sama. Ada migrasi CBT 17–19 yang tidak punya file source bernomor sama.
- Inventaris live menampilkan **162 tabel PTSAS** dan **169 tabel VQE**; RLS aktif pada seluruh tabel `public` yang diperiksa. Katalog `quran_surahs` ada di VQE, tetapi belum ada di PTSAS. Ini belum membuktikan seluruh kebijakan RLS atau tiap endpoint memagari role dan tenant dengan benar.
- Laporan [rekonsiliasi Production](../06_DATABASE/PTSAS_PRODUCTION_RECONCILIATION_2026-11-14.md) dan [audit benturan versi PR](../06_DATABASE/OPEN_PR_MIGRATION_COLLISION_AUDIT_2026-11-14.md) berisi rincian dan langkah backend. Tidak ada DDL, baris data, atau berkas Storage yang diubah dalam checkpoint ini.

Kecocokan ledger Production adalah **97/150 (64,7%) versi dan nama**. Ini ukuran rekonsiliasi migrasi, bukan persentase penyelesaian fitur ERP.

### Status source dan PR

- PR #114 (validasi katalog Surah dan tab Tahfidz) serta #115 (pesan komersial lintas modul) memiliki CI hijau. Keduanya masih terbuka; UAT browser/visual belum dikonfirmasi.
- PR #116 (leaderboard bulanan Tahfidz) memiliki CI hijau pada head terbaru, tetapi masih draft. UAT Admin/Ustadz/Santri/Wali dan keadaan tanpa data masih diperlukan.
- PR #112 (CBT skala besar) CI-nya hijau, tetapi GitHub menandai cabang `dirty`; migrasi `20270321000000` berbenturan dengan PR #116. Cabang PR #92 kini diselaraskan ke head PR #91 dan indeks FK dipindahkan ke migrasi `20270330000000` setelah rangkaian Tahfidz `20270327000000`–`20270329000000`; CI pada head baru masih menunggu. Tidak ada database cloud yang diubah. PR #96–#102 tetap harus diperiksa terhadap source dan ledger sebelum merge.
- PR #1–#11 berstatus closed tanpa merge; PR #13 sudah merged sebagai cutover besar. Ini tidak membuktikan tiap perubahan lama telah hadir satu per satu. Pertahankan status lama dan port hanya logic yang terbukti belum ada melalui PR terpisah.

### Gerbang penyelesaian

Produk **belum siap dinyatakan go-live atau komersial**. Sebelum tim backend deploy, perlu:
1. menyelesaikan urutan PR dan versi migrasi tanpa benturan;
2. memeriksa DDL Production, tiga metadata ledger kosong, serta 50 versi yang belum tercatat satu per satu;
3. membuktikan backup dan restore Production;
4. merekonsiliasi staging ke satu source kanonis lalu rehearsal migrasi;
5. menyelesaikan UAT antarmuka dan simpan-baca peran/tenant untuk modul inti, Storage, responsif, dan instalasi target.

CI hijau pada database lokal sintetis adalah bukti source yang terbatas; CI tidak menggantikan UAT browser atau verifikasi Production. Tidak ada persentase total pengembangan yang dapat dibuktikan tanpa denominator fitur dan bukti UAT yang disepakati.

> **Status otoritatif — 11 November 2026.** Source `main` berada pada `fd937f4876aa1069500694b9bc20ec70eef8ee14` (merge PR #90), 140 file migrasi. CI pada SHA itu lulus 3/3 job di [run #42482785770](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/42482785770). PR #91 masih draft dan belum masuk `main`.
>
> Preflight baca-saja PTSAS Production `ptsasgdvgrbdtgyqieie` pada tanggal yang sama: PostgreSQL 17.11, ledger 47 versi sampai `20261206000000`, 45 versi cocok nama dan SQL-nya dengan source, 2 versi tanpa payload, 93 versi source belum tercatat, 119/119 tabel `public` ber-RLS dan FORCE RLS. Transaksi `READ ONLY` ditutup `ROLLBACK`. Tidak ada perubahan Production. Daftar selisih bukan rencana migrasi. Lihat [rekonsiliasi 11 November](../06_DATABASE/PTSAS_PRODUCTION_RECONCILIATION_2026-11-11.md) dan [handoff backend](BACKEND_TEAM_START_HERE.md).
>
> Ledger VQE 140/140 terakhir dibuktikan 8 November di [panduan UAT](../05_ARCHITECTURE/FRONTEND_UAT_HANDOFF.md). Sesi 11 November tidak membaca ulang VQE. UAT browser lintas role, backup/restore Production, dan instalasi host target belum lulus.
>
> Produk **belum dinyatakan siap deploy atau komersial**. Persentase terukur: **CI 3/3 job pada run #42482785770**. Angka ini bukan persentase penyelesaian seluruh ERP.

> **Arsip status — 8 November 2026, setelah PR #86.** Source utama `main` berada pada merge commit `c219bbb467e1d2db3385abcaa7b8b1ee14ef0ad9`. PR #86 memperbaiki konflik versi simpan Pengaturan Tenant dan sudah merged. PR #1–#11 tetap closed tanpa merge karena implementasi intinya digantikan source yang lebih baru.
>
> CI pada kandidat PR #86 (`c34fed60a41c0e13e37e03281b650abffcd58fc7`) lulus 3/3 job: build/runtime Docker dan guard frontend, migrasi/API/pgTAP, serta instalasi NPM pelanggan. [Hasil CI](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/42459060708). Supabase Preview dilewati. Job memakai Supabase lokal terisolasi dan fixture sintetis; ini bukan UAT browser penuh atau bukti Production.
>
> Pemeriksaan baca-saja staging VQE `vqemuyzveuirlkvdggjd` menunjukkan proyek aktif sehat, 139 migrasi sampai `20270307000000_tenant_settings_conflict_http_409`, dan definisi `save_tenant_system_settings` menggunakan `PT409`. Ini membuktikan keberadaan migrasi/fungsi tersebut pada VQE; bukan bukti seluruh DDL, modul UI, atau CRUD setiap role sudah lulus UAT.
>
> Akses baca Production PTSAS melalui konektor sesi itu ditolak. Snapshot operator terdahulu menyebut 47 entri ledger dan 119 tabel public dengan RLS + FORCE RLS. Angka ledger dan RLS itu kemudian diverifikasi ulang pada 11 November; lihat status otoritatif di atas.
>
> Produk **belum dinyatakan siap deploy atau komersial**. Login browser, matriks role/tenant menyeluruh, simpan-baca seluruh modul lewat UI, Storage di hosting target, tampilan responsif, dan clean install/restore di VPS/on-premise belum lulus UAT. Gunakan [checkpoint pengujian terkini](CHECKPOINT_2026-11-08_CI_AND_STAGING.md) dan [handoff backend](BACKEND_TEAM_START_HERE.md).
>
> Persentase terukur pada checkpoint ini: **CI 3/3 job (100% dari job wajib di run tersebut)**. Angka ini bukan persentase penyelesaian seluruh ERP; persentase keseluruhan tidak dihitung karena UAT, Production, dan penerimaan komersial belum memiliki denominator berbukti yang sama.

> Catatan checkpoint bertanggal setelah ringkasan ini merupakan arsip historis dan tidak menggantikan status otoritatif di bagian atas.

> **Pembaruan checkpoint — 6 November 2026, 23.08 WIB.** CI #1191 lulus 3/3 job pada source dokumen PR `602926c548410e2f6af2d0001701d5cf23fd0ece`; source aplikasi terakhir diuji tetap `c61825935c49b642d8bed08b16e7c428a73add15`. UAT browser, inventaris penuh Production, backup/restore yang terbukti, dan rehearsal/dry-run masih terbuka.
>
> VQE memiliki 136 migration ledger rows, dengan migration kamar aktif pada alias `20261106151606`; jangan menjalankan DDL ulang. MCP masih menolak baca ledger Production, dan tidak ada perubahan Production.
> [Checkpoint terbaru dan langkah operator](CHECKPOINT_2026-11-06_RESUME_STAGING.md).

> **Status terbaru — 6 November 2026, 22.58 WIB.** CI #1188 lulus 3/3 job pada head review `dfff6bbd13c10f115cf17b845f087b6ebcf84421`; bukti tersebut mencakup build/runtime, instalasi NPM, migration replay sintetis, API/Auth, pgTAP, Storage, dan backup/restore lokal CI. UAT browser dan cutover Production belum lulus.
>
> Read-only MCP terbaru mengonfirmasi VQE memiliki 136 ledger rows, dengan migration `student_room_assignment_reference_locks` tercatat sebagai alias `20261106151606` (source `20270304000000`); jangan mengulang DDL. PTSAS Production tidak disentuh, dan permintaan baca ledger terbaru ditolak connector. Operator perlu memberikan inventaris baca-saja terkini.
>
> Uji lokal tambahan lulus pada integration worktree yang berbeda dari head PR dan mengandung perubahan belum commit; karena itu hasilnya bersifat pendukung, bukan verifikasi release head. Build lokal lulus dengan peringatan ukuran chunk PDF sekitar 1,46 MB.
> [Checkpoint terbaru dan urutan tindakan](CHECKPOINT_2026-11-06_RESUME_STAGING.md).

> **Status terbaru — 6 November 2026, 22.50 WIB.** PR #40 masih terbuka untuk review. Source aplikasi terakhir yang diuji adalah `c61825935c49b642d8bed08b16e7c428a73add15`; CI #1187 lulus 3/3 pada head dokumentasi `58553c2e493d10cf35e0268a2d1e40a7bed064c8`. Run #1187 menguji build/runtime, instalasi NPM, migration replay sintetis, API/auth, pgTAP, Storage, backup/restore lokal CI, dan konkurensi. Hasil CI ini tidak sama dengan UAT browser atau verifikasi Production.
>
> Preview lokal 4179/3000 tidak aktif saat diperiksa. UAT login Admin/Wali dan modul di browser masih terbuka. VQE sudah menjalankan migration `20270304000000`, tetapi satu versi ledger masih alias `20261106151606`; jangan jalankan ulang DDL. PTSAS Production tidak disentuh, dan tetap menunggu inventaris penuh, backup/restore yang terbukti, rehearsal serta dry-run yang disetujui.
> [Checkpoint terbaru dan urutan tindakan](CHECKPOINT_2026-11-06_RESUME_STAGING.md).


> **Status terkini — 6 November 2026, 22.45 WIB.** Data operasional/angka di bagian bertanggal di bawah adalah snapshot historis dan tidak menggantikan status terbaru ini.
>
> - PR #40 `codex/menu-owner-placement-20261101` adalah source review aktif; kode terakhir diuji pada `c61825935c49b642d8bed08b16e7c428a73add15`. CI #1186 lulus 3/3 pada head dokumentasi terbaru `80990bca4f29ae71f6d2a1e0a1e6f4bd20d9f0d3`. PR #40 terbuka, siap ditinjau backend, belum merged.
> - Sidebar source memuat 25 modul rilis awal; PPOB/payment provider tetap dikecualikan. Izin role dapat menyembunyikan menu yang tidak diizinkan, dan gerbang runtime server tetap default mati. Menu atau rute yang terlihat tidak membuktikan API modul sudah UAT.
> - Migration `20270304000000_student_room_assignment_reference_locks` sudah aktif di VQE staging `vqemuyzveuirlkvdggjd`; ledger memakai alias `20261106151606`. Jangan jalankan ulang SQL. Rekonsiliasi metadata satu baris belum dilakukan.
> - VQE berpaket Supabase Free. Leaked-password protection memerlukan Pro menurut [dokumentasi Auth Supabase](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection); tidak ada upgrade atau biaya dilakukan.
> - PTSAS Production `ptsasgdvgrbdtgyqieie` tidak diubah. Snapshot yang tersedia memiliki 47 ledger version versus 136 file migration source; dua migration 20261031 terbukti memiliki objek DDL yang belum ada. Selisih 89 ledger bukan bukti bahwa semua DDL hilang, dan inventaris skema penuh, backup/restore, dry-run, serta rehearsal Production belum selesai.
> - UAT internal UI belum selesai: referensi AI Studio yang dapat dibuka menampilkan beranda PPDB dan login; tidak ada sesi Admin aktif untuk menguji dashboard/modul. Local preview `localhost:4179` dan `:3000` tidak sedang listening.
> - [Checkpoint terbaru, bukti, dan langkah berikut](CHECKPOINT_2026-11-06_RESUME_STAGING.md). Persentase yang dapat dibuktikan adalah CI 3/3; produk belum dinyatakan siap komersial atau Production cutover.
>

**Status:** dokumen penerimaan internal. Dokumen ini tidak menyatakan produk siap dijual atau siap produksi.
**Diperbarui:** 11 November 2026
**Jalur rilis utama:** PR #13, self-hosted, satu instalasi per pesantren.

## Kontrak produk

ERP4 Pesantren ditujukan sebagai software yang dipasang dan dioperasikan untuk pesantren, bukan SaaS multi-pelanggan yang dikelola vendor. Asumsi rilis awal adalah satu instalasi untuk satu pesantren. Backend, Auth, database, Storage, domain, secret, dan backup menjadi milik/lingkup instalasi tersebut.

Kolom `tenant_id` tetap menjadi batas data dan otorisasi di dalam instalasi. Keberadaannya tidak berarti semua pesantren akan ditempatkan pada satu database vendor. Dukungan beberapa pesantren dalam satu instalasi harus menjadi keputusan produk tersendiri.

**Batas rilis awal:** atas keputusan pemilik, PPOB, Layanan ekosistem, dan integrasi payment gateway dikeluarkan sementara. Provider belum dipilih dan tidak ada koneksi provider yang ditawarkan pada rilis awal. Modul disembunyikan dari navigasi dan tidak bisa dibuka melalui permission yang tersimpan sebelumnya. Finance tetap mendukung pencatatan serta verifikasi pembayaran manual; settlement otomatis belum termasuk.

Paket Docker ERP berkomunikasi dengan endpoint Supabase yang disediakan operator. Paket ini **belum membundel atau mengoperasikan seluruh layanan Supabase**. VPS dan on-premise berarti jalur deployment yang dituju, bukan bukti bahwa clean install di semua jenis server telah berhasil.

Pendapatan yang mungkin ditawarkan mencakup lisensi, jasa instalasi, migrasi yang disetujui pelanggan, pelatihan, pemeliharaan, dan dukungan. Harga, bentuk lisensi, periode update, SLA, dan cakupan support belum ditetapkan. Jangan menjanjikan layanan SaaS, operasi offline penuh, native Windows Server, Kubernetes, atau skala tertentu sebelum dirancang dan diuji.

## Status teknis berdasarkan bukti

- Runtime utama menggunakan Supabase; guard CI memastikan Firebase tidak masuk ke graph frontend aktif. Pada `main` `fd937f4`, build/runtime, instalasi NPM, dan migrasi/API/pgTAP lulus di [CI #42482785770](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/42482785770).
- CI menguji round-trip API sintetis untuk Akademik, CBT, LMS, HRIS, Koperasi, CRM, komunikasi, Laundry, Donasi/Wakaf, Dokumen, Kesehatan, Tahfidz, Perpustakaan, fasilitas, dan Urusan Umum; juga NIS/asrama bersamaan, PPDB, Finance/Storage, serta backup/restore lokal satu record sintetis. Guard memastikan seluruh 55 skrip test package dijadwalkan. Ini cakupan otomatis terpilih, bukan UAT semua form, alur, dan tombol di browser.
- PR #1–#11 ditutup tanpa merge karena implementasi utamanya digantikan source yang lebih baru. Tidak ada alasan untuk menggabungkan branch lama langsung ke `main`; lihat [audit paritas](../05_ARCHITECTURE/PR1_TO_PR11_PARITY_AUDIT_2026-10-30.md).
- Source `main` berisi 140 berkas migrasi. Bukti VQE 140/140 terakhir adalah 8 November dan belum diulang pada 11 November. Di Production, `save_tenant_system_settings` yang terpasang tidak memuat `PT409`.
- Preflight baca-saja Production 11 November mengonfirmasi 47 ledger, 45 kecocokan nama/SQL, 2 payload kosong, 93 versi source belum tercatat, dan 119/119 tabel public ber-RLS + FORCE RLS. Tidak ada perubahan Production. Backup/restore dan rehearsal tetap pekerjaan tim backend. Lihat [rekonsiliasi 11 November](../06_DATABASE/PTSAS_PRODUCTION_RECONCILIATION_2026-11-11.md).
- CI menggunakan Supabase lokal dan data sintetis. Login Admin/Wali di browser, semua CRUD/relasi UI, deployment clean-install ke VPS/on-premise, serta UAT hosting belum terbukti. Backup/restore lokal CI bukan backup/restore Production.
- Batas rilis awal tetap: PPOB/payment gateway tidak termasuk; Peer Review Tahfidz hanya teks dan dimoderasi Ustadz. Aplikasi berjalan sebagai container yang memakai Supabase eksternal; paket tidak membundel seluruh layanan Supabase. Harga, SLA, dukungan, dan ketentuan lisensi juga belum ditetapkan.
## Gerbang rilis komersial

### 1. Skema, relasi, dan transaksi

- Tim backend dapat menjalankan `npm run preflight:db-migrations` dari root source `main` untuk membandingkan versi, nama, dan statement migration dengan koneksi PostgreSQL read-only. Pastikan hostname menunjuk ke project target; jangan membagikan URL atau secret. Jika ada `HENTIKAN` atau mismatch, selesaikan rekonsiliasi sebelum rehearsal.
- Untuk Production, rekonsiliasi ledger dan schema PTSAS secara terpisah. Preflight 11 November menunjukkan 47 versi ledger dan dua entri tanpa metadata, sedangkan source `fd937f4` memiliki 140 migration. Selisih hitungan bukan instruksi untuk menerapkan migration atau mengubah ledger. Jangan tandai versi sebagai applied tanpa bukti schema.
- Sebelum penerapan, simpan backup yang dapat dipulihkan dan rehearsalkan seluruh urutan migration pada salinan/environment staging.
- Verifikasi signature dan definisi function, constraint, index, RLS, Storage policy, dan Data API grant terhadap source commit yang akan dirilis.
- Uji transaksi kritis: NIS unik bersamaan, onboarding PPDB-ke-santri, assignment kamar, pembayaran/jurnal, stok/dompet koperasi, buku dan peminjaman, sesi/setoran Tahfidz, serta idempotensi retry.
- Isi tenant baru melalui form dan workflow ERP. Tidak ada prasyarat salin data dari Firestore.

**Selesai jika:** source migration yang diuji sama dengan source release, tidak ada drift yang tidak dijelaskan, dan alur kritis berhasil pada fixture sintetis serta UAT staging.

### 2. Identitas dan keamanan

- Uji undangan Admin pertama, login, perubahan kata sandi awal, recovery, aktivasi Wali, pemetaan Wali–Santri, role, permission modul, tenant aktif, dan penghentian akses.
- Pastikan pengguna satu tenant tidak dapat membaca atau mengubah tenant lain, termasuk lewat endpoint server dan Storage.
- Rotasi secret Supabase dan password database yang pernah dibagikan melalui chat sebelum go-live. Buat key PII per instalasi, simpan di secret manager, dan uji bahwa pemulihan kunci cocok dengan backup terenkripsi.
- Uji rate limit, audit trail, session expiry/revocation, header proxy, upload MIME/ukuran, dan penolakan akses langsung ke bucket privat.
- Jangan mengirim service-role/secret key ke browser, bundle, log, atau repository.

**Selesai jika:** matriks role × tenant lulus pada staging dan seluruh secret production dibuat/dirotasi serta dicatat oleh operator, tanpa menaruh nilainya di dokumen ini.

### 3. Paket instalasi dan portabilitas

- Verifikasi image dengan versi tetap pada Linux VM/VPS bersih dan satu VM/on-premise yang mewakili calon pelanggan.
- Pastikan URL Supabase dapat dijangkau dari browser pengguna dan container server; TLS, DNS, reverse proxy, port, persistent volume, Storage, SMTP, dan secret dikonfigurasi per instalasi.
- Buktikan image yang sama dapat dipindahkan antarenvironment dengan konfigurasi runtime; jangan mengandalkan akun AI Studio, GitHub Actions, atau project Supabase milik pembuat.
- Simulasikan upgrade dan pemulihan database **serta Storage** ke host kedua dengan kunci dan konfigurasi tujuan yang benar.
- Tentukan dukungan arsitektur CPU, versi Docker/Linux, ukuran resource, akses internet keluar, dan provider Supabase yang secara eksplisit diuji.

**Selesai jika:** operator dapat install, upgrade, dan restore sesuai runbook di dua environment target tanpa kehilangan file atau relasi.

### 4. Operasi dan tanggung jawab layanan

Sebelum menjual layanan, tetapkan secara tertulis:

- siapa mengelola OS, patch keamanan, Docker, database, Storage, SMTP, domain/TLS, backup, monitoring, incident response, dan biaya infrastruktur;
- kebijakan backup/retensi/enkripsi, lokasi backup, pemilik kunci, restore drill, target RPO/RTO, dan jalur eskalasi;
- proses upgrade, compatibility window, release notes, rollback/forward-fix, masa pemeliharaan versi, serta dukungan saat pelanggan menolak update;
- kepemilikan/ekspor/penghapusan data dan prosedur serah-terima ketika kontrak berakhir.

Jangan menjanjikan SLA ketersediaan pada instalasi yang dikelola pelanggan jika tim tidak mengelola monitoring, backup, patch, dan on-call yang diperlukan SLA itu.

### 5. Pilot dan penawaran

- Jalankan pilot pada pesantren yang mewakili ukuran dan kesiapan IT yang ditargetkan.
- Ukur onboarding, waktu penyelesaian alur harian, error, kebutuhan bantuan, restore, kapasitas, dan biaya support.
- Simulasikan volume serta konkurensi berdasarkan data calon pelanggan; tetapkan batas skala setelah hasil beban dan pemantauan tersedia.
- Putuskan lisensi, harga, jumlah instalasi, biaya instalasi/pelatihan, masa update, support, perubahan khusus, garansi, dan tanggung jawab insiden.
- Siapkan demo sintetis dan materi penawaran yang tidak memuat data pribadi maupun klaim kemampuan yang belum dibuktikan.

**Selesai jika:** pilot dapat dioperasikan dan dipulihkan; biaya dan kebutuhan dukungan diketahui; model lisensi/support disetujui; serta klaim penawaran cocok dengan kemampuan yang diterima pada pilot.

## Urutan kerja yang disarankan

1. VQE `vqemuyzveuirlkvdggjd` adalah staging terisolasi; pemeriksaan terakhir menunjukkan 139 migration sampai `20270307000000`. Lanjutkan UAT browser dengan fixture sintetis dan verifikasi alur role/tenant serta simpan-baca modul. PTSAS `ptsasgdvgrbdtgyqieie` tetap Production dan tidak disentuh.
2. Untuk Production, baca ulang ledger dan katalog secara terpisah melalui akses yang disetujui, rekonsiliasi dua entri ledger tanpa metadata, lalu rancang rehearsal yang dapat dipulihkan. Jangan jalankan migration Production hanya untuk menyamakan hitungan.
3. Jalankan UAT Auth, role/tenant, modul kritis, Storage, dan error recovery pada staging.
4. Lakukan clean install, upgrade, dan pemindahan host pada VPS Linux serta VM on-premise representatif.
5. Selesaikan rotasi secret, operasi/support, lisensi, pilot, dan sizing beban.
6. PR #13 sudah merged sebagai baseline source. Tim penerapan menjalankan rehearsal target, deployment, dan UAT; versi rilis/penjualan tetap menunggu seluruh gerbang di atas lulus.

## Perkiraan checkpoint

Checkpoint terukur: VQE ledger **139 migration hingga `20270307000000`**; CI **3/3 job** pada kandidat PR #86. Persentase keseluruhan fitur belum dapat dihitung dengan bukti yang tersedia. UAT browser, validasi instalasi pelanggan, dan rekonsiliasi Production masih terbuka.



## Addendum verifikasi terbaru — 31 Oktober 2026

Catatan di atas yang menyebut VQE 110/110 dan mencatat konfigurasi Production berasal dari snapshot sebelumnya. Kondisi dan batas bukti setelah pemeriksaan terbaru:

- PR #38 tetap terbuka dalam status Draft. Source `main` pada base PR memiliki 110 migrasi sampai `20270207000000`; VQE staging memiliki 112 sampai `20270209000000`, sehingga staging memuat dua migrasi PR #38 yang belum ada di `main`.
- Integrasi GitHub VQE telah diputus. Label dashboard `main / PRODUCTION` masih tampil dan tidak menunjukkan kesiapan cutover.
- Upaya baca-saja terbaru ke PTSAS untuk metadata proyek, ledger migration, dan daftar tabel ditolak oleh konektor. Maka angka dan konfigurasi PTSAS di snapshot terdahulu tetap historis; status live skema/ledger dan deployment Production belum terverifikasi ulang. Tidak ada perubahan pada PTSAS.
- CI PR #38 run [41162313076](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/41162313076) lulus 2/2 job, dengan Supabase Preview dilewati. VQE masih tidak memiliki fixture Auth/tenant/PPDB; UAT Wali dan isolasi tenant belum dilakukan.
- Untuk **cakupan PR #38 saja**, implementasi, CI, dan penerapan/review skema staging sudah lulus; UAT adalah satu gerbang tersisa (3 dari 4, sekitar 75%). Ini bukan persentase penyelesaian keseluruhan ERP atau kesiapan komersial.


## Addendum status terbaru — 31 Oktober 2026

Addendum ini menggantikan angka dan status staging/PR pada addendum sebelumnya.

- PR #38 masih Draft/Open. `main` pada base PR (`e9e65e3e8b9d05d126a6150ce726f720722839c5`) memiliki 110 migration sampai `20270207000000`; PR #38 menambahkan lima migration. VQE staging mencatat 115 sampai `20270212000000`.
- CI terbaru [run 41167881103](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/41167881103) lulus 2/2 job pada head branch terkini `9e939d87b3285dd1cb92e34974b7010545158a20`. Cakupan termasuk build/Docker/Compose, rehearsal migration, pgTAP, API auth/tenant, Storage, dan backup/restore. Skrip inventaris PTSAS hanya SELECT metadata; query-querynya telah divalidasi pada VQE staging dan belum dijalankan pada PTSAS Production.
- Integrasi GitHub VQE sudah terputus. Label dashboard `main / PRODUCTION` tetap label internal Supabase; VQE tetap dipakai sebagai staging sesuai keputusan pemilik.
- UAT UI Wali PPDB (login, akses tagihan kandidat, unggah bukti, onboarding, dan isolasi tenant) belum dilakukan. Staging tidak memiliki fixture tenant/Auth/kandidat/tagihan persisten; pembuatan fixture masih menunggu persetujuan. CI dan pgTAP tidak menggantikan UAT UI.
- Konektor saat ini menolak baca PTSAS Production. Snapshot ledger/katalog lama harus dianggap historis sampai tim backend/operator menjalankan [inventaris baca-saja](../06_DATABASE/PTSAS_PRODUCTION_READ_ONLY_RECONCILIATION.sql) pada ref yang benar. Auto-deploy Production tetap harus OFF sampai rekonsiliasi dan backup dipulihkan.
- **Progres checkpoint PR #38: 75% (3 dari 4 gerbang internal: implementasi, CI, dan penerapan skema staging selesai; UAT UI tersisa).** Angka ini hanya untuk patch PR #38, bukan keseluruhan ERP, kesiapan komersial, atau kelayakan deployment.
- Tim backend dapat mulai review PR #38 dan menyiapkan jadwal UAT. Jangan merge PR atau menerapkan migration ke PTSAS sebelum UAT dan rekonsiliasi Production selesai.

## Addendum verifikasi staging dan gerbang UAT — 31 Oktober 2026

Bagian ini menggantikan status UAT/CI lama di addendum sebelumnya. Catatan historis lain tetap berlaku bila tidak bertentangan.

- **PR #38 tetap Draft/Open.** Source code pada commit `2ba3cdb362aba2a6fa8eaafdd60c5142ea0814f7` lulus CI [run 41168200484](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/41168200484), 2/2 job. Head PR sesudahnya berisi pembaruan dokumentasi; jangan menganggap UAT UI sudah lulus.
- **VQE staging** aktif sehat dengan 115 migration sampai `20270212000000`. Inventaris langsung saat checkpoint ini menunjukkan 161 tabel `public`, semuanya RLS aktif, dan tidak ada baris operasional pada tabel-tabel tersebut.
- Fixture sintetis tenant, akun Auth, profil Wali, kandidat, tagihan, relasi, request, dan objek Storage pernah dibuat untuk UAT atas persetujuan pemilik, lalu dihapus atas persetujuan pemilik. Tidak ada fixture atau akun Wali UAT yang persisten sekarang; pernyataan sebelumnya bahwa pembuatan fixture masih menunggu persetujuan sudah tidak berlaku.
- Source frontend PR lulus guard Supabase-only pada 92 modul; 26 route Supabase aktif dan 26 route migrasi lama tertutup. Guard konfigurasi deployment juga lulus (30 nilai runtime publik, 37 gerbang server fail-closed); guard schema API internal lulus. Firebase masih tercantum dalam source legacy/devDependency, tetapi tidak berada dalam import graph runtime aktif yang diuji.
- Supabase Advisor melaporkan 156 temuan INFO `rls_enabled_no_policy` pada tabel backend-only. Ini perlu tetap dicocokkan dengan grant API dalam review backend/Production; tidak ada perubahan pada PTSAS Production dalam UAT ini.
- Preview lokal `http://localhost:4179` berhasil memuat aplikasi dan hanya menerima URL serta publishable key VQE. Worktree tidak memiliki `SUPABASE_SECRET_KEY` VQE atau `PUBLIC_PPDB_TENANT_ID`; karena itu login melalui aplikasi, tagihan Wali, upload endpoint, onboarding, dan isolasi tenant melalui antarmuka belum teruji.
- Tim backend perlu menyediakan konfigurasi VQE khusus melalui secret manager atau `.env` lokal yang diabaikan Git. Jangan memakai konfigurasi PTSAS Production. Variabel PII harus berupa dua kunci independen yang dibuat dari nilai acak 32 byte (64 karakter hex), disimpan server-side, dan tidak dikirim melalui chat atau dimasukkan ke bundle.
- Setelah konfigurasi VQE tersedia, buat ulang fixture sintetis untuk UAT UI, jalankan login/tagihan/unggah/onboarding/isolasi tenant, lalu hapus fixture dan verifikasi jumlahnya kembali nol. PTSAS tetap tidak disentuh.

**Progress checkpoint PR #38 tetap 75% (3/4 gerbang internal);** angka ini hanya cakupan PR, bukan persentase keseluruhan ERP atau kesiapan komersial. UAT UI, rekonsiliasi Production, rotasi secret Production, dan clean-install/upgrade/restore di environment pelanggan masih terbuka.


## Addendum kesiapan Auth dan callback — 31 Oktober 2026

- Kode server recovery Admin kini meneruskan `PUBLIC_APP_URL` ke Supabase Auth. Regression test `test:auth-recovery-redirect` lulus lokal dan terdaftar di CI.
- GitHub Actions [run 41175465787](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/41175465787) lulus 2/2 job pada PR head dokumentasi terbaru `4cb142edfd7e18563c49f8396b0388b9ee551738`; source code yang diuji mencakup perubahan recovery redirect pada `ed8d536ba3c7f638be357db9c2f7164435af88c3`.
- Pemeriksaan dashboard Auth Production menunjukkan Site URL `http://localhost:3000` dan belum ada Redirect URLs. Akun Admin sudah berstatus **Confirmed** dan terakhir masuk pada 31 Oktober 2026 pukul 12.19. Verifikasi email berhasil; browser gagal membuka tujuan localhost karena aplikasi tidak tersedia pada origin/port itu.
- URL Auth Production belum diubah. Sebelum email Auth dikirim kepada pengguna produksi, operator harus menetapkan domain HTTPS hosting dan menambahkan hanya redirect aplikasi yang tepat. Jangan memakai nilai localhost sebagai URL pelanggan.
- UAT UI Wali pada VQE tetap belum terbukti karena konfigurasi secret server dan tenant UAT belum tersedia. PR #38 tetap Draft/Open dengan progress khusus PR **75%** (implementasi, CI, dan skema staging lulus; UAT UI tersisa). Persentase keseluruhan ERP belum dihitung.


## Addendum pemeriksaan menu, transfer data, dan runtime — 31 Oktober 2026

Addendum ini mencatat bukti setelah perubahan paritas menu dan CSV pada PR #39. Nilai di bawah hanya menggambarkan checkout/branch dan project staging yang disebut; bukan status Production atau seluruh ERP.

- PR #39 Draft/Open, tiga commit, head `ba71a3018375330c12bd39c76d994501c10c9258`, ditumpuk di atas head PR #38. Perubahan belum masuk `main`.
- Audit source memetakan 26 modul ke menu dan route Supabase. Pada Data Induk, tab yang dulu disembunyikan karena belum punya kontrak Supabase penuh kini ditandai dan diarahkan ke modul terkait; Pemesanan Fasilitas serta Peta Struktur ditampilkan lagi pada runtime Supabase. Jejak Audit belum memiliki sumber tenant Supabase yang setara. Ini belum membuktikan kesetaraan seluruh formulir lama.
- Profil Admin aktif yang dibaca di VQE memiliki `module_permissions = {}`; pada kebijakan kode saat ini, ini menggunakan izin dasar role Admin tenant dan bukan deny override per modul. Jadi, untuk profil tersebut, tab Data Induk yang tidak muncul sebelumnya berasal dari pembatasan runtime tab, bukan daftar izin eksplisit. Pengaturan global tetap khusus SuperAdmin.
- Guard runtime Supabase-only lulus untuk 96 modul yang dicapai dari `src/main.tsx` dan mengonfirmasi 26 route Supabase serta penutupan 26 route migrasi lama. Kode Firebase lama masih ada di file legacy/dev dependency, tetapi tidak masuk graph frontend aktif; Firebase bukan runtime dependency produksi.
- VQE ledger kini berisi 116 migration, termasuk `20261031104213_master_data_import_create_only`, versi yang dicatat saat migration PR #39 diterapkan. RPC tersebut hanya bisa dipanggil `service_role`; `anon` dan `authenticated` ditolak. Uji transaksi create/duplicate menghasilkan `created` lalu `already_exists`, kemudian rollback; jumlah record struktur kembali 0.
- `npm run lint`, `npm run build`, `npm run test:master-data-transfer-csv`, `npm run test:migration-preflight`, `npm run test:supabase-runtime-no-firebase`, pemeriksaan RBAC, pagination, dan no-browser-drafts lulus secara lokal. Supabase Preview CI dilewati dan GitHub Actions belum melaporkan run untuk head PR #39.
- UAT browser untuk login, impor/ekspor, role/tenant, dan keterkaitan lintas modul belum berjalan. Preview lokal belum dibuktikan menunjuk ke VQE dan tidak boleh dianggap aman untuk tulis. Konfigurasi server khusus VQE, tenant UAT, dan dua kunci PII server-side perlu dipastikan oleh tim backend sebelum UAT.
- **PR #39 sekitar 75% pada lingkup patch ini**: implementasi, pemeriksaan lokal, dan pemeriksaan RPC staging selesai; UAT browser, Supabase Preview/CI, dan tinjauan backend masih menunggu. Persentase ini bukan progres keseluruhan ERP atau kesiapan go-live.
- PTSAS Production tidak disentuh. Rekonsiliasi ledger/schema Production, rotasi secret, backup/restore, clean install VPS/on-premise, UAT pelanggan, dan penerimaan komersial tetap terbuka.

## Addendum tindak lanjut menu yang hilang — 31 Oktober 2026

- Pada mode runtime Supabase, seluruh lima tab Data Induk dan kategori lama kini tetap terlihat. Santri, Gedung, Kamar, Kelas, Peta Struktur, dan Pemesanan Fasilitas memakai tampilan yang memiliki sumber Supabase. Wali Santri, Guru/Asatidz, Pegawai, Alumni, Kurikulum/Mata Pelajaran, Yayasan/Kampus, dan Halaqah memberi tautan ke modul pemilik datanya.
- Jejak Audit sekarang menampilkan status belum tersedia karena belum ada sumber API tenant Supabase. Data contoh/lokal tidak ditampilkan sebagai log operasional. Aksi tambah dan Scan QR disembunyikan pada kategori yang hanya mengarahkan ke modul lain; tautan modul tetap mematuhi izin akun.
- Daftar izin Admin yang secara eksplisit ditolak dibuka pada Sidebar agar menu tersembunyi dapat diketahui. Aturan RBAC tidak dilonggarkan.
- Pemeriksaan paritas sekarang memeriksa bahwa setiap rute modul memiliki tujuan navigasi Sidebar, termasuk Analitik. `npm run lint`, build, `npm run test:supabase-runtime-no-firebase`, `npm run test:rbac-permissions`, dan `npm run test:master-data-transfer-csv` lulus. Build masih memberi peringatan ukuran chunk besar dan komentar dependensi yang diabaikan Rollup.
- Ini memulihkan visibilitas dan jalur navigasi; bukan klaim bahwa seluruh kemampuan legacy sudah memiliki kesetaraan backend. UAT browser VQE dan tinjauan backend masih diperlukan. PR #39 tetap Draft sampai gerbang tersebut selesai; Production PTSAS tidak disentuh.


## Addendum rekonsiliasi staging dan Production — 23 November 2026

Bagian ini menggantikan angka ledger, katalog, dan status PR terdahulu jika berbeda. Pemeriksaan Supabase dilakukan baca-saja; tidak ada isi record aplikasi yang dibaca dan tidak ada perubahan database.

### Status source dan ledger

- Source of truth adalah branch `main`, commit `59bca548995862922527140b93695181752fde04`. Pemeriksaan GitHub menemukan **0 PR terbuka**.
- Repo berisi **167 file migrasi SQL** dan VQE staging mencatat **167 versi**. Nomor versi source dan ledger VQE cocok seluruhnya.
- PTSAS Production mencatat **100 versi**, terbaru `20270316000000` (`communication_ops_runtime`). Ada **67 versi** yang sudah ada di source/VQE tetapi belum tercatat di Production; tidak ditemukan versi Production yang tidak ada di VQE/source.
- Tiga baris ledger Production tidak mengembalikan nama: `20261205000000`, `20261206000000`, dan `20270118000000`. VQE mencatat nama untuk ketiga versi tersebut.
- Selisih ledger adalah bukti Production tertinggal dari source/staging, bukan izin untuk menerapkan migrasi. Tidak ada migration, repair, atau perubahan data Production yang dijalankan.

### Perbandingan katalog schema `public`

- VQE: **182 tabel**; PTSAS: **162 tabel**. Semua tabel yang terdaftar pada kedua project mengaktifkan RLS.
- **162 tabel** ada di kedua project; **20 tabel** hanya ada di VQE; tidak ada tabel yang hanya ada di PTSAS.
- Pada 162 tabel bersama, **20 tabel** berbeda pada metadata kolom atau foreign key. Pemeriksaan ini tidak membandingkan seluruh definisi DDL, policy RLS, grant, indeks, trigger, fungsi, Storage, atau perilaku aplikasi.

Hasil ini belum membuktikan backup Production dapat dipulihkan, seluruh policy/route aman, atau cutover layak dilakukan. Tim database perlu meninjau DDL aktual dan menjalankan rehearsal pemulihan sebelum cutover Production.

### Flag runtime Hostinger staging

- Operator melaporkan 11 flag server untuk PPDB, Keuangan, UKS, Koperasi, Multi-Unit, HRIS, Pemesanan Fasilitas, Aset GA, Donasi, dan Marketplace tidak terlihat pada Environment Variables hPanel. Pada `.env.example`, nilai contoh flag tersebut `false`.
- Karena sesi computer-use gagal dimulai, keberadaan dan nilainya di hPanel belum dapat diverifikasi. Tidak ada flag yang diubah. Nilai default `false` menjaga API modul tetap tertutup; tampilan “Fitur ini belum tersedia saat ini” konsisten dengan gate yang belum aktif.
- Sebelas nama server yang dilaporkan hilang bukan daftar lengkap gerbang fitur. Untuk PPDB administrasi, pasangkan `SUPABASE_PPDB_RUNTIME_ENABLED` dengan `VITE_SUPABASE_PPDB_RUNTIME_ENABLED`. Pendaftaran PPDB publik adalah alur terpisah dengan `SUPABASE_PUBLIC_PPDB_RUNTIME_ENABLED`, `PUBLIC_PPDB_ENABLED`, dan `PUBLIC_PPDB_TENANT_ID`; jangan mengaktifkannya sebagai efek samping.
- Beberapa modul lain juga memerlukan pasangan flag UI atau lebih dari satu gerbang (misalnya onboarding dan dokumen). Gunakan [matriks flag modul](MODULE_RUNTIME_FLAG_MATRIX.md) sebagai daftar sumber; jangan menyalin satu daftar flag lalu mengaktifkan semuanya.
- Flag harus diaktifkan **satu kelompok pada satu waktu** di staging setelah prasyarat migrasi, tenant/profil, role, RLS, Storage (bila dipakai), dan UAT kelompok itu siap. Jangan mengaktifkan seluruh flag sekaligus atau menyalinnya ke Production.

### Tindakan lanjutan

1. Selesaikan UAT staging per modul dan catat bukti baca/tulis, izin role, isolasi tenant, validasi, serta alur gagal.
2. Tim database meninjau 67 migrasi yang tertinggal, tiga nama ledger kosong, perbedaan katalog, DDL aktual, dan bukti backup/restore. Jangan menjalankan `db push` atau migration repair massal ke PTSAS.
3. Setelah semua gerbang Production disetujui pemilik database, rencanakan cutover terpisah dari aktivasi flag aplikasi. Production tetap tidak berubah pada pemeriksaan ini.


## Kesiapan data sintetis UAT di VQE — 23 November 2026

Pemeriksaan `list_tables` baca-saja mencakup metadata schema `public`; **tidak membaca isi record dan tidak menulis data**. Hasil menyebut 182 tabel. Kolom jumlah baris dari katalog adalah perkiraan, bukan hitungan transaksi yang pasti. Ringkasan berikut menghitung tabel berawalan modul dengan estimasi positif dibanding jumlah tabel dalam kelompok awalan tersebut.

| Modul | Tabel dengan estimasi positif / tabel pada kelompok |
| --- | ---: |
| PPDB | 6 / 9 |
| Data Induk | 4 / 6 |
| Tahfidz | 11 / 13 |
| Asrama | 12 / 18 |
| Akademik | 2 / 8 |
| CBT | 4 / 7 |
| LMS | 5 / 14 |
| Keuangan | 0 / 9 |
| UKS | 0 / 6 |
| Koperasi | 1 / 11 |
| Perpustakaan | 5 / 7 |
| Marketplace | 0 / 7 |
| Donasi dan Wakaf | 0 / 5 |
| SDM | 0 / 7 |
| Pemesanan Fasilitas | 0 / 3 |
| Dokumen Digital | 4 / 4 |
| Alumni | 2 / 2 |
| CRM | 0 / 6 |
| Laundry | 3 / 4 |
| Komunikasi | 1 / 8 |

Ini hanya indikasi kesiapan data; estimasi nol tidak membuktikan modul rusak, dan estimasi positif tidak membuktikan record dapat dibuka lewat aplikasi. UAT tetap bergantung pada runtime flag, sesi role yang sesuai, serta jalur API dan tenant yang aktif.

### Rencana pengisian fixture

- Setelah runtime flag VQE diperiksa di hosting, pilih satu modul dan aktifkan hanya gerbang yang diperlukan menurut [matriks flag modul](MODULE_RUNTIME_FLAG_MATRIX.md).
- Buat fixture sintetis melalui form atau API aplikasi yang didukung agar validasi domain, penomoran, audit, dan foreign key berjalan sebagaimana penggunaan normal. Hindari insert langsung ke tabel dengan hak istimewa.
- Pastikan setiap fixture berada pada tenant uji dan tidak memakai identitas nyata. Uji alur baca-simpan-baca serta penolakan akses role/tenant yang tidak berhak.
- Jangan mengaktifkan modul hanya karena ada tabelnya. Jika gerbang staging belum terverifikasi, tunda fixture modul itu; Production tidak menerima fixture UAT.

Tidak ada data sintetis baru yang dibuat pada pemeriksaan ini.

## Checkpoint pasca-merge PR #238 — 23 November 2026

- PR #238 (https://github.com/hamdanfaiz/ERP4-Pesantren/pull/238) sudah merged ke `main` pada `9b9ad49b82671553458d14efbfa5d5ad95910c5b`. CI pasca-merge lulus **4/4**: Supabase Preview, build frontend/Firebase bundle guard, migrasi/API Auth/pgTAP, dan instalasi NPM lingkungan pelanggan.
- Pemeriksaan ledger baca-saja sekarang mencocokkan **167/167** file migrasi source dengan VQE; versi terbaru `20270405000000`. PTSAS Production mencatat **100** versi sampai `20270316000000`; **67** versi source belum tercatat dan ada tiga nama kosong (`20261205000000`, `20261206000000`, `20270118000000`). Tidak ada versi Production di luar source/VQE.
- CI mengulang migrasi pada Supabase lokal terisolasi dan meluluskan tes migrasi historis, API/Auth dan isolasi tenant, transaksi ID/kamar, Tahfidz dan leaderboard, Keuangan, Storage privat, Dokumen Digital, serta backup/restore lokal. Ini bukan bukti UAT browser semua modul atau pemulihan backup Production.
- Nilai Environment Variables hPanel staging tetap **belum terverifikasi**. Helper computer-use sebelumnya gagal dimulai dengan `failed to write kernel assets: The system cannot find the path specified. (os error 3)`; tidak ada variabel hosting yang diubah. Source menyediakan 11 gate server yang disebut operator; PPDB administrasi juga memerlukan `VITE_SUPABASE_PPDB_RUNTIME_ENABLED`. Lanjutkan verifikasi/aktivasi satu kelompok pada satu waktu setelah prasyarat dan UAT modulnya lulus.
- PTSAS Production tidak diubah. Langkah tersisa: periksa nilai flag di hPanel staging, jalankan UAT baca-simpan-baca per modul dengan fixture sintetis melalui aplikasi, lalu tim database menyelesaikan rekonsiliasi DDL, urutan promosi, dan bukti restore Production sebelum cutover.



## Checkpoint UAT HRIS inti di VQE — 24 November 2026

UAT baca-simpan-baca dilakukan pada preview staging Hostinger yang terhubung ke VQE dengan sesi Admin UAT. Seluruh catatan yang dibuat di bagian ini sintetis; Production PTSAS tidak disentuh.

- Katalog jabatan terbuka melalui tombol **Tambah**. Pilihan jabatan `MUDIR` muncul pada formulir pegawai; tidak ada jabatan referensi baru yang dibuat.
- Satu pegawai uji dibuat dengan jabatan `MUDIR` dan unit `Unit UAT Pesantren`. Nomor pegawai terbit otomatis. Daftar tetap menampilkan pegawai setelah modul dimuat ulang.
- Kehadiran pegawai uji pada 24 November 2026 dengan status Hadir, pukul 07.00–15.00 berhasil disimpan dan muncul setelah data dimuat ulang.
- Permohonan cuti tahunan sintetis untuk 25–26 November 2026 berhasil disimpan dan tampil berstatus Menunggu. Keputusan persetujuan tidak dijalankan.
- Hasil ini membuktikan alur dasar direktori pegawai, relasi jabatan/unit, kehadiran, dan pencatatan cuti pada build staging yang diamati. Pengujian ini tidak membuktikan isolasi lintas tenant/role, pemrosesan bersamaan, atau kesiapan keseluruhan HRIS.

### Batas fitur HRIS yang ditemukan

- Tab **Pelacakan Langsung** menampilkan ringkasan kehadiran terakhir dan menyatakan bahwa pelacakan lokasi belum tersedia. Fitur ini bukan pelacakan GPS.
- Tab **Jadwal Shift**, **Penggajian**, **Kinerja**, dan **Rekrutmen** belum memiliki model data/API tersendiri pada pemeriksaan source dan katalog staging sebelumnya. Tab yang terlihat bukan bukti fungsi tersebut telah siap. Implementasi memerlukan skema tenant, RLS, API tervalidasi, relasi, dan pengujian sebelum boleh dinyatakan tersedia.
- Staging kini menyimpan satu pegawai, satu catatan kehadiran, dan satu permohonan cuti sintetis untuk melanjutkan UAT. Jangan menyalin fixture ini ke Production.

Tidak ada perubahan source aplikasi, flag hosting, migrasi, atau database Production pada checkpoint ini.

## Checkpoint audit PR terbuka dan verifikasi lokal — 29 November 2026

Status berikut dibaca dari GitHub pada 29 November 2026; daftar ini hanya mencakup PR yang terbuka saat pemeriksaan.

| PR | Status | Bukti CI | Gate yang masih tersisa |
| --- | --- | --- | --- |
| [#320 — Hak izin per akun pada tab, tindakan, dan data](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/320) | Open / Draft | Run `46232847358` lulus 3/3 job pada head remote `0edaa4b6fe44204f0d0d916be3e158b39b254e61`. | UAT simpan–muat ulang override akun dan penolakan API pada role/tab/kelompok data yang dicabut belum dibuktikan. PR head bukan kandidat worktree lokal `fd949888cbb98f93c6faea1cb01f875bc9f172b0`; perubahan lokal belum di-commit/push sehingga tidak dicakup CI tersebut. |
| [#319 — Perbaikan pengalihan pemulihan kata sandi Admin](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/319) | Open | Run `46115091074` lulus 3/3 job pada head `0e1c0d05b4051bb3cb9272f5a33ae1b3b7460869`. | Body PR meminta validasi memakai tautan pemulihan baru pada preview PR; tautan lama sudah kedaluwarsa. Jangan anggap login yang pernah berhasil pada tautan lain membuktikan build PR ini. |
| [#316 — Urutkan autosave jawaban CBT sebelum pengumpulan](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/316) | Open / Draft | Run `46107160655` lulus 3/3 job pada head `dcdd2f7c3f48968ed8595b1e77bfdf4639c8badd`. | UAT peserta belum membuktikan login, mulai ujian, simpan jawaban, tunggu sinkronisasi terakhir, kumpulkan, dan lihat hasil. Supabase Preview dilewati; fixture sesi dan tugas ada di VQE staging, bukan Production. |

### Validasi lokal pada kandidat worktree

- Branch lokal: `codex/rbac-user-feature-hierarchy-20261129`, HEAD `fd949888cbb98f93c6faea1cb01f875bc9f172b0`, dengan perubahan lokal yang belum di-commit.
- `npm run test:rbac-permissions`, `npm run test:api-route-auth-policy`, `npm run test:supabase-runtime-no-firebase`, `npm run build`, dan `git diff --check` lulus. Build masih memberi peringatan chunk PDF besar serta komentar anotasi Zod.
- `npm run test:api:auth-tenant` berhenti sebelum test dimulai karena `spawnSync supabase ENOENT`; Supabase CLI tidak tersedia di PATH workspace. Ini membatasi bukti integrasi lokal, bukan hasil gagal assertion aplikasi.
- Daftar CI PR di atas tidak membuktikan head lokal atau perubahan worktree lulus CI. Tidak ada PR yang di-merge, tidak ada perubahan database/flag, dan PTSAS Production tidak disentuh pada checkpoint ini.
- Persentase kematangan fitur tetap perkiraan sekitar **85%**; ini bukan persentase UAT/go-live. UAT peran, tenant, simpan–baca dan runtime pelanggan masih terbuka.

Operasi browser manual tetap ditunda sampai pemilik menyatakan siap. Lanjutkan tes yang tidak membutuhkan interaksi pemilik, dan jangan menggabungkan PR atau menyatakan Go Live sebelum setiap gate di atas memiliki bukti.

## Snapshot rilis dan PR terbuka — 30 November 2026

Pemeriksaan baca-saja GitHub pada 30 November menemukan branch `main` masih di `76257ba464ef945c6b16bf8576052391cd4cfd94` (merge PR #317). Tiga PR masih terbuka:

| PR | Status saat diperiksa | Bukti / gate tersisa |
| --- | --- | --- |
| [#316 — Autosave jawaban CBT](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/316) | Open, draft, mergeable | CI head `dcdd2f7c3f48968ed8595b1e77bfdf4639c8badd` tercatat lulus 3/3. UAT peserta lengkap—mulai, simpan jawaban, kumpulkan, lihat hasil—belum dibuktikan. |
| [#319 — Pengalihan pemulihan sandi Admin](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/319) | Open, siap review, mergeable | CI head `0e1c0d05b4051bb3cb9272f5a33ae1b3b7460869` lulus 3/3; Supabase Preview dilewati karena preview branch dinonaktifkan. Hostinger membuat preview khusus `artistic-lightsteelblue-mink-68.hostingersite.com`. Keberhasilan reset sandi yang pernah dilaporkan pemilik terjadi pada staging umum; belum ada bukti bahwa build PR ini diuji melalui preview khusus tersebut. |
| [#320 — Hak izin per akun](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/320) | Open, draft, mergeable | CI head `0edaa4b6fe44204f0d0d916be3e158b39b254e61` tercatat lulus 3/3. UAT simpan–muat ulang override serta penolakan API setelah izin tab/tindakan/data dicabut belum dibuktikan. PR ini hanya mencakup sembilan modul; worktree lokal memiliki perluasan izin yang belum dipush dan berbeda dari head PR. |

Pemeriksaan PR ini baca-saja. Tidak ada PR yang diubah statusnya, digabung, atau dipush. Tidak ada staging/Production, database, secret, atau runtime flag yang disentuh. UAT yang memerlukan sesi browser pemilik ditunda sampai pemilik menyatakan siap.

### Tambahan verifikasi lokal — 30 November 2026

Saya menjalankan 13 pemeriksaan unit/in-process yang tidak memakai database live. **12 lulus**: salinan UI, konfigurasi deployment pelanggan, alur Alumni, impor legacy Koperasi, rencana impor Santri Data Induk, konflik jadwal Akademik, leaderboard Tahfidz, katalog Al-Qur'an, filter Dokumen Digital, tren Keuangan Dashboard, scope unit Keuangan, dan jadwal shift HRIS.

`test:runtime-config-http` belum dapat dinyatakan lulus: proses server mulai, tetapi request loopback dari test runner gagal dengan `EACCES` di workspace Windows sebelum endpoint merespons. Ini adalah batas izin jaringan lingkungan uji; bukan kegagalan assertion runtime config. Saya tidak meminta izin tambahan selama pemilik beristirahat. Pemeriksaan tersebut harus diulang di CI atau lingkungan lokal yang mengizinkan loopback. Tidak ada koneksi database eksternal yang dilakukan oleh rangkaian ini.

Peninjauan RBAC berikutnya menemukan dan memperbaiki proyeksi kelompok data Santri yang sebelumnya hanya memfilter bidang tingkat teratas. Kini objek/array `details` difilter rekursif, dan impor CSV memerlukan izin biodata karena mencakup kolom jenis kelamin. `test:rbac-permissions`, `lint` (`tsc --noEmit`), dan `build` lulus setelah hardening ini. Batas data `details` bebas teks tetap didokumentasikan pada audit RBAC; ini bukan izin kolom individual. Source masih lokal dan belum menerima CI/UAT pada head yang sama.

### Tambahan hardening proyeksi Santri — 30 November 2026

- Proyeksi kelompok kini membuang kunci yang tidak dikenal secara rekursif setiap kali setidaknya satu dari empat izin sensitif ditolak. Aturan ini tetap berlaku di bawah wadah grup yang diizinkan; kunci yang terdaftar untuk grup lain tetap mengikuti izin grup tersebut. Kunci struktural yang memang diperlukan untuk tampilan tetap diizinkan secara eksplisit.
- Fixture RBAC mencakup detail bebas di akar data, di array kontak darurat, dan di bawah grup kesehatan yang diizinkan. Assertion memastikan teks bebas dibuang, field yang grupnya ditolak tersembunyi, dan field kesehatan terdaftar tetap tersedia saat izinnya aktif.
- `npm run test:rbac-permissions`, `npm run lint` (`tsc --noEmit`), `npm run build`, dan `git diff --check` lulus pada worktree lokal. Build menampilkan peringatan ukuran chunk PDF sekitar 1,46 MB dan anotasi komentar Zod; keduanya tidak menghentikan build.
- `students.details` tetap JSON bertipe longgar untuk kompatibilitas data lama. Saat semua empat grup diizinkan, nilai tambahan juga tetap dipertahankan; kontrol ini tidak menggantikan validasi skema per kolom atau aturan RLS. Tidak ada migrasi, data staging, feature flag, atau Production yang diubah. Perubahan lokal belum di-commit/push dan belum mendapat CI/UAT pada head yang sama.

### Tambahan validasi offline lintas modul — 30 November 2026

- **65 pemeriksaan lokal/offline lulus** pada batch ini: 46 alur unit lintas Akademik, CBT, PPDB, Tahfidz, HRIS, Perpustakaan, Data Induk, Koperasi, Alumni, dan CRM; 18 validasi konfigurasi, keamanan API, migrasi, pesan, serta Finance/Dashboard; dan pemeriksaan dependensi produksi secara langsung. Kumpulan tes RBAC, TypeScript, build, dan whitespace di atas juga lulus terpisah.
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

