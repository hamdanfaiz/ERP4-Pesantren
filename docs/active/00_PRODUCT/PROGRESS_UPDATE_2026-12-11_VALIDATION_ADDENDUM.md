# Addendum validasi ERP4 — 11 Desember 2026

Dokumen ini mencatat pemeriksaan lanjutan pada PR #320 setelah checkpoint progres 11 Desember. Temuan ini melengkapi snapshot lama; tidak ada migrasi, data, flag, Auth, Storage, atau deployment cloud yang diubah.

## Source dan CI

- Repo: `hamdanfaiz/ERP4-Pesantren`; PR #320 masih **open/draft**, head `43b05533644bd53425e2308d9d267117240cc67d`, base `f07d362e7989b3278661c4094688fe62b6458200`.
- GitHub Actions run `48786520927` pada head tersebut lulus **3/3 job**: build frontend/Firebase bundle guard, migration/API auth/pgTAP, dan pemasangan NPM untuk environment pelanggan. Supabase Preview dilewati karena branch belum terhubung ke Supabase Branch.
- Pemeriksaan runtime lokal melaporkan 194 modul aktif tanpa Firebase, 276 berkas source tanpa import paket Firebase, 26 route Supabase, 26 route migrasi lama ditutup, dan tidak ada penulisan aktif ke `localStorage`. Ini membuktikan jalur runtime aktif Supabase-only; artefak migrasi dan dokumentasi historis masih ada.
- Build dan lint lokal lulus. Build masih mengeluarkan peringatan ukuran chunk `react-pdf.browser` sekitar 1,46 MB serta anotasi komentar Zod yang diabaikan Rollup; tidak menggagalkan build.
- Guard CI mencatat seluruh **87 skrip tes package** dijadwalkan pada workflow tes database Supabase.

## Validasi lokal yang lulus

- Keamanan dan akses: RBAC per role/tab/tindakan/kolom; kebijakan auth **234 route privat**, 9 route publik eksplisit, 3 route deny-only; pemulihan kata sandi/redirect; keamanan 14 skenario pesan error; preflight migrasi; dan konfigurasi 41 flag server fail-closed.
- PPDB dan Keuangan: aturan validasi pendaftaran publik, impor CSV/legacy, kelayakan kamar saat onboarding, proyeksi cakupan unit Keuangan, filter unit, arus kas, serta tren Keuangan.
- HRIS, Wali, dan Alumni: katalog jabatan tertaut ke formulir pegawai dan penulisan pegawai tenant-scoped; cakupan akun pegawai; jadwal shift; impor pegawai; pemilihan santri Wali; undangan akun; pendaftaran Wali; alur Alumni.
- Pendidikan dan operasional: portal, pagination dan konflik jadwal Akademik; skenario CBT kalender/dashboard/paket/pemantauan/pengaturan/pagination/pratinjau peserta/sinkronisasi jawaban/batas waktu; katalog Al-Qur’an, pagination, target, pencapaian dan leaderboard Tahfidz; impor koperasi; serta impor dan aset privat Perpustakaan.
- Data Induk: transfer CSV aman, rencana impor santri, pagination, dan kontrak Naming Series.

## Batas pengujian lokal

- Empat tes HTTP yang menyalakan stack Supabase lokal (`test:api:auth-tenant`, `test:api:finance-storage`, `test:api:library-storage`, `test:api:document-center`) tidak berjalan pada workstation karena `supabase` CLI tidak ditemukan (`spawnSync supabase ENOENT`). Pemeriksaan ketersediaan juga tidak menemukan Docker atau CLI lokal.
- Kegagalan tersebut adalah prasyarat lingkungan, bukan assertion aplikasi. Workflow GitHub pada head yang sama berhasil menjalankan job migrasi, API auth, pgTAP, Storage, PPDB, dan backup/restore sintetis.
- Build lokal membuka dashboard Admin UAT dan daftar PPDB. Dua kemampuan PPDB—pengelolaan berkas dan penerbitan tagihan kandidat—masih mati melalui feature flag. Nilai default `.env.example` untuk flag tersebut tetap `false`; jangan mengaktifkan pada staging/Production sebelum lineage migrasi VQE dan uji baca-simpan-baca beres.

## Snapshot VQE staging baca-saja

- Pemeriksaan katalog migrasi Supabase VQE hanya membaca metadata: **176** berkas migration pada source, **175** baris ledger VQE.
- Source versi `20270413000000` dan `20270414000000` belum tercatat pada versi ledger yang sama. Ledger masih mempunyai versi alias `20261211024459` bernama `hris_employee_account_scope`, sedangkan source memakai versi `20270413000000`. Kesamaan nama tidak membuktikan DDL identik dan alias harus direkonsiliasi sebelum `db push`.
- Tidak ada migration atau data yang ditulis ke VQE. Snapshot ini tidak membuktikan kesetaraan DDL penuh.

