# Checkpoint ERP4 Pesantren — Jeda 9 Desember 2026

Checkpoint ini menyimpan keadaan repo dan pekerjaan saat jeda. Tidak ada perubahan fitur, database, staging, atau Production yang dilakukan khusus untuk checkpoint ini.

## Tujuan

Menuntaskan ERP4 secara bertahap agar siap ditinjau dan digunakan: runtime aplikasi memakai Supabase, integrasi antar-modul dan hak akses benar, lalu validasi lokal, staging, dan Production. Klaim “bebas Firebase” berlaku untuk runtime aktif yang sudah diperiksa; jangan menyatakan seluruh kode legacy telah dihapus.

## Keadaan repo saat jeda

- Checkout: `C:\Users\VICTUS\Documents\Codex\2026-10-18\sa\erp4-employee-role-20261206`
- Branch lokal: `codex/employee-role-rbac-20261206`
- HEAD lokal: `db01edfbff46da7e15564435b214859c14b47434` (`Avoid CASE parser failure in HRIS RBAC guard`)
- Referensi `origin/main` yang tersimpan lokal: `f07d362e7989b3278661c4094688fe62b6458200`
- Checkout memiliki perubahan lokal yang belum di-commit. Jangan jalankan `reset`, `clean`, checkout yang menimpa file, atau rebase sebelum perubahan ditinjau dan diamankan.
- Ada direktori `.supabase-cli-home/` yang tidak terlacak. Pertahankan untuk lingkungan lokal dan jangan masukkan ke commit.
- Tidak ada commit, push, merge, deploy, atau perubahan Production dalam checkpoint ini.

### File lokal yang berubah

- `docs/active/00_PRODUCT/CHECKPOINT_2026-12-06_EMPLOYEE_RBAC.md`
- `docs/active/00_PRODUCT/COMMERCIAL_READINESS.md`
- `docs/active/06_DATABASE/PRODUCTION_MIGRATION_LEDGER_SNAPSHOT_2026-12-06.md`
- `scripts/test-supabase-hris-job-title.ts`
- `scripts/test-user-messages.ts`
- `server.ts`
- `src/components/RoleFeaturePermissionEditor.tsx`
- `src/pages/SupabaseHrisManager.tsx`
- `src/server/supabaseHris.ts`
- `src/utils/userMessages.ts`

Catatan: daftar di atas adalah perubahan di worktree, bukan daftar perubahan yang sudah ada pada PR GitHub. Checkout lokal dan head PR #320 tidak sama; jangan mendorong seluruh checkout ke PR tanpa membandingkan perubahan terhadap head remote.

## PR dan validasi kode

- PR #319 sudah merged ke `main` pada commit `f07d362`.
- PR #320 masih open/draft pada branch `codex/rbac-screen-field-20261128`, head terakhir yang diketahui `77c1b59ead1c172624f2bbb80ce50ff20fa9ba3a`. CI terakhir yang diketahui (`47635948879`) lulus 3/3 job.
- Percobaan fetch GitHub terakhir gagal karena masalah jaringan lokal (`getaddrinfo() thread failed to start`); referensi remote mungkin sudah berubah dan harus diperiksa ulang saat melanjutkan.
- Perubahan lokal belum dipush mencakup penyaringan pesan teknis HRIS, teks UI berbahasa Indonesia, dan pengujian agar detail kesalahan database tidak bocor. Perubahan ini lulus validasi lokal pada sesi sebelumnya, tetapi perlu dibandingkan dengan PR head terbaru dan mendapat CI sebelum diserahkan.
- Validasi lokal sesi sebelumnya lulus: `test:ci-coverage`, `test:rbac-permissions`, `test:migration-preflight`, `test:hris-job-title-catalog`, `test:user-messages`, `test:ui-copy`, `test:supabase-runtime-no-firebase`, `test:api-route-auth-policy`, `npm run lint`, `npm run build`, dan `git diff --check`. `test:ci-coverage` mendaftarkan 86 skrip pada workflow CI; itu bukan bukti bahwa 86 skrip semuanya dijalankan lokal.
- Build berhasil dengan peringatan anotasi komentar Zod dan ukuran chunk PDF sekitar 1,46 MB. Catat sebagai pekerjaan optimasi, bukan kegagalan build.
- Guard source menunjukkan 193 modul aktif, 275 file source tanpa impor Firebase, 26 route Supabase, dan tidak ada dependency Firebase. Ini mendukung “runtime aktif Supabase-only”, bukan klaim bahwa seluruh artefak legacy telah dihapus.

## Staging VQE dan UAT

- Target staging: VQE `vqemuyzveuirlkvdggjd`.
- Ledger yang terakhir diverifikasi: 172 versi; seluruh pasangan versi/nama cocok dengan file migrasi source pada pemeriksaan tersebut.
- Staging Hostinger `lightgreen-jay-425688.hostingersite.com` terakhir diketahui menyajikan `main` pada `f07d362`, status Completed/Current.
- Preview PR #320 tidak tersedia di hPanel pada pemeriksaan terakhir. Pengguna melaporkan domain preview PR #320 gagal dimuat dengan `ERR_HTTP2_PROTOCOL_ERROR`; jangan alihkan staging utama dari `main` demi menggantikannya.
- UAT browser untuk perubahan RBAC Pegawai pada head PR #320 belum selesai. UAT yang pernah dilakukan pada akun Santri/Ustadz bersifat parsial dan tidak menggantikan pengujian matriks seluruh role, tab, tindakan, API, dan isolasi tenant.
- Beberapa bukti UAT sebelumnya menunjukkan tab Tahfidz dapat muncul setelah digulir; periksa perilaku scroll dan hak akses secara terpisah saat preview yang benar tersedia.
- Tidak ada flag, fixture, atau data staging yang diubah dalam checkpoint ini.

## Production dan migrasi

- PTSAS Production `ptsasgdvgrbdtgyqieie` tidak diubah.
- Snapshot ledger baca-saja terakhir: 100 entri; 97 nama cocok dengan source, 72 versi source belum tercatat di Production, 3 entri tidak memiliki nama, dan tidak ditemukan versi remote tambahan pada snapshot itu.
- Kesetaraan DDL penuh, urutan migrasi final, dan bukti backup/restore Production belum tersedia. Jangan menjalankan `db push` atau migration live berdasarkan urutan staging saja.
- Perbedaan helper/policy RLS Production dan VQE masih harus direkonsiliasi bersama dependensi dan dampak akses sebelum rencana cutover.
- Tidak ada baris data aplikasi Production yang dibaca atau diubah pada checkpoint ini.

## Estimasi progres terakhir

- Setelah audit RBAC lanjutan, estimasi terakhir adalah **sekitar 82% source/runtime** dan **sekitar 55% UAT/handoff/cutover**.
- Angka di bagian lanjutan checkpoint memperbarui estimasi lebih lama yang masih tercantum pada catatan historis di bawah; ini bukan sertifikasi kesiapan komersial/Go Live. Deploy dan UAT oleh pihak lain tetap berada di luar klaim penyelesaian sampai bukti tersedia.

## Urutan aman saat melanjutkan

1. Baca checkpoint ini dan `CHECKPOINT_2026-12-06_EMPLOYEE_RBAC.md`; verifikasi `git status`, branch, HEAD, dan referensi GitHub terbaru sebelum menyentuh worktree.
2. Pertahankan semua perubahan lokal. Ambil head PR #320 terbaru jika jaringan pulih, lalu bandingkan file demi file. Terapkan hanya perubahan yang masih relevan; jangan menimpa PR dengan seluruh checkout lokal.
3. Jalankan kembali tes yang sesuai pada pohon kode hasil rekonsiliasi. Push hanya perubahan terverifikasi ke branch PR; tunggu CI sukses. PR #320 tetap tidak boleh di-merge sampai gate UAT/review yang relevan selesai.
4. Sediakan preview terisolasi yang benar-benar menyajikan commit PR untuk UAT. Jangan menggunakan domain staging `main` sebagai pengganti preview PR.
5. Lanjutkan audit izin akun per role hingga tab, tindakan, API, penyimpanan, dan isolasi tenant tercakup.
6. Untuk Production, minta tim backend menyediakan perbandingan DDL dan bukti pemulihan; susun urutan migrasi dan kompatibilitas sebelum perubahan live apa pun.
7. Perbarui persentase progres hanya dengan bukti baru dan pisahkan source/runtime, UAT, serta kesiapan migrasi Production.

