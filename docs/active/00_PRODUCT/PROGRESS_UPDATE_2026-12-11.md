# Pembaruan Progres ERP4 — 11 Desember 2026

Addendum validasi terbaru pada head PR #320 `43b0553`: [hasil pengujian lokal, CI, dan snapshot VQE](PROGRESS_UPDATE_2026-12-11_VALIDATION_ADDENDUM.md).

## Posisi

- Source/runtime: **86%**.
- UAT, handoff, dan cutover: **63%**.
- Produk belum siap Go Live. Persentase ini estimasi berbasis gerbang rilis yang sudah dibuktikan, bukan persentase jumlah modul.

## Yang selesai pada checkpoint ini

- Kode PR #320 pada head `4a874d9` lulus CI **3/3 job** pada run `48739697085`; checkpoint dokumentasi `116f81e` lulus **3/3** pada run `48743575886`, dan review Advisor terbaru pada commit `f34a381` lulus **3/3** pada run `48745806329`.
- Tes lokal RBAC, aturan autentikasi route API, typecheck, pesan pengguna, dan pemeriksaan salinan UI lulus pada source PR.
- Guard runtime dan bundel mendukung bahwa runtime aktif memakai Supabase tanpa SDK/persistensi Firebase. Ini tidak berarti semua artefak Firebase historis dihapus dari repositori.
- UAT VQE untuk hak Ustadz atas Tahfidz → Pencapaian Tahfidz lulus untuk simpan, baca setelah login ulang, penolakan tampilan, serta pemulihan izin. Override pra-uji `tahfidz.field.recorded-by=false` tetap dipertahankan. Production tidak disentuh.
- Audit status PR #1–#13 dicatat pada [rekonsiliasi PR #1–#13](PR_1_11_RECONCILIATION_2026-12-11.md). PR #1–#11 closed tetapi unmerged; PR #12–#13 merged. Source saat ini dipetakan sebagai penerus; branch lama tidak digabung ulang.

## Pekerjaan yang tersisa

1. Perluas UAT simpan-baca dan penolakan akses untuk matriks role, tab, tindakan, field, tenant, serta alur modul pada build yang sama dengan PR #320.
2. Tinjau seluruh gap fitur yang masih disebut aplikasi, termasuk alur yang memang belum tersedia, agar materi komersial tidak menyamakan stub dengan fitur jadi.
3. Tim database/backend perlu menyelesaikan rekonsiliasi DDL Production, dependency dan urutan migrasi, menilai advisor/security, serta memberi bukti backup yang benar-benar berhasil dipulihkan.
4. Setelah bukti tersebut tersedia, buat rencana promosi migrasi yang kompatibel dan verifikasi deployment pada environment pelanggan. Jangan menyamakan ledger dengan bukti kesetaraan DDL.
5. PR #320 tetap open/draft. Perbaikan RBAC awal telah didorong pada branch PR, kemudian perbaikan copy/CI pada commit 5d15b65. UAT satu izin Tahfidz tidak mencakup seluruh 162 file atau matriks RBAC. CI head 5d15b65 gagal pada pgTAP test 59 karena service_role masih dapat menjalankan helper Donasi langsung. Migration korektif 20270414000000 dan assertion preflight baru sudah disiapkan di worktree; CI untuk perubahan ini masih menunggu.

## Snapshot ledger migrasi baca-saja — 11 Desember 2026

Perbandingan versi/nama source dengan katalog migrasi Supabase dilakukan tanpa membaca record aplikasi dan tanpa menulis database:

- Source memiliki 176 file migrasi; versi tertinggi adalah 20270414000000 (revoke langsung helper Donasi untuk service_role).
- VQE memiliki 175 entri; dua versi source belum tercatat: 20270413000000 (alias ledger 20261211024459 dengan SQL identik) dan migration korektif 20270414000000 yang baru disiapkan. Tidak ada perubahan VQE atau Production.
- PTSAS Production memiliki 100 entri. Ada 76 versi source yang belum tercatat, tidak ditemukan versi Production tambahan, dan tiga baris tidak memiliki nama: `20261205000000`, `20261206000000`, `20270118000000`. Nama source berdasarkan versi masing-masing adalah `data_api_default_privilege_hardening`, `ppdb_legacy_candidate_import`, dan `crm_contact_management`.
- Ledger hanyalah metadata versi/nama. Snapshot ini tidak membuktikan kesamaan DDL, urutan dependency yang aman, atau kemampuan restore backup Production.