## Production dan kesiapan rilis

- PTSAS Production tidak dibaca atau diubah dalam pemeriksaan ini. Snapshot lama tetap menyebut 100 entri ledger, 76 versi source belum tercatat, dan 3 entri tanpa nama; DDL aktual, dependency/urutan, serta bukti pemulihan backup Production belum diverifikasi.
- UAT lintas seluruh role, modul, tab, tindakan, field, dan tenant masih belum lengkap. Hasil unit/CI tidak menggantikan validasi transaksi baca-simpan-baca pada akun uji di staging.
- Estimasi tetap: **source/runtime 86%**; **UAT, handoff, dan cutover 63%**. Produk belum dinyatakan siap Go Live.

## Pekerjaan berikutnya

1. Sediakan Supabase CLI dan Docker pada workstation atau gunakan workflow CI yang menjalankan stack Supabase lokal untuk menutup gap tes HTTP workstation.
2. Rekonsiliasi alias VQE dengan SQL source dan file ledger; terapkan migrasi staging hanya setelah preflight/dry-run bersih, lalu verifikasi katalog dan alur PPDB.
3. Aktifkan flag PPDB dokumen/tagihan hanya di staging setelah migrasi dan Storage/RLS/role berhasil diuji; jangan ubah Production.
4. Perluas UAT role sintetis dan tenant untuk modul lain. PTSAS Production tetap menunggu peninjauan DDL/dependency dan bukti backup-restore yang dapat dipulihkan.

## Follow-up staging baca-saja — 11 Desember 2026

- Preview lokal `127.0.0.1:3002/health/ready` merespons HTTP 200. Endpoint publik `/runtime-config.json` menyajikan nilai flag klien tanpa cache; flag PPDB dokumen dan tagihan pada proses lokal masih kosong. Endpoint ini bukan bukti konfigurasi Hostinger.
- Katalog VQE menunjukkan `hris_employee_account_link_events` ada dengan RLS dan FORCE RLS; trigger `hris_attendance_pegawai_scope_guard` serta fungsi HRIS Pegawai juga ada. `link_hris_employee_account` dan `record_hris_attendance` dapat dieksekusi `service_role`, sesuai grant source; fungsi trigger guard tidak dapat dipanggil langsung. Ini membuktikan sebagian keadaan katalog, bukan kesamaan SQL migration dengan source.
- `public.assert_donation_admin(uuid,uuid)` masih `SECURITY DEFINER` dan dapat dieksekusi `service_role`. Source migration `20270414000000_donation_guard_service_role_revoke.sql` mencabut hak itu; versi tersebut belum tercatat di ledger VQE. Migration tidak diterapkan karena lineage versi HRIS sebelumnya masih memakai alias `20261211024459` dan perlu direkonsiliasi lebih dahulu.
- PR Hostinger masih menampilkan preview `modular-mistyrose-heron-40.hostingersite.com` pada commit `0618053` (6 Desember), bukan head PR terbaru. Tidak ada pengaturan hosting yang diubah pada pemeriksaan ini.
- Semua query VQE pada follow-up ini hanya membaca katalog/metadata; tidak ada baris aplikasi, migration, atau flag cloud yang ditulis. PTSAS Production tidak disentuh.


## Validasi ulang Production dan CI — 11 Desember 2026

### CI PR #320
- Head kode PR: `39b751cc6e26ed03bae246af92e621fcbe6eb274`; run [48823918657](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/48823918657) lulus **3/3 job**. Addendum audit ini ditambahkan pada commit dokumentasi `1905f5dffcb62df1b054ecbd67bd0ba9bb338a02`; run [48826193412](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/48826193412) juga lulus **3/3 job**: build frontend dan guard bundel Firebase, migration/API auth/pgTAP, serta pemasangan NPM untuk lingkungan pelanggan.
- Job database mengulang migrasi pada Supabase lokal terisolasi dengan baseline historis Production per 6 November 2026, lalu menjalankan pgTAP, pemeriksaan isolasi tenant, alur Storage, dan backup/restore lokal. Ini bukan bukti backup/restore atau rehearsal pada database Production terkini.
- Supabase Preview dilewati karena branch GitHub tidak terkait dengan Supabase Branch. Tidak ada branch database yang dibuat.