## Lanjutan pekerjaan — 9 Desember 2026

- PR #320 tetap **open/draft** pada branch `codex/rbac-screen-field-20261128`; head GitHub sekarang `d0e6dd1914a6211e432d8360616e0f7d66972ede`. PR masih berbasis `main` pada `f07d362e7989b3278661c4094688fe62b6458200`.
- CI run `48206083220` gagal pada tes jadwal HRIS karena tes masih mengharapkan pesan lama yang menyebut kebijakan tenant. Implementasi sudah menyamarkan pesan menjadi bahasa pengguna; saya memperbarui assertion saja pada `scripts/test-supabase-hris-shifts.ts`. Commit koreksi di PR: `d0e6dd1` (`test: align HRIS access error assertion`).
- CI yang dipicu oleh koreksi, run `48207321473`, lulus **3/3 job**. Job database menyelesaikan 2.106 tes pgTAP pada 82 file, tes adapter HRIS shift, uji integrasi API, dan smoke test backup/restore lokal memakai satu record tenant sintetis. Job lain untuk NPM install serta frontend build/runtime Firebase guard juga lulus.
- Backup/restore yang lulus tersebut adalah rehearsal lokal sintetis; itu bukan bukti backup atau pemulihan Production.
- Validasi lokal setelah koreksi lulus: `npm run test:hris-shift-scheduling`, `npm run test:hris-job-title-catalog`, `npm run test:user-messages`, dan `npm run lint`.
- Komentar Hostinger pada PR masih menyatakan preview `modular-mistyrose-heron-40.hostingersite.com` menyajikan commit `0618053` (6 Desember). Pengguna sebelumnya melaporkan `ERR_HTTP2_PROTOCOL_ERROR`; UAT pada head terbaru belum tersedia. Staging utama tetap di `main` dan tidak dialihkan.
- Pemeriksaan baca-saja hPanel menunjukkan daftar Websites memiliki 5 situs termasuk staging utama, tetapi tidak ada preview PR #320 yang terdaftar. Menu **Previews** hPanel saat ini berisi petunjuk untuk memakai Hostinger CLI (`hostinger preview`); tidak ada preview yang sedang aktif. Tidak ada deployment, branch, environment, atau pengaturan yang diubah.
- Pembacaan ledger Supabase diulang tanpa mengubah database: source 172 migrasi, VQE 172/172 versi/nama cocok, Production 100 entri (97 nama cocok, 72 versi source belum tercatat, 3 nama kosong, 0 versi tambahan). Daftar 72 versi dicatat di `PRODUCTION_MIGRATION_LEDGER_SNAPSHOT_2026-12-06.md`.
- Production, data aplikasi, feature flag, Auth, Storage, dan deployment tidak disentuh.

## Batas keamanan

- Jangan menyalin `.env`, kata sandi, token OAuth, API key, atau isi `.supabase-cli-home/` ke Git atau chat.
- Jangan mengungkap nilai environment Hostinger; jangan klik “Show all values”.
- Jangan mengubah Supabase Production, flag, migrasi, atau deployment tanpa prasyarat yang sesuai.

## Lanjutan pekerjaan — 9 Desember 2026 (CI terbaru)

- PR #320 tetap open/draft pada head `7cb728826a3c74bce64a1efa4e51e1c524442a3c`, base `main` (`f07d362e7989b3278661c4094688fe62b6458200`).
- CI run `48208767544` lulus **3/3 job**: pemasangan NPM pelanggan, build frontend/runtime Firebase guard, serta migrasi/API auth/pgTAP. Job database menyelesaikan 43/43 langkah. Commit ini hanya memperbarui dokumen ledger; pengujian source sebelumnya pada run `48207321473` juga lulus 3/3.
- Body PR diperbarui untuk mencatat CI terbaru. PR tetap draft karena UAT pada preview yang menyajikan head terbaru belum dapat dilakukan.
- Preview Hostinger PR #320 masih belum aktif pada hPanel; komentar bot menyatakan commit `0618053` dan akses domain masih dilaporkan gagal (`ERR_HTTP2_PROTOCOL_ERROR`). Staging utama `lightgreen-jay-425688.hostingersite.com` tetap pada `main`/`f07d362`; tidak dialihkan.
- `git diff --check` lulus. Perubahan lokal yang telah ada pada worktree dipertahankan; tidak ada reset, clean, rebase, atau commit terhadap perubahan lokal tersebut. `.supabase-cli-home/` tetap untracked dan tidak dimasukkan ke Git.
- Tidak ada perubahan Production, database, feature flag, Auth, Storage, atau deployment.
- Estimasi tetap sekitar **85% source/runtime** dan **60% UAT/handoff/cutover**, bukan hitungan jumlah fitur dan bukan sertifikasi Go Live.

## Tinjauan statis RBAC — 9 Desember 2026

- Pemeriksaan baca-saja pada VQE menunjukkan `public.assert_tenant_laundry_admin` cocok dengan migration `20270410000000_pegawai_operational_rbac.sql`.
- Pada cabang Admin/SuperAdmin, `COALESCE(v_permissions ->> 'laundry', 'true')` menganggap JSON `null` eksplisit seperti kunci yang hilang; sementara `private.has_module_access` menganggap izin non-boolean tidak valid dan menolak. SELECT baca-saja di VQE mengonfirmasi semantik JSONB tersebut.
- Rute server Laundry saat ini lebih dulu mengevaluasi modul dan izin rinci sebelum RPC service-role. Karena itu belum ada bukti bahwa pengguna dapat melewati kontrol API; tetap perlu menyamakan guard SQL demi defense-in-depth dan menambah pgTAP untuk JSON `null`, penolakan eksplisit, serta baseline Admin.
- Perbaikan harus berupa migration baru, bukan mengedit migration yang sudah tercatat. CLI Supabase tidak tersedia pada PATH atau `node_modules/.bin`; sesuai prosedur, migration belum dibuat. Tidak ada database yang diubah.

## Tinjauan tambahan izin — 9 Desember 2026

- Pembacaan definisi fungsi di VQE mengonfirmasi guard `public.assert_facility_booking_admin` juga memakai `COALESCE(v_permissions->>'ga','true')` dan nilai serupa untuk `boarding`. JSON `null` pada extractor teks diperlakukan seperti kunci tidak disetel, sementara SuperAdmin dapat diblokir jika kedua flag eksplisit false. Ini berbeda dari baseline SuperAdmin di `src/rbac.ts` dan `private.has_module_access`.
- Guard Laundry memiliki ketidakkonsistenan SuperAdmin yang sama dan nilai JSON `null` yang sama untuk role Admin. Kontrol HTTP server tetap memeriksa izin sebelum RPC service-role; belum ada bypass pengguna yang terbukti. Tindak lanjut kode: satu migration baru untuk menyelaraskan dua guard, dengan tes pgTAP baseline Admin, deny eksplisit/non-boolean, Pegawai grant eksplisit, dan baseline SuperAdmin.
- Belum ada migrasi baru yang ditulis karena Supabase CLI tidak tersedia pada checkout saat ini; database staging dan Production tetap tidak berubah.

## Pembaruan pengerjaan — 9 Desember 2026