## Batas lingkungan

- VQE `vqemuyzveuirlkvdggjd`: dipakai untuk UAT sintetik; override uji sudah dipulihkan.
- PTSAS `ptsasgdvgrbdtgyqieie`: tidak ada migrasi, perubahan data, flag, Auth, Storage, atau deployment pada checkpoint ini.
- Data dummy Firestore tidak disalin. Runtime aktif Supabase-only; dokumen dan artefak migrasi lama masih boleh ada di repo selama tidak digunakan jalur runtime.

## Advisor Production baca-saja — 11 Desember 2026

Advisor PTSAS dijalankan melalui MCP baca-saja. Tidak ada perubahan database atau konfigurasi Production.

### Keamanan

- `rls_enabled_no_policy`: INFO, 157 tabel tanpa policy. Pemeriksaan katalog terpisah menemukan 162/162 tabel `public` memakai RLS dan `FORCE ROW LEVEL SECURITY`; hanya lima tabel memiliki policy `SELECT` dan grant `SELECT` untuk `authenticated`, tanpa grant tabel untuk `anon` atau `PUBLIC`. Tanpa policy, akses langsung ditolak secara bawaan. Ini bukan bukti keamanan route server: service role melewati RLS, sehingga autentikasi, tenant, dan izin pada setiap API tetap harus diuji.
- `function_search_path_mutable`: WARN pada `public.erp4_ppdb_update_updated_at_column()`. Source memiliki `20270209000000_harden_ppdb_trigger_search_path.sql`, yang menetapkan `search_path = pg_catalog`.
- `authenticated_security_definer_function_executable`: WARN pada empat helper di schema `public` (`current_app_role`, `current_tenant_id`, `has_module_access`, `is_tenant_admin`). Source memiliki `20270210000000_internalize_tenant_rls_helpers.sql`, yang memindahkannya ke schema `private` sambil mempertahankan OID dan izin internal untuk RLS. Status DDL Production dan daftar schema Data API yang diekspos belum dibuktikan.
- `auth_leaked_password_protection`: WARN; perlindungan kata sandi bocor Supabase Auth nonaktif. Tidak diubah. Perlu diaktifkan dan diverifikasi pada pengaturan Auth Production sebelum akun pelanggan digunakan.

### Kinerja dan kesehatan

- `auth_rls_initplan`: WARN pada dua policy profil. Source `20270211000000_optimize_profile_rls_initplans.sql` mengubah policy agar ekspresi konteks dievaluasi sekali per pernyataan.
- `unindexed_foreign_keys`: INFO, 269 temuan. Source `20270330000000_add_core_composite_fk_indexes.sql` menambah indeks untuk 13 FK inti, bukan seluruh temuan. File migration memperingatkan bahwa `CREATE INDEX` standar dapat menahan penulisan; ukuran tabel dan jendela pemeliharaan harus dinilai sebelum promosi.
- `duplicate_index`: WARN untuk dua indeks identik pada `document_records`. Source `20270227000000_remove_redundant_document_number_index.sql` menghapus indeks lama yang redundan.
- `unused_index`: INFO, 89 indeks belum terpakai. Jangan menghapusnya hanya berdasarkan snapshot ini; perlu bukti beban kerja representatif.
- Advisor kesehatan tidak menemukan lint.

Versi source yang terkait temuan advisor tersebut tidak tercatat pada snapshot ledger Production. Itu **tidak membuktikan DDL belum ada**: perubahan mungkin pernah diterapkan di luar migrasi atau memakai versi berbeda. Sebelum menyusun urutan promosi, tim backend tetap perlu mencocokkan DDL dan constraint aktual, dependensi object, serta dampak lock. Jangan menjalankan migration atau memperbaiki ledger Production dari temuan advisor saja.

