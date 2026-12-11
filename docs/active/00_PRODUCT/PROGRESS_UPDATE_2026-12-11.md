# Pembaruan Progres ERP4 — 11 Desember 2026

## Posisi

- Source/runtime: **86%**.
- UAT, handoff, dan cutover: **63%**.
- Produk belum siap Go Live. Persentase ini estimasi berbasis gerbang rilis yang sudah dibuktikan, bukan persentase jumlah modul.

## Yang selesai pada checkpoint ini

- PR #320 head `4a874d9e594f7415bfd4544cfcdabfb729f1e29f` lulus CI **3/3 job**: migration/API/pgTAP, build dan guard bundel Firebase, serta instalasi NPM lingkungan pelanggan.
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