Bagian ini memperbarui catatan RBAC sebelumnya. Supabase CLI ternyata tersedia dalam cache lokal workspace; migration kini dibuat dengan `supabase migration new`, lalu diberi versi setelah migrasi source terakhir (`20270410000000`).

- Ditambahkan migration lokal `supabase/migrations/20270411000000_align_operational_admin_module_guards.sql`. Guard Laundry dan pemesanan fasilitas kini membedakan izin yang hilang (mengikuti baseline Admin), izin JSON `null`/non-boolean (ditolak), penolakan eksplisit, grant Pegawai, dan baseline SuperAdmin.
- Ditambahkan 21 assertion pada `supabase/tests/pegawai_operational_rbac.test.sql`; total rencana tes menjadi 45. Coverage mencakup role baseline/override, nilai null dan non-boolean, grant Pegawai, SuperAdmin, privilege fungsi, serta `SECURITY DEFINER`/`search_path`. `scripts/test-migration-preflight.mjs` diperbarui dari hitungan source 172 ke 173 dan pending simulasi Production 125 ke 126.
- Lulus lokal: RBAC, migration preflight, Supabase-only runtime, CI test coverage, HRIS job-title/shifts, user-message/security, UI-copy, API route-auth policy, lint, build, dan `git diff --check`.
- Build tetap memberi peringatan anotasi komentar Zod dan chunk PDF sekitar 1,46 MB. Pemeriksaan lokal tidak menemukan executable Docker, `psql`, atau `pg_prove`, sehingga 45 assertion pgTAP belum dijalankan terhadap PostgreSQL lokal.
- Kueri `SELECT` murni/read-only pada VQE menjalankan 12 skenario nilai izin terhadap ekspresi JSONB yang dipakai migration; hasil logika sesuai seluruh 12 kasus. Ini bukan eksekusi fungsi PL/pgSQL baru dan tidak menggantikan pgTAP.
- Runtime guard kembali membuktikan 193 modul aktif pada graph Supabase-only, 275 file source tanpa impor paket Firebase, tanpa dependency Firebase, 26 route Supabase, dan 26 route migrasi lama ditutup.
- Perubahan migration/test masih lokal dan belum ada di PR #320. PR tetap open/draft; CI sebelumnya tidak mencakup migration ini. UAT preview untuk head terbaru juga belum tersedia.
- Tidak ada perubahan database atau feature flag VQE/PTSAS, akun/Auth, Storage, deployment, commit, atau push.
- Progress tetap **sekitar 85% source/runtime** dan **sekitar 60% UAT/handoff/cutover**. Persentase tidak dinaikkan sampai migration mendapat tes pgTAP/CI dan UAT preview yang sesuai.

### Langkah aman selanjutnya

1. Jalankan 45 assertion pgTAP pada PostgreSQL lokal terisolasi atau CI setelah perubahan aman direkonsiliasi ke branch PR; jangan menjalankan `db reset` pada database lokal yang berisi data tanpa mengidentifikasi targetnya.
2. Cocokkan perubahan lokal dengan head PR #320 terbaru sebelum menyiapkan commit/push. Jangan menyertakan `.supabase-cli-home/` atau kredensial.
3. Terapkan hanya ke VQE setelah tes dan preview tersedia; Production tetap tertahan oleh 72 versi source yang belum tercatat, tiga nama ledger kosong, perbandingan DDL, dan bukti backup/restore yang belum disediakan.

## Audit izin modul tambahan — 9 Desember 2026

- Pembacaan metadata dan definisi fungsi VQE tetap read-only. VQE memiliki 172 migrasi dengan versi terakhir `20270410000000`; migrasi lokal `20270411000000_align_operational_admin_module_guards.sql` belum tercatat di ledger staging.
- Audit menemukan guard di Kesehatan/UKS, Sarana & Inventaris Umum, dan Marketplace yang menerima role Admin/SuperAdmin tetapi menguji `module_permissions` tanpa bypass SuperAdmin. Daftar fungsi dan migration sumber dicatat di `../06_DATABASE/SUPABASE_SUPERADMIN_MODULE_GUARD_AUDIT_2026-12-09.md`.
- Katalog VQE juga menunjukkan pola yang perlu diverifikasi lebih lanjut pada CBT, LMS, Akademik, PPDB, dan Alumni. Belum ada perubahan fungsi bisnis tersebut karena kontrak role spesifik dan API caller perlu ditinjau sebelum menyesuaikan izin.
- Temuan ini mengindikasikan ketidakselarasan role baseline yang berpotensi menolak akses sah SuperAdmin; tidak ada bukti akses lintas-tenant. Production tidak diperiksa atau diubah.
- Tidak ada migrasi, flag, data, Auth, Storage, deployment, commit, atau push yang dilakukan pada batch audit ini.
- Estimasi diperbarui untuk memperhitungkan ruang lingkup RBAC yang ditemukan: **sekitar 82% source/runtime** dan **sekitar 55% UAT/handoff/cutover**. Ini estimasi, bukan sertifikasi kesiapan rilis.

### Lanjutan aman

1. Tinjau kontrak dan panggilan API seluruh kandidat pada laporan sebelum mengubah SQL.
2. Buat migration terarah dan pgTAP untuk fungsi yang terbukti tidak sesuai; jangan menulis ulang migration lama.
3. Jalankan PostgreSQL/CI test lokal atau terisolasi sebelum rehearsal staging. Belum ada alasan untuk meminta operasi manual pengguna pada batch ini.
4. Jangan promosikan Production hingga ledger/DDL, lineage tiga versi tanpa nama, urutan migrasi, backup dan restore Production, serta UAT aplikasi tercatat.

## Validasi kontrak API dan modul — 9 Desember 2026

- Tes lokal lulus: `test:rbac-permissions`, `test:api-route-auth-policy` (232 route privat memerlukan autentikasi; 9 route publik dan 3 route penolak masuk allowlist), `test:academic-portal`, `test:cbt-settings-write` (9 assertion), `test:cbt-settings-import` (12 kasus), `test:alumni-workflow`, dan `test:ppdb-legacy-import` (9 kasus).
- Tes ini memvalidasi aturan RBAC aplikasi, pembatasan route, serta alur domain yang dicakup masing-masing skrip. Tes tersebut **tidak** mengeksekusi guard PL/pgSQL terhadap PostgreSQL dan tidak membuktikan hasil baca/tulis database untuk seluruh role.
- Pemeriksaan ulang lingkungan lokal: Docker, `psql`, dan `pg_prove` tidak tersedia. Tanpa itu, pgTAP untuk migrasi `20270411000000` belum dapat dijalankan di lokal; database VQE dan Production tidak diubah untuk menggantikannya.
- PR #320 masih open/draft menurut metadata GitHub yang diperiksa; body PR belum memuat audit lokal terbaru. Checkout kerja tetap memiliki perubahan yang belum di-commit dan tidak boleh didorong seluruhnya ke PR tanpa rekonsiliasi per file.
- Progress tetap **sekitar 82% source/runtime** dan **sekitar 55% UAT/handoff/cutover**; tes aplikasi tambahan tidak menutup gap kompilasi pgTAP, UAT preview PR, atau cutover Production.

## Pembaruan pengembangan guard RBAC — 9 Desember 2026