## Pembaruan RBAC dan peran Pegawai — 11 Desember 2026

- PR #320 masih satu-satunya PR terbuka di repo; status open/draft, mergeable, dan belum memiliki review thread. CI head 5d15b65 gagal pada satu assertion helper Donasi. Migration korektif baru dan preflight sudah diperbarui secara lokal; hasil CI terbaru harus lulus sebelum PR siap ditinjau atau digabung. Supabase Preview tetap dilewati karena branch tidak terkait Supabase Branch.
- Pembacaan VQE mengonfirmasi untuk Ustadz sintetis bahwa `tahfidz.tab.badges` tidak memiliki override (`null`), sedangkan `tahfidz.field.recorded-by=false` tetap tersimpan. Admin siap; form ditutup tanpa menyimpan dan tidak ada penulisan database.
- Source PR #320 sudah memiliki role umum `Pegawai`, default-deny, dengan batas modul HRIS, Koperasi, Laundry, dan Donasi; izin per tab/tindakan/kelompok data tetap dibatasi oleh kebijakan role. Healthcare/UKS tidak termasuk batas Pegawai.
- Metadata VQE mengonfirmasi role database `pegawai`, tabel serta fungsi pengaitan akun HRIS dan pencatatan kehadiran sudah tersedia. Pada tenant UAT terdapat **0 akun Pegawai aktif**, **4 rekaman pegawai aktif belum tertaut**. DDL lengkap tetap harus direkonsiliasi; keberadaan object bukan bukti file migrasi dan urutannya cocok.
- Pada head tersebut, `npm run test:rbac-permissions`, `npm run test:hris-employee-account-scope`, dan `npm run test:supabase-runtime-no-firebase` lulus. Runtime check melaporkan 194 modul aktif, 276 file source tanpa import paket Firebase, 26 route Supabase, 26 route migrasi lama tertutup, dan kebijakan persistensi browser lulus. Ini bukti source lokal/CI, bukan UAT per bagian.
- Audit dokumentasi menemukan status Pegawai pada laporan 30 November masih memakai temuan lama. Laporan diperbarui untuk membedakan snapshot historis dan implementasi PR #320. Uji regresi lokal ditambah untuk proyeksi tab/aksi/data Pegawai Koperasi, Laundry, dan ZIZWAF; `npm run test:rbac-permissions` lulus setelah penambahan. Perubahan dokumentasi dan tes masih lokal, belum di-commit atau di-push.
- Audit test database menemukan guard SQL Pegawai untuk Koperasi dan Donasi belum punya assertion PgTAP khusus. Ditambahkan 17 assertion: default-deny, grant eksplisit, larangan operasi yang memerlukan Keuangan, input izin cacat, override Admin, dan hak eksekusi guard. Plan PgTAP cocok 70/70 dan `npm run test:rbac-permissions` memeriksa konsistensi batas modul Pegawai serta jumlah plan. Tes PgTAP belum dijalankan terhadap PostgreSQL lokal karena Docker/Supabase CLI tidak tersedia.
- Pemeriksaan browser menemukan label keamanan di formulir tambah pengguna masih mengabaikan role Pegawai walaupun pilihan rolenya tersedia. Source diperbarui agar keterangan hak Admin/SuperAdmin akurat dan ditambahkan assertion regresi pada uji RBAC. Form ditutup tanpa membuat akun.
- Setelah perubahan tersebut, `npm run lint`, `npm run test:rbac-permissions`, dan `npm run build` lulus. Build mengeluarkan peringatan nonfatal dari komentar anotasi Zod dan ukuran beberapa chunk di atas 500 kB (terbesar `react-pdf.browser` sekitar 1,46 MB); ini kandidat optimasi performa, bukan build failure.
- Perintah `docker` dan `supabase` tidak tersedia di workspace, jadi replay migration lokal belum dapat dijalankan. File `.env` lokal menunjuk ke VQE tetapi tidak memuat flag runtime. Preview loopback `http://localhost:3002/` dijalankan ulang dengan 38 flag runtime aktif pada proses lokal saja; file `.env`, Hostinger, VQE, dan Production tidak diubah. Halaman mengembalikan HTTP 200; route dashboard, HRIS, Finance, dan Tahfidz yang dilindungi mengembalikan 401 tanpa sesi, bukan 503. Ini membuktikan gate aktif, bukan alur baca data setelah autentikasi. Admin perlu memuat ulang dan mengonfirmasi ringkasan; verifikasi manual formulir tambah pengguna masih menunggu. Tidak ada akun Pegawai yang dibuat.
- **Pekerjaan berikutnya:** perbarui preview ke checkout terbaru, lalu UAT Pegawai HRIS dengan akun sintetis yang ditautkan ke rekaman pegawai sintetis; lanjutkan dengan Koperasi, Laundry, dan ZIZWAF secara terpisah, termasuk uji penolakan tab/tindakan/data dan row-scope. PR #320 tetap draft sampai UAT matriks serta gerbang migrasi/Production ditutup.

