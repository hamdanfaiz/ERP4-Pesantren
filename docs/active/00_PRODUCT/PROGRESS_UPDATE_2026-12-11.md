# Pembaruan Progres ERP4 — 11 Desember 2026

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
5. PR #320 tetap open/draft. UAT satu izin Tahfidz tidak mencakup seluruh 161 file perubahan atau seluruh matriks RBAC; perubahan tidak digabung ke `main` dan tidak dideploy.

## Snapshot ledger migrasi baca-saja — 11 Desember 2026

Perbandingan versi/nama source dengan katalog migrasi Supabase dilakukan tanpa membaca record aplikasi dan tanpa menulis database:

- Source memiliki 175 file migrasi; versi tertinggi `20270413000000` (`hris_employee_account_scope`).
- VQE memiliki 175 entri, tetapi satu versi source belum tercatat: `20270413000000`. Sebaliknya VQE menyimpan versi `20261211024459` dengan nama `hris_employee_account_scope`. Ini alias versi; kesamaan nama tidak membuktikan bahwa isi DDL sama. Jangan jalankan ulang DDL atau memperbaiki ledger tanpa memastikan isi dan prosedur rekonsiliasi.
- PTSAS Production memiliki 100 entri. Ada 75 versi source yang belum tercatat, tidak ditemukan versi Production tambahan, dan tiga baris tidak memiliki nama: `20261205000000`, `20261206000000`, `20270118000000`. Nama source berdasarkan versi masing-masing adalah `data_api_default_privilege_hardening`, `ppdb_legacy_candidate_import`, dan `crm_contact_management`.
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