- Audit fungsi VQE read-only memastikan pola override SuperAdmin yang sama pada Kesehatan/UKS, Sarana & Inventaris Umum, Marketplace, CBT, LMS, Akademik, PPDB, dan Alumni. Detail nama fungsi serta batas perilakunya ada di `../06_DATABASE/SUPABASE_SUPERADMIN_MODULE_GUARD_AUDIT_2026-12-09.md`.
- Migration lokal baru `20270412000000_align_superadmin_operational_module_guards.sql` menargetkan 28 fungsi, memakai penggantian teks exact-match, dan gagal tertutup bila versi fungsi/fragmen tidak cocok. Migration menjaga pemeriksaan role, tenant, validasi payload, dan alur bisnis. Ia belum diterapkan ke staging atau Production.
- pgTAP sekarang merencanakan 53 assertion. Pemeriksaan read-only VQE memastikan 28 fungsi target ditemukan dan masing-masing memuat tepat satu fragmen lama yang diharapkan. Ini tidak mengeksekusi hasil migration.
- Lulus lokal: `npm run test:migration-preflight` (174 file source migration), `npm run test:rbac-permissions`, `npm run test:supabase-runtime-no-firebase`, dan `git diff --check`.
- pgTAP dan lint PostgreSQL belum dijalankan karena Docker, `psql`, dan `pg_prove` tidak tersedia. Percobaan membuka bantuan `supabase db lint` berhasil setelah profil CLI diarahkan ke direktori workspace, tetapi perintah lint sendiri tidak dijalankan.
- Pembacaan ledger VQE terbaru tetap **172** versi hingga `20270410000000`; kedua migrasi lokal `20270411000000` dan `20270412000000` belum diterapkan.
- VQE staging tetap read-only melalui MCP; Production tidak diperiksa pada langkah ini. Tidak ada SQL, ledger, data, Auth, Storage, flag, deployment, commit, atau push yang berubah.
- Persentase tetap **sekitar 82% source/runtime** dan **sekitar 55% UAT/handoff/cutover**. CI, uji PostgreSQL, UAT pada preview commit terbaru, rekonsiliasi Production, serta bukti restore tetap menjadi gate.

### Langkah berikutnya

1. Jalankan migration dan 53 assertion pgTAP pada PostgreSQL lokal terisolasi atau CI, tanpa `db reset` terhadap target yang tidak dipastikan.
2. Rekonsiliasi perubahan worktree yang belum di-commit dengan head PR terbaru sebelum push; jangan menyertakan direktori `.supabase-cli-home/` atau berkas rahasia.
3. Setelah lulus CI, ajukan/terapkan dua migration terbaru ke VQE melalui konektor dengan izin tulis, lalu verifikasi hasil dan UAT antarmuka sebelum mempertimbangkan Production.
4. Tahan Production sampai DDL/ledger, urutan migration, dan backup-restore tervalidasi.

## Lanjutan pengembangan — CI RBAC selesai, 9 Desember 2026

- Perubahan terarah dipush ke branch PR #320 `codex/rbac-screen-field-20261128`, commit `d553405051dfa37133726c0b03192b654428c84d`. Hanya empat file yang dikirim: dua migration guard, tes pgTAP Pegawai, dan preflight migration. `.supabase-cli-home/` serta perubahan worktree lain tidak ikut dipush.
- GitHub Actions run `48221793118` lulus **3/3 job**. Replay migration pada baseline Production sintetis berhasil; job database meluluskan tes pgTAP, API/isolasi tenant, Storage dan rehearsal backup/restore lokal. Job frontend meluluskan build/typecheck serta Firebase runtime guard; pemasangan NPM pelanggan juga lulus.
- Dua migration guard mengatasi semantik Admin/SuperAdmin pada 28 RPC, menolak override malformed untuk guard yang relevan, dan mempertahankan pemeriksaan tenant, status akun, role khusus, payload serta alur bisnis. Ini memperbaiki source dan CI, bukan database live.
- PR #320 masih **open/draft**, head `d553405`. Preview Hostinger yang menyajikan commit ini dan UAT browser Pegawai/RBAC pada head tersebut belum tersedia. Jangan merge atau deploy berdasarkan CI saja.
- VQE masih read-only pada sesi ini; ledger terakhir yang dibaca berakhir di `20270410000000`. Migration `20270411000000` dan `20270412000000` belum diterapkan. PTSAS Production dan staging tidak berubah.
- Snapshot Production terbaru yang tersedia dari 9 Desember memiliki 100 entri terhadap source lama 172 file (72 versi belum tercatat, 3 nama kosong). Dengan dua file baru, ada 74 versi source yang belum tercatat secara metadata. Rekonsiliasi DDL, lineage, dependensi dan restore Production tetap gerbang tim backend.
- Runtime Supabase-only tetap lulus CI: 193 modul aktif diperiksa, 275 berkas source tanpa impor Firebase, dan dependency Firebase tidak ada. Ini memverifikasi graph runtime aktif, bukan penghapusan seluruh rujukan arsip lama.
- Progress berbobot diperbarui menjadi **sekitar 86% source/runtime** dan **sekitar 60% UAT/handoff/cutover**. Produk belum siap Go Live.
- Worktree lokal tetap memiliki perubahan lain yang belum di-commit; pertahankan. Direktori `.supabase-cli-home/` berpotensi berisi kredensial dan tidak boleh dibaca, disalin, atau di-commit.

### Langkah berikutnya

1. Periksa komentar/preview Hostinger terbaru untuk PR #320. Jika preview belum tersedia, audit jalur konfigurasi Hostinger tanpa mengubah staging utama.
2. Setelah preview head terbaru aktif, lanjutkan UAT matriks role/tab/tindakan/API/tenant. Jangan gunakan data Production.
3. Terapkan migration ke VQE hanya setelah akses staging write tersedia dan preflight cocok; verifikasi ledger/DDL setelah penerapan sebelum UAT pada staging.
4. Biarkan PR #320 open/draft sampai preview/UAT dan review selesai. Jangan ubah PTSAS Production, migrasi live, feature flags, atau deployment pada sesi ini.

## Update kelanjutan — 9 Desember 2026

- GitHub API mengonfirmasi PR #320 tetap open/draft, branch `codex/rbac-screen-field-20261128`, head `d553405051dfa37133726c0b03192b654428c84d`, base `main` pada `f07d362e7989b3278661c4094688fe62b6458200`, serta mergeable. Pencarian PR terbuka pada repo saat pemeriksaan hanya menemukan PR #320.
- GitHub Actions untuk head tersebut berstatus `completed/success`; tiga job — build/Firebase guard, paket pelanggan, dan database/API/pgTAP — sukses.
- Pengulangan lokal juga lulus: `test:rbac-permissions`, `test:migration-preflight`, dan `test:supabase-runtime-no-firebase`. Pemeriksaan runtime menemukan 193 modul aktif tanpa impor Firebase, 26 route Supabase, dan 26 route migrasi lama tertutup.
- Pemeriksaan baca-saja halaman Hostinger **Previews** menunjukkan cara membuat tautan preview melalui CLI `hostinger preview` saat aplikasi berjalan; tautan bersifat sementara hingga 24 jam. Halaman itu bukan daftar deployment PR. Komentar bot PR #320 tetap menunjukkan preview lama pada commit `0618053`, jadi UAT head terbaru belum dapat dilakukan.
- Situs staging utama `lightgreen-jay-425688.hostingersite.com` menampilkan formulir masuk dan pesan bahwa email atau kata sandi tidak cocok. Tidak ada kredensial yang diproses atau diubah. Karena belum ada sesi Admin staging, UAT antarmuka tidak dilanjutkan.
- `git fetch origin main` tidak berhasil karena proses jaringan workspace gagal memulai resolver DNS (`getaddrinfo() thread failed to start`). Worktree tetap pada branch lokal `codex/employee-role-rbac-20261206`, HEAD `db01edfb`; fetch tidak mengubah berkas kerja. GitHub API tetap menjadi sumber status PR/CI yang terbaca.
- Tidak ada perubahan staging atau Production: tidak ada migration live, flag, Auth, Storage, data, maupun deployment yang diubah.
- Progress tetap **sekitar 86% source/runtime** dan **sekitar 60% UAT/handoff/cutover**. CI lulus tidak menggantikan UAT preview, rekonsiliasi DDL Production, urutan migrasi, atau bukti pemulihan Production.

## Validasi lanjutan — 9 Desember 2026