Estimasi progres tetap **86% source/runtime** dan **63% UAT, serah terima, dan cutover**. Production tidak diubah.


## Addendum pembaruan baca-saja — 11 Desember 2026

Bagian ini menggantikan status CI dan inventaris Production yang lebih lama di atas jika berbeda. Tidak ada data aplikasi, skema, konfigurasi, migrasi, flag, atau deployment Production yang diubah.

- PR #320 masih **open/draft** dan satu-satunya PR terbuka. Head terverifikasi pada **1cd7b0c**; GitHub Actions run [48810483328](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/48810483328) selesai **3/3 job sukses**. Supabase Preview dilewati karena branch belum terhubung ke Supabase Branch. Ini memperbarui catatan lama yang masih menyebut pgTAP gagal dan CI perubahan korektif menunggu.
- Guard **test:supabase-runtime-no-firebase** menelusuri graph import frontend dan server, memeriksa semua file sumber untuk paket Firebase, memastikan paket dan manifest/rules Firebase root tidak ada, serta menolak shim lama masuk ke graph runtime. **src/firebaseUtils.ts** masih ada sebagai shim gagal-aman yang tidak dipakai runtime; hasilnya membuktikan jalur runtime/build aktif bebas Firebase, bukan penghapusan seluruh istilah atau riwayat Firebase dari repositori.
- Snapshot katalog Production terbaru: **100** entri ledger sampai **20270316000000**; **76** versi source belum tercatat dan **3** baris belum bernama. Ada **162** tabel dasar di **public**, semuanya memakai RLS dan FORCE RLS; hanya 5 tabel memiliki policy (total 5 policy). Ketiadaan policy menutup akses langsung melalui RLS secara bawaan, tetapi tidak membuktikan pembatasan route server yang memakai service role.
- Schema **private** belum ada. Empat helper tenant/role masih **SECURITY DEFINER** di **public**; **authenticated** dan **service_role** dapat menjalankannya, sedangkan pemeriksaan privilege untuk **anon** bernilai false. Daftar schema Data API yang diekspos belum diverifikasi.
- Constraint role **profiles** dan **user_profiles** belum menerima Pegawai; tabel event pengaitan akun HRIS belum ada. Katalog **quran_surahs**, kolom **tahfidz_records.surah_number**, dan pemicu validasi surat/ayat belum ada. Helper **public.assert_donation_admin(uuid,uuid)** masih dapat dijalankan **service_role**.
- Source memiliki migration yang berkaitan dengan gap tersebut, termasuk **20270210000000_internalize_tenant_rls_helpers** dan **20270409000000–20270414000000**; versi-versi itu belum tercatat pada ledger Production. Ini belum membuktikan DDL aktual berbeda secara keseluruhan. Perlu rekonsiliasi DDL, ketergantungan dan urutan sebelum menyusun promosi; tidak ada migrasi Production yang dijalankan.
- UAT lintas role, tab, tindakan, field, tenant, dan modul belum lengkap. Bukti backup Production yang berhasil direstore juga belum tersedia. Rehearsal CI memakai basis data sintetis dan tidak menggantikannya.
- Estimasi tetap: **source/runtime 86%**; **UAT, handoff, dan cutover 63%**. Produk belum dinyatakan siap Go Live.