### PTSAS Production — metadata dan katalog baca-saja
- Ledger berisi **100 entri**, dari `20260603000000` sampai `20270316000000`. Enam versi source berikut tidak tercatat: `20270209000000`, `20270210000000`, `20270211000000`, `20270227000000`, `20270330000000`, dan `20270414000000`. Perbedaan ledger sendiri tidak membuktikan DDL aktual tidak ada; tetap perlu rekonsiliasi katalog sebelum menyusun urutan promosi.
- Katalog saat ini menempatkan empat helper RLS `current_app_role()`, `current_tenant_id()`, `has_module_access(text)`, dan `is_tenant_admin()` di schema `public`; semuanya `SECURITY DEFINER` dan role `authenticated` memiliki `EXECUTE`. Advisor memberi empat peringatan. Source `20270210000000_internalize_tenant_rls_helpers.sql` memindahkan helper ke schema internal; hak eksekusinya dibutuhkan untuk policy RLS dan tidak boleh dicabut massal tanpa mengikuti desain source.
- Dua policy profil masih memanggil fungsi Auth/konteks secara langsung per baris. Advisor memberi dua peringatan performa; source `20270211000000_optimize_profile_rls_initplans.sql` belum tercatat di ledger.
- Fungsi trigger PPDB `public.erp4_ppdb_update_updated_at_column()` tidak mengunci `search_path`; Advisor memberi satu peringatan keamanan. Source `20270209000000_harden_ppdb_trigger_search_path.sql` belum tercatat di ledger.
- `document_records` memiliki dua unique index dengan definisi identik: `(tenant_id, lower(btrim(document_number)))`. Advisor menandai duplikasi ini; source `20270227000000_remove_redundant_document_number_index.sql` belum tercatat di ledger. Jangan menghapus index sebelum dependensi constraint dan DDL dibandingkan.
- Source `20270330000000_add_core_composite_fk_indexes.sql` menambahkan 13 index FK inti: **0/13** terdaftar dengan nama source pada Production, sedangkan VQE memiliki **13/13** dengan definisi yang cocok. Migration menggunakan `CREATE INDEX` standar dan dapat menahan penulisan; promosinya perlu rencana jendela pemeliharaan.
- Source `20270414000000_donation_guard_service_role_revoke.sql` mencabut akses langsung `service_role` ke helper Donasi; versi itu belum ada pada ledger Production. Assertion regresinya kini tercakup dalam CI yang lulus, tetapi migration belum diterapkan ke VQE atau Production.
- Ringkasan Advisor Production: keamanan — 157 tabel RLS tanpa policy (INFO), 1 fungsi dengan `search_path` tidak dikunci (WARN), 4 helper `SECURITY DEFINER` yang dapat dipanggil authenticated (WARN), dan perlindungan kata sandi bocor nonaktif (WARN). Performa — 269 FK tanpa index penutup (INFO), 2 policy RLS dengan evaluasi berulang (WARN), 89 index belum tercatat digunakan (INFO), dan 1 duplikasi index (WARN). Katalog baca-saja memastikan **162/162 tabel mengaktifkan RLS dan FORCE RLS**; tabel tanpa policy tidak memberi `SELECT` kepada `anon`/`authenticated` dan tidak memberi hak tulis kepada keduanya. Dengan demikian temuan 157 tabel tersebut tidak menunjukkan akses data klien terbuka. Temuan WARN tetap perlu ditriase terhadap grant, pola pemakaian, serta konfigurasi; jangan terapkan perubahan massal.
- Pemeriksaan ini hanya membaca ledger, katalog, dan Advisor; tidak membaca baris data aplikasi dan tidak mengubah Production.

### Status pekerjaan
- Perkiraan tetap: source/runtime **86%**; UAT, handoff, dan cutover **63%**. PR #320 masih open/draft. CI lulus tidak menutup UAT lintas role, prasyarat preview yang segar, rekonsiliasi DDL Production, atau bukti pemulihan Production.


## Perbandingan Firebase source pada main dan PR #320 — 11 Desember 2026

Pemeriksaan file GitHub read-only menemukan perbedaan berikut:

- Pada default branch `main`, `package.json` tidak mendaftarkan paket Firebase dan `src/firebase.ts` menolak inisialisasi Firebase. Daftar route `src/App.tsx` memakai halaman Supabase untuk modul operasional.
- Namun `main` masih memuat `src/firebaseUtils.ts` dengan import `firebase/firestore`, beberapa komponen/pages legacy yang mengimpor SDK tersebut, serta `firestore.rules` dan `firestore.indexes.json`. File legacy itu tidak tampak pada daftar route lazy-load `src/App.tsx`; ini belum menjadi bukti penuh untuk seluruh graph impor transitif `main`.
- Pada branch PR #320, `firestore.rules`, `firestore.indexes.json`, dan berkas konfigurasi Firebase root tidak ada; `src/firebaseUtils.ts` menjadi shim kompatibilitas tanpa import SDK. Guard CI branch memeriksa impor source/runtime dan lulus pada head terbaru.
- Kesimpulan yang aman: branch PR membersihkan residu Firebase dan telah lulus guard runtime, tetapi klaim “seluruh repository `main` bebas Firebase” belum benar. PR #320 masih open/draft; perubahan pembersihan belum masuk `main`. Sebelum menyebut cutover repository selesai, tinjau apakah legacy source dapat dihapus setelah penggabungan dan jalankan guard terhadap commit `main` hasil promosi.