- Checkout tetap pada branch lokal `codex/employee-role-rbac-20261206`, HEAD `db01edfb`. Perubahan lokal dipertahankan; `.supabase-cli-home/` tidak dibaca atau disertakan.
- PR #320 masih **open/draft**, head `d553405051dfa37133726c0b03192b654428c84d`; CI terakhir yang tercatat pada metadata PR lulus 3/3. Dua migration guard lokal dibandingkan byte-for-byte dengan source branch PR #320 dan identik.
- Validasi lokal berulang lulus: `test:rbac-permissions`, `test:migration-preflight` (174 file), `test:supabase-runtime-no-firebase` (193 modul aktif/275 source), `test:hris-job-title-catalog`, `test:hris-shift-scheduling`, `test:hris-legacy-import`, `npm run lint`, `npm run build`, dan `git diff --check`. Build tetap memberi peringatan chunk `react-pdf` sekitar 1,46 MB dan anotasi komentar Zod; build berhasil.
- Baca-saja VQE mengonfirmasi ledger 172 migrasi hingga `20270410000000`. Semua 28 signature dan masing-masing satu fragmen lama untuk migration `20270412000000` cocok dengan patch persis; kedua migration baru belum tercatat. `assert_tenant_laundry_admin` dan `assert_facility_booking_admin` ada, berstatus `SECURITY DEFINER`; migration `20270411000000` mengubah kedua fungsi tersebut.
- CLI Supabase tidak tersedia pada `PATH` atau `node_modules/.bin`, dan Docker tidak tersedia pada shell ini. MCP `apply_migration` tidak menerima versi sumber eksplisit; jalur itu tidak digunakan agar ledger versi tidak menyimpang. Tidak ada perubahan VQE.
- Baca-saja PTSAS Production menunjukkan 100 entri ledger terhadap 174 migration source: 74 versi source belum tercatat, 3 versi Production tidak memiliki nama (`20261205000000`, `20261206000000`, `20270118000000`), dan 97 nama yang terisi cocok dengan source. Tidak ada versi ledger tambahan.
- Pemeriksaan katalog Production terhadap migration `20270412000000` menemukan 20 dari 28 target fungsi dengan fragmen lama tepat satu kali; 8 target fungsi belum ada: `adjust_marketplace_stock_pre_payload_guard`, `assert_marketplace_writer`, `create_marketplace_order_pre_payload_guard`, `grade_lms_submission`, `manage_marketplace_product_pre_payload_guard`, `save_cbt_tenant_settings`, `transition_marketplace_order_pre_payload_guard`, dan `upsert_alumni_tracer_response`. Migration ini akan gagal tertutup di Production saat ini. Tidak ada DDL atau data aplikasi Production yang dibaca/diubah; pemeriksaan hanya ledger dan katalog fungsi.
- Tidak ada migration live, perubahan Auth/Storage/flag, commit, push, merge, atau deployment. UAT browser pada head PR terbaru tetap belum tersedia.
- Progress tetap **sekitar 86% source/runtime** dan **sekitar 60% UAT/handoff/cutover**; angka tidak dinaikkan karena migration belum direhearsal di staging dan UAT head terbaru belum ada.

### Tindak lanjut aman

1. Gunakan Supabase CLI dengan file migration ber-versi dari repository untuk `db push --dry-run` ke VQE, lalu terapkan kedua file hanya setelah dry-run menunjukkan tepat dua versi tersebut dan urutannya benar. Jangan mengganti dengan SQL ad hoc atau MCP `apply_migration` yang tidak menetapkan versi secara eksplisit.
2. Jalankan ulang pembacaan ledger dan tes 53 assertion pgTAP di staging setelah penerapan. Lanjutkan UAT hanya pada preview yang menyajikan commit PR #320 terbaru.
3. Jangan jalankan migration PR #320 ke PTSAS Production. Rekonsiliasi DDL/ledger terlebih dahulu; target migration saat ini sudah terbukti tidak lengkap di Production. Tetap perlukan bukti backup/restore Production sebelum cutover.

## Verifikasi runtime Production dari browser — 9 Desember 2026

- Endpoint publik `https://erp4-pesantren.tlusur.com/runtime-config.json` menunjuk ke `https://ptsasgdvgrbdtgyqieie.supabase.co`; pemeriksaan tidak menyalin atau mencatat nilai publishable key.
- Endpoint publik `https://erp4-pesantren.tlusur.com/health/ready` merespons `{"status":"ready"}`. Ini membuktikan layanan Production dapat menghubungi identity store Supabase, bukan bahwa semua tabel/migrasi, alur transaksi, atau modul siap.
- Bentuk config yang disajikan Production berbeda dari allowlist pada `main` dan PR #320: Production menyajikan 14 kunci `*_IMPORT_ENABLED` yang tidak ada pada source saat ini; empat kunci source (`ALUMNI_EVENTS_RUNTIME_ENABLED`, `ALUMNI_TRACER_RUNTIME_ENABLED`, `HRIS_SHIFTS_RUNTIME_ENABLED`, `TAHFIDZ_BULK_TARGETS_ENABLED`) tidak ada pada config live. Ini bukti drift build/config; flag impor tidak boleh ditafsirkan sebagai status runtime modul.
- Hasil browser ini hanya membaca config publik dan readiness. Tidak ada login, baris aplikasi, environment server, database, Auth, Storage, atau deployment yang diubah.
- Karena Production masih menyajikan bentuk config lama, versi produksi belum terbukti selaras dengan source terbaru. Jangan mengganti environment atau deploy build baru sebelum staging, gate migrasi, dan UAT lulus.

## Pemeriksaan Hostinger staging dan PR — 9 Desember 2026

- Dashboard Deployments untuk `lightgreen-jay-425688.hostingersite.com` menunjukkan deployment aktif dari `main`, commit `f07d362`, berstatus Completed/Current (6 Desember 2026). Ini sama dengan base `main`, bukan head PR #320 (`d553405`).
- Tab **Open pull requests** pada situs Hostinger menampilkan daftar kosong dan petunjuk “Open a pull request into main to get a preview link”. Tidak ada preview PR #320 yang tersedia dari integrasi ini saat diperiksa.
- GitHub saat ini hanya mengembalikan PR terbuka #320; statusnya open/draft/mergeable. Run CI terakhir yang tercatat tetap lulus 3/3 job, tetapi UAT head terbaru belum dapat dilakukan tanpa preview yang sesuai.
- Tidak ada tombol deploy/redeploy/rollback yang ditekan. Pemeriksaan hanya membaca hPanel dan metadata GitHub. Source, konfigurasi, data, migration, staging, dan Production tidak diubah.
- Worktree lokal tetap dirty dan berisi perubahan yang belum di-commit; semua dipertahankan. Jangan mengirim seluruh worktree, terutama `.supabase-cli-home/`, ke PR.
- Progress berbobot tetap **sekitar 86% source/runtime** dan **sekitar 60% UAT/handoff/cutover**. CI yang lulus dan staging yang online belum menggantikan UAT pada head PR, rekonsiliasi DDL/ledger Production, urutan migration, dan bukti restore Production.

## Perbandingan katalog skema PTSAS–VQE — baca-saja, 9 Desember 2026

- Inventaris `public` dari konektor Supabase menghasilkan 162 objek Production dan 188 objek staging. Semua nama objek Production ada di VQE; ditemukan 26 objek tambahan di VQE dan tidak ada objek Production-only.
- Objek tambahan VQE: `alumni_community_events`, `alumni_tracer_mutation_requests`, `alumni_tracer_responses`, `cooperative_financial_import_batches`, `cooperative_financial_import_records`, `crm_broadcast_recipients`, `crm_broadcast_requests`, `donation_mutation_requests`, `finance_legacy_unit_assignment_requests`, `guardian_candidate_accounts`, `hris_employee_import_batches`, `hris_shift_assignments`, `hris_shift_events`, `hris_shift_templates`, `library_book_import_batches`, `library_circulation_import_batches`, `lms_learning_record_requests`, `lms_submission_grade_events`, `lms_submission_requests`, `marketplace_mutation_requests`, `ppdb_document_access_events`, `ppdb_document_upload_events`, `ppdb_document_upload_requests`, `quran_surahs`, `tahfidz_student_ayah_progress`, dan `tahfidz_target_bulk_write_requests`.
- Pada tabel yang namanya sama, 10 memiliki perbedaan kolom atau metadata kendala: tujuh kolom hanya ditemukan di VQE (`candidates.public_submission_fingerprint`, `tahfidz_records.surah_number`, `library_books.source_fingerprint`, `library_circulations.source_fingerprint`, empat kolom sumber impor di `hris_employees`, `cooperative_sale_items.cost_snapshot_known`, dan `cooperative_wallet_ledger.entry_sequence`). Pemeriksaan juga menemukan perbedaan constraint/check untuk role pada `user_profiles` dan `profiles`, nilai `cost_price` pada `cooperative_sale_items`, `entry_type` pada `cooperative_wallet_ledger`, serta `event_type`/`change_source` pada `student_room_assignment_history`.
- Metadata foreign key berbeda pada 16 objek bersama; primary key yang dilaporkan sama dan status RLS tidak berbeda. Inventaris tool mencakup metadata/estimasi baris, tetapi tidak mengambil atau menampilkan nilai record aplikasi.
- Ini mengonfirmasi skema staging lebih maju dan ada drift DDL di Production. Perbandingan ini bukan DDL lengkap, tidak membuktikan isi fungsi/trigger/policy/grant, dan bukan instruksi untuk menyalin 26 objek atau langsung menjalankan migration. Tim harus memetakan setiap selisih ke migration ber-versi dan dependency yang tepat.
- Pemeriksaan hanya metadata baca-saja. Tidak ada perubahan data, schema, migration ledger, flag, Auth, Storage, atau deployment di kedua proyek.

### Pemetaan objek tambahan VQE ke migration source

Pencocokan pola `CREATE TABLE` pada source dengan ledger menunjukkan 19 migration berikut tercatat di VQE tetapi tidak tercatat di PTSAS; objek yang dibuat migration tersebut termasuk dalam 26 objek tambahan staging di atas.

| Versi / migration source | Objek staging yang dipetakan |
| --- | --- |
| `20261207000000_library_legacy_catalog_import` | `library_book_import_batches` |
| `20261208000000_hris_legacy_employees_import` | `hris_employee_import_batches` |
| `20261211000000_library_circulation_legacy_import` | `library_circulation_import_batches` |
| `20261213000000_marketplace_mutation_payload_guard` | `marketplace_mutation_requests` |
| `20261214000000_donation_mutation_payload_guard` | `donation_mutation_requests` |
| `20261225000000_lms_submission_grade_integrity` | `lms_submission_grade_events`, `lms_submission_requests` |
| `20261226000000_lms_learning_record_integrity` | `lms_learning_record_requests` |
| `20261230000000_cooperative_financial_legacy_import` | `cooperative_financial_import_batches`, `cooperative_financial_import_records` |
| `20270111000000_ppdb_document_access_audit` | `ppdb_document_access_events` |
| `20270113000000_admin_ppdb_document_upload` | `ppdb_document_upload_events`, `ppdb_document_upload_requests` |
| `20270131000000_finance_legacy_unit_assignment` | `finance_legacy_unit_assignment_requests` |
| `20270208000000_guardian_pre_onboarding_candidate_finance` | `guardian_candidate_accounts` |
| `20270320000000_tahfidz_quran_surah_catalog` | `quran_surahs` |
| `20270328000000_tahfidz_bulk_daily_target_write_api` | `tahfidz_target_bulk_write_requests` |
| `20270403000000_tahfidz_unique_memorization_leaderboard` | `tahfidz_student_ayah_progress` |
| `20270404010000_crm_broadcast_idempotency` | `crm_broadcast_recipients`, `crm_broadcast_requests` |
| `20270406000000_alumni_community_events` | `alumni_community_events` |
| `20270407000000_hris_shift_scheduling` | `hris_shift_assignments`, `hris_shift_events`, `hris_shift_templates` |
| `20270408000000_alumni_tracer_study` | `alumni_tracer_mutation_requests`, `alumni_tracer_responses` |

Pemetaan ini mempersempit sumber sejumlah drift, tetapi tidak menutup 74 versi yang belum tercatat maupun membuktikan migration tersebut aman diterapkan pada PTSAS. Tinjauan dependency, DDL dan efek penuh tetap diperlukan sebelum promosi.

Inventaris lengkap per versi dan status ledger VQE tersedia di [Gap Ledger Migration Source–Production](../06_DATABASE/PRODUCTION_MIGRATION_SOURCE_GAP_2026-12-09.md). Pemeriksaan Hostinger **Open pull requests** masih kosong, dan CLI `hostinger`/`hpanel` tidak tersedia di workspace; UAT melalui preview yang menyajikan head PR #320 masih menunggu jalur preview aktif.

## Dampak Production untuk role Pegawai — baca-saja, 9 Desember 2026

- PTSAS menolak `Pegawai` pada kedua check constraint role (`user_profiles_role_check`, `profiles_role_check`), sedangkan VQE sudah mengizinkannya.
- Dari enam fungsi source migration `20270410000000_pegawai_operational_rbac`, lima ada di PTSAS tetapi belum memuat dukungan eksplisit `Pegawai`; `private.has_module_access` tidak ada. VQE memiliki keenam fungsi dengan dukungan Pegawai.
- Migration itu tercatat di VQE tetapi tidak di PTSAS. Ini membuktikan fitur role Pegawai dalam PR #320 belum dapat diaktifkan di Production. Jangan menerapkan migration penuh atau hanya memperbaiki ledger sebelum dependency, DDL, dan efek source dibandingkan.
- Pemeriksaan hanya katalog fungsi, constraint, dan ledger; tidak mengambil baris aplikasi dan tidak mengubah database.

## Revalidasi lanjutan — 9 Desember 2026

- GitHub masih menunjukkan PR #320 **Open / Draft / Mergeable**, head `d553405051dfa37133726c0b03192b654428c84d`, base `f07d362e7989b3278661c4094688fe62b6458200`. Tidak ada PR lain yang open pada pencarian repo saat pemeriksaan. Workflow Actions untuk head PR tersebut (`48221793118`) berstatus sukses; tidak ada review submission baru.
- Pembacaan ulang ledger tanpa menulis: source lokal memuat 174 file migration; VQE mencatat 172, seluruh nama cocok dan tidak ada versi tambahan. Dua migration source terbaru `20270411000000` dan `20270412000000` belum dicatat di VQE. PTSAS mencatat 100 versi; 74 versi source belum tercatat, tidak ada versi ekstra, dan tiga versi yang sudah tercatat memiliki nama kosong: `20261205000000`, `20261206000000`, dan `20270118000000`.
- Audit rute frontend menemukan seluruh 26 `ModuleId` memiliki penanganan di `src/App.tsx`. `ModulePlaceholder` hanya dipakai sebagai fallback serta untuk batas role Manajemen Pengguna; submenu yang memang belum aktif tetap memakai gerbang runtime masing-masing. Ini tidak membuktikan tiap fitur turunan sudah lulus simpan-baca.
- Validasi lokal ulang lulus: `test:customer-deployment-flags` (20 nilai publik, 41 gerbang server), `test:supabase-runtime-no-firebase` (193 modul aktif, 275 source, 26 rute Supabase), `test:rbac-permissions`, `test:hris-job-title-catalog`, `test:hris-shift-scheduling`, `test:user-messages`, `test:migration-preflight`, `test:api-route-auth-policy` (232 rute privat), `test:ui-copy`, `test:runtime-config-http`, `npm run lint`, `npm run build`, dan `git diff --check`.
- Build berhasil dengan peringatan ukuran chunk `react-pdf` sekitar 1,46 MB serta anotasi komentar paket Zod. Uji HTTP runtime hanya memakai loopback lokal. Uji database pgTAP mengandalkan hasil CI untuk head PR; tidak dijalankan terhadap Supabase live.
- Worktree lokal tetap memuat perubahan sebelumnya yang belum di-commit dan direktori `.supabase-cli-home/`. Build menghasilkan `dist/`; jangan commit artefak build, direktori CLI, secret, atau seluruh worktree secara massal. Tidak ada perubahan source, Supabase, Hostinger, PR, atau deployment pada revalidasi ini.
- Estimasi tetap **86% source/runtime** dan **60% UAT/handoff/cutover**. Belum ada bukti preview yang menyajikan head PR #320 untuk UAT Pegawai, migrasi PTSAS belum direkonsiliasi, dan bukti backup/restore Production belum tersedia.


## Lanjutan pekerjaan — 9 Desember 2026 (RBAC field-level)

- Setelah checkpoint sebelumnya, audit endpoint `GET /api/users` menemukan bahwa `linkedSantriId` masih dikirim meskipun izin `users.field.linked-student-identifiers` dimatikan. ID ini tidak digunakan sebagai teks pada daftar Pengguna.
- Perbaikan pada `src/server/userManagementPermissions.ts` sekarang memproyeksikan `linkedSantriId` hanya jika izin tersebut aktif; regresi ditambahkan ke `scripts/test-rbac-permissions.ts`. Commit kode `0d405df`, assertion `475a8fd`.
- CI run [48258169149](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/48258169149) untuk head kode `475a8fd` lulus **3/3 job**: frontend/runtime guard, pemasangan NPM, serta migrasi/API auth/pgTAP. Rehearsal database dalam CI memakai Supabase lokal sintetis; ini bukan UAT browser atau bukti pemulihan Production.
- Pemeriksaan statis build mengonfirmasi tidak ada dependency Firebase dan active frontend/server import graph tidak memakai Firebase. Klaim ini hanya untuk runtime aktif; artefak legacy yang tidak dimuat dapat tetap berada di repository.
- Hostinger preview PR #320 tetap gagal dimuat (`ERR_HTTP2_PROTOCOL_ERROR`) dan tidak menyajikan head terbaru. Tidak ada UAT tambahan pada perubahan RBAC ini. Staging VQE dan Production PTSAS tidak diubah.
- Estimasi tetap **85% source/runtime** dan **60% UAT/handoff/cutover**. Source fix dan CI lulus tidak menutup gerbang UAT atau rekonsiliasi Production.
- PR #320 tetap open/draft. Jangan merge atau menerapkan migration ke Production sebelum preview UAT, rekonsiliasi DDL/ledger/dependensi, serta bukti backup/restore Production tersedia.
- Checkout lokal lama tetap memiliki perubahan belum di-commit pada `scripts/test-api-auth-tenant.mjs`; perubahan tersebut tidak ditimpa atau dimasukkan ke PR. Git fetch lokal masih gagal dengan `getaddrinfo() thread failed to start`.

## Pembaruan pengerjaan — 9 Desember 2026 (hardening proyeksi HRIS)

- PR #320 tetap open/draft. Head kode yang divalidasi: `377666b3178d3faf9ffcf8c10351826be382c4a1`; base `main` pada `f07d362e7989b3278661c4094688fe62b6458200`.
- `src/lib/hrisPermissions.ts` kini memproyeksikan field respons HRIS melalui daftar kolom eksplisit untuk pegawai, presensi, cuti, unit organisasi, dan jabatan. Field kontak dan alasan/catatan cuti tetap mengikuti izin masing-masing.
- `scripts/test-rbac-permissions.ts` menambahkan regresi untuk membuktikan properti yang tidak diklasifikasikan—termasuk field identitas, lokasi presensi, lampiran privat, anggaran unit, rentang gaji, dan properti snapshot tambahan—tidak ikut dikirim.
- Ini hardening defense-in-depth. Tidak ada kebocoran aktif yang terbukti: service Supabase HRIS saat ini memilih/memetakan kolom yang dikenal secara eksplisit. Perubahan mencegah properti baru ikut terkirim tanpa ditinjau.
- CI pada head kode lulus **3/3 job** pada run [48263887969](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/48263887969): build/runtime guard, verifikasi instalasi NPM, dan migrasi/API auth/pgTAP. Uji database berlangsung di Supabase lokal terisolasi; smoke test backup/restore memakai data sintetis lokal dan bukan bukti pemulihan Production.
- Runtime aktif tetap terbukti Supabase-only oleh guard CI. Repository masih dapat memuat artefak legacy Firebase; klaim ini tidak menyatakan seluruh source tree bebas referensi legacy.
- Tidak ada perubahan VQE, PTSAS Production, migrasi live, feature flag, Auth, Storage, data aplikasi, atau deployment pada batch ini.
- Estimasi tetap **sekitar 85% source/runtime** dan **sekitar 60% UAT/handoff/cutover**. UAT PR preview head terbaru belum tersedia. Production masih memerlukan rekonsiliasi DDL dan urutan migrasi; snapshot baca-saja terakhir menunjukkan 100 entri ledger, 74 versi source belum tercatat, dan 3 entri tanpa nama. Bukti backup/restore Production belum tersedia.


## Lanjutan pengembangan — audit baca-saja PTSAS (9 Desember 2026)

### Pemeriksaan yang diperbarui

- Target Production terkonfirmasi sebagai proyek `ptsasgdvgrbdtgyqieie` melalui konektor Supabase yang berhasil membaca proyek. Pemeriksaan menggunakan kredensial lokal yang terabaikan Git; nilai kredensial tidak ditampilkan atau disimpan di dokumen.
- Perbandingan ulang source pada commit `bc94bf80ca3953f7d660635a0b8739c848272167` dengan ledger Production menemukan **174 file migrasi source** dan **100 versi pada ledger Production**. Sebanyak **74 versi source belum tercatat**; versi tertinggi source `20270412000000`, sedangkan ledger Production tertinggi `20270316000000`. Tidak ada versi ledger yang tidak ada di source.
- Tiga versi ledger Production tidak memiliki nama, tetapi versinya cocok dengan file source: `20261205000000` (`data_api_default_privilege_hardening`), `20261206000000` (`ppdb_legacy_candidate_import`), dan `20270118000000` (`crm_contact_management`). Daftar lengkap 74 versi yang belum tercatat tetap ada di `docs/active/06_DATABASE/PTSAS_PRODUCTION_MIGRATION_LEDGER_GAP_2026-12-09.md`.
- Katalog `public` berisi **162 tabel**; seluruhnya mengaktifkan RLS dan `FORCE ROW LEVEL SECURITY`. Terdapat **5 policy SELECT** dan **5 grant SELECT**, semuanya hanya untuk `authenticated` pada `candidate_documents`, `candidates`, `profiles`, `tenants`, dan `user_profiles`. Tidak ditemukan policy atau grant tabel langsung untuk `anon` maupun `PUBLIC`. Ini pemeriksaan metadata katalog, bukan uji alur login/API.
- Pemeriksaan role Production menemukan constraint `profiles_role_check` dan `user_profiles_role_check` belum menerima role `Pegawai`. Fungsi `public.has_module_access(text)` masih ada sebagai `SECURITY DEFINER`, dapat dipanggil `authenticated`, tidak dapat dipanggil `anon`; helper `private.has_module_access(text)` belum ada. Jalur role Pegawai/HRIS belum boleh diaktifkan di Production sebelum skema dan dependensinya ditinjau.
- Repository hanya memiliki **satu PR terbuka**, yaitu **#320**, masih draft. Head `bc94bf80ca3953f7d660635a0b8739c848272167`, base `main` pada `f07d362e7989b3278661c4094688fe62b6458200`. Tiga pemeriksaan CI wajib sukses; pemeriksaan Supabase Preview berstatus skipped.
- CI membuktikan graph runtime dan dependency aktif bebas Firebase pada source yang diuji. Shim dan artefak legacy masih ada; klaim yang tepat tetap “runtime aktif yang diuji tidak memakai Firebase,” bukan “seluruh repository bebas referensi Firebase.”
- Estimasi belum berubah: source/runtime sekitar **85%**; UAT, handoff, dan cutover sekitar **60%**. Ini bukan pernyataan siap Go Live.

### Batas batch ini

Pemeriksaan hanya membaca metadata migrasi dan katalog PostgreSQL; tidak membaca baris data aplikasi. Tidak ada perubahan skema, data, feature flag, staging, Production, atau deployment. Staging VQE tidak diperiksa ulang pada batch ini. Tidak ada migrasi Production yang aman dijalankan sebelum rekonsiliasi DDL/dependensi dan bukti backup/restore.

### Pekerjaan berikutnya

1. Selesaikan UAT pada preview yang benar-benar menyajikan head PR #320; preview head terkini belum terbukti tersedia.
2. Lanjutkan audit parity dan permission seluruh modul pada build yang sama, termasuk validasi simpan-baca serta penolakan endpoint.
3. Untuk Production, tuntaskan rekonsiliasi DDL aktual, dependensi/urutan migrasi, dan latihan backup/restore yang dapat dibuktikan. Jangan menjalankan migrasi massal berdasarkan selisih ledger saja.

## Lanjutan pengembangan — penyaringan tindakan Tahfidz (9 Desember 2026)

- Pemeriksaan ulang GitHub menunjukkan PR #320 masih **open/draft**, mergeable, head `6dac0b126f7af3dae864df1a632eb4af7702ca46`, base `main` pada `f07d362e7989b3278661c4094688fe62b6458200`. Belum ada review atau thread review. CI untuk head tersebut lulus 3/3 job pada run [48282637271](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/48282637271). Hasil itu menguji head GitHub, bukan perubahan lokal batch ini.
- Dalam mode Supabase, tombol “Aktifkan Pengingat” sebelumnya tetap terlihat meski dinonaktifkan dan tidak memiliki layanan persisten. `src/pages/TahfidzManager.tsx` kini menyembunyikan tombol itu pada runtime Supabase; jalur legacy tidak diubah. Regresi ditambahkan di `scripts/test-rbac-permissions.ts`.
- Perubahan lokal yang belum dikirim ke GitHub: `src/pages/TahfidzManager.tsx`, `src/rbac.ts`, dan `scripts/test-rbac-permissions.ts`. Tidak ada commit, push, merge, atau deployment.
- Verifikasi lokal sesudah perubahan lulus: `test:rbac-permissions`, `test:supabase-runtime-no-firebase`, `test:tahfidz-leaderboard`, `test:tahfidz-achievements`, `test:supabase-quran-catalog`, `test:auth-recovery-redirect`, `lint`, `build`, dan `git diff --check`. Uji katalog Quran menampilkan HTTP 503 dari mock yang sengaja dipasang untuk memverifikasi kegagalan tertangani; ini bukan panggilan live.
- Guard runtime pada worktree menghitung 194 modul aktif, 276 file source tanpa impor paket Firebase, 26 route Supabase, serta tidak menemukan dependency Firebase aktif. Klaim tetap terbatas pada runtime/import graph; artefak legacy repository belum dinyatakan terhapus seluruhnya.
- Build sukses dengan peringatan yang sudah diketahui: komentar anotasi Zod diabaikan oleh Rollup dan chunk `react-pdf` sekitar 1,46 MB.
- Tidak ada akses atau perubahan pada VQE, Production PTSAS, feature flag, Auth, Storage, data aplikasi, atau hosting. UAT visual PR head tetap belum terbukti.
- Estimasi tidak berubah: source/runtime **sekitar 85%**; UAT/handoff/cutover **sekitar 60%**. Produksi masih memerlukan rekonsiliasi DDL/ledger/dependensi, urutan migrasi aman, bukti backup/restore, serta UAT pada build yang benar.

## Status diteruskan — PR #320 dan pemeriksaan Supabase (9 Desember 2026)

Bagian ini memperbarui status PR dan temuan baca-saja sejak catatan “penyaringan tindakan Tahfidz” di atas.

- GitHub PR #320 tetap **open/draft/mergeable**. Head remote 38eac22afb323ac230b499424730227c908f9e5f; tree 90dca111752c0725afbdb97dc85f2bc78eca26b3. Tree sama dengan commit lokal 7ee0d17, jadi perubahan yang dikirim cocok dengan sumber lokal. PR memuat 153 file; belum ada review atau thread review.
- CI head PR 38eac22 lulus **3/3 job** pada run [48303296486](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/48303296486): frontend build/runtime guard, instalasi NPM, dan migration/API auth/pgTAP. Jalur database memakai Supabase lokal terisolasi; backup/restore yang diuji memakai data sintetis lokal, bukan Production.
- Uji lokal sesudah patch lulus: test:rbac-permissions dan test:supabase-runtime-no-firebase. Guard menghitung 194 modul runtime aktif, 276 file source tanpa impor paket Firebase, 26 route Supabase, dan 26 route migrasi lama tertutup. Klaim tetap khusus runtime aktif, bukan seluruh artefak legacy dalam repository.
- Perbaikan Tahfidz membatasi override per akun untuk komentar, penilaian audio, dan pengingat yang belum memiliki workflow Supabase tersimpan; kontrol komentar dan pengingat terkait juga tidak ditampilkan dalam runtime Supabase. Jalur legacy tidak diubah.
- Inventaris migration baca-saja menunjukkan source/VQE memiliki 174 versi dan Production memiliki 100; Production belum mencatat 74 migration source. Secara khusus 20270209000000_harden_ppdb_trigger_search_path dan 20270210000000_internalize_tenant_rls_helpers ada di source/VQE tetapi tidak terdaftar di Production.
- Supabase Production advisor menandai fungsi timestamp PPDB dengan search_path mutable serta empat fungsi SECURITY DEFINER di schema public yang bisa dijalankan authenticated (current_app_role, current_tenant_id, has_module_access, is_tenant_admin). Source sudah memiliki migration hardening/internalisasi terkait, tetapi belum boleh dianggap diterapkan di Production hanya dari keberadaan file.
- Advisor juga melaporkan perlindungan sandi bocor nonaktif di PTSAS dan VQE; RLS tanpa policy pada 157 tabel Production dan 182 tabel VQE (informasi bahwa akses langsung ditutup, bukan bukti sendiri atas keamanan route server); serta temuan performa seperti foreign key tanpa indeks dan indeks duplikat/tidak terpakai. Health advisor tidak melaporkan temuan. Semua temuan perlu dinilai dan dipetakan; tidak ada perubahan konfigurasi/database yang dibuat.
- Tidak ada perubahan pada VQE, PTSAS Production, Auth, Storage, data aplikasi, migration ledger, feature flags, atau hosting pada batch ini. UAT UI pada preview yang menyajikan head #320 masih belum terbukti.
- Estimasi tetap **sekitar 85% source/runtime** dan **sekitar 60% UAT/handoff/cutover**; ini bukan deklarasi siap Go Live.

### Gate berikutnya

1. Selesaikan UAT role dan alur simpan-baca pada preview yang benar-benar menyajikan head #320.
2. Rekonsiliasi migration/DDL Production dan urutan dependensi; jangan terapkan 74 migration hanya berdasarkan selisih ledger.
3. Dapatkan bukti backup/restore Production serta tinjau warning keamanan/performa sebelum persiapan cutover.
