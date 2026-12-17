# Rekonsiliasi PR #1–#13 terhadap main — 11 Desember 2026

## Ringkasan

- PR #1–#11 berstatus **closed, unmerged**. PR #12 dan #13 berstatus **merged**.
- PR #1–#11 berasal dari basis `main` lama atau rangkaian branch bertumpuk. Perbandingan dengan `main` sekarang (`f07d362`) menunjukkan riwayat bercabang; branch lama bukan kandidat aman untuk digabung langsung.
- Fitur utama PR lama sudah diwakili oleh implementasi dan migration yang lebih baru pada `main`. Beberapa jalurnya sengaja berubah, misalnya provisioning akun yang semula Edge Function kini memakai API Node yang terlindungi autentikasi, tenant, dan RBAC.
- Pemetaan path di bawah membuktikan lokasi implementasi saat ini; ini bukan klaim bahwa seluruh kriteria penerimaan PR lama telah lulus UAT satu per satu. Jika audit fungsional menemukan selisih yang masih relevan, port hanya perbaikan itu ke source aktif.

## Pemetaan perubahan

| PR | Tujuan lama | Bukti padanan di `main` | Rekomendasi |
|---|---|---|---|
| #1 | Fondasi tenant dan PPDB | `supabase/migrations/20261023000000_tenant_profile_foundation.sql`; `docs/active/06_DATABASE/SUPABASE_ERD.md` | Pertahankan status closed; jangan gabungkan migration lama lagi. |
| #2 | Kesiapan komersial dan distribusi mandiri | `docs/active/00_PRODUCT/COMMERCIAL_READINESS.md`; `docs/guides/CUSTOMER_MANAGED_DEPLOYMENT.md` | Dokumen saat ini menggantikan rancangan awal yang berbasis snapshot lama. |
| #3 | Pembuatan akun tenant yang aman | `server.ts` (`/api/users` dan perubahan sandi awal); `src/server/identityStore.ts`; `src/pages/UserManagementView.tsx` | Edge Functions lama tidak ada di source aktif; pertahankan API Node yang kini dipakai. |
| #4 | Image dan Compose self-hosted | `Dockerfile`; `docker-compose.yml`; `scripts/test-customer-compose-env.mjs`; `docs/guides/CUSTOMER_MANAGED_DEPLOYMENT.md` | Jangan gabungkan ulang Compose/Dockerfile lama. |
| #5 | Pendaftaran PPDB publik melalui Supabase | `supabase/migrations/20261028000000_public_ppdb_runtime.sql`; `src/server/supabasePublicPpdb.ts` | Sudah dipindahkan ke struktur source/migration aktif yang lebih baru. |
| #6 | Roadmap Firebase ke Supabase | `docs/active/05_ARCHITECTURE/SUPABASE_RUNTIME_CUTOVER_STATUS.md`; dokumen gap Production di `docs/active/06_DATABASE/` | Gunakan status dan gap terbaru; roadmap awal sudah usang. |
| #7 | Alur administrasi kandidat PPDB | `supabase/migrations/20261029000000_ppdb_admin_workflows.sql`; `src/pages/SupabasePpdbManager.tsx`; `src/server/supabasePpdb.ts` | Jangan menghidupkan kembali UI/service yang masih memakai kontrak lama. |
| #8 | Struktur Master Data dan onboarding PPDB atomik | `supabase/migrations/20261030000000_master_data_onboarding.sql`; `src/server/supabaseOnboarding.ts`; `src/pages/MasterDataManager.tsx` | Gunakan onboarding dan relasi tenant aktif. |
| #9 | Fondasi Finance tenant-scoped | `supabase/migrations/20261117000000_finance_runtime.sql`; `src/server/supabaseFinance.ts` | Pertahankan `finance_ledger`; Finance aktif belum merupakan GL double-entry. |
| #10 | UI Finance PPDB lewat Supabase | `src/pages/SupabaseFinanceManager.tsx`; route Finance di `server.ts` | Jangan gabungkan UI lama; audit bisnis tetap mencatat batas pembayaran dan akuntansi. |
| #11 | Perluasan cutover Master Data, Asrama, Tahfidz | `supabase/migrations/20261101000000_student_room_assignment.sql`, `20261102000000_master_data_student_runtime.sql`, `20261103000000_tahfidz_tenant_runtime.sql`; `src/pages/MasterDataManager.tsx`; `src/server/supabaseTahfidz.ts` | Implementasi terkini memecah fitur menjadi migration dan layanan yang lebih kecil; jangan gabungkan branch bertumpuk. |
| #12 | Commit Supabase pertama | Tercatat merged ke `main` | Tidak ada tindakan merge tambahan. |
| #13 | Cutover runtime Supabase dan baseline self-hosted | Menjadi basis rangkaian pekerjaan berikutnya; CI, migration, dan dokumentasi terbaru berada pada source aktif | Sudah merged; tinjau status terbaru, bukan salinan checkpoint Oktober. |

## Risiko jika PR lama digabung ulang

- Branch lama mengubah file yang kini sudah berevolusi, termasuk `server.ts`, UI, konfigurasi deployment, dan migration.
- Beberapa migration lama memakai versi dan kontrak sebelum pemecahan migration aktif. Penggabungan dapat menimbulkan versi ganda, konflik, atau mengembalikan jalur runtime lama.
- PR lama menyatakan beberapa kali bahwa perubahan mereka **belum diterapkan** dan masih bergantung pada PR sebelumnya. Status closed/unmerged sendiri tidak membuktikan fitur hilang; source aktif harus menjadi acuan.

## Status repo dan validasi terbaru — 11 Desember 2026

- Pemeriksaan daftar PR terbuka menemukan PR #320 sebagai satu-satunya PR yang masih open. PR #320 tetap **open/draft** pada head `bbd3db7`; branch saat ini dapat di-merge menurut metadata GitHub, tetapi gate rilis tetap terbuka.
- CI pada head `bbd3db7` lulus **3/3 job** di run [48805612130](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/48805612130): migration/API/pgTAP, build frontend dan guard bundel Firebase, serta instalasi NPM untuk environment pelanggan. Supabase Preview dilewati karena branch belum terhubung ke Supabase Branch.
- Uji lokal pada head PR mencakup RBAC, kebijakan autentikasi route API, typecheck, pesan pengguna, dan salinan UI. Guard CI tidak menemukan Firebase pada bundel runtime aktif. Kesimpulan yang didukung adalah **runtime aktif Supabase-only**; sisa artefak legacy dalam repo tidak otomatis berarti dipakai runtime.
- UAT staging VQE menguji pembatasan `Tahfidz → Pencapaian Tahfidz` pada akun Ustadz sintetis. Setelah menyimpan penolakan, login ulang membuat tab tersembunyi (termasuk setelah menggulir tab); izin kemudian dipulihkan. Nilai sebelumnya `tahfidz.field.recorded-by=false` tetap ada. Route `/api/tahfidz/achievements` juga dicek di source agar memakai izin tab yang sama. UAT ini membuktikan satu siklus izin pada satu role, bukan UAT seluruh matriks role/modul.
- Audit PR #1–#11 telah direkonsiliasi ke path source aktif pada tabel di atas. Tidak ada branch lama yang digabung ulang. PR #320 belum dinyatakan selesai atau siap merge karena UAT lintas role masih terbatas dan gerbang Production belum tertutup.
- Audit Advisor PTSAS baca-saja pada 11 Desember 2026 dirinci pada [pembaruan progres dan Advisor Production](PROGRESS_UPDATE_2026-12-11.md). Temuan mencakup empat helper `SECURITY DEFINER` yang masih berada di `public`, satu fungsi dengan search path mutable, perlindungan kata sandi bocor Auth yang nonaktif, dua lint performa policy RLS, indeks ganda, dan indeks FK yang belum lengkap. Source memiliki migration yang menangani sebagian temuan, tetapi DDL Production belum dibandingkan dan urutan migration belum disetujui.

## Progres dan gerbang rilis

- Estimasi source/runtime: **86%**.
- Estimasi UAT, handoff, dan cutover: **63%**.
- PTSAS Production belum diubah. Rekonsiliasi DDL/dependensi, urutan migrasi, review advisor/security, dan bukti backup-restore Production belum tersedia. Karena itu perubahan source yang lulus CI tidak sama dengan kesiapan Go Live.

### Snapshot ledger baca-saja — 11 Desember 2026

- Source: 176 migration files, tertinggi `20270414000000_donation_guard_service_role_revoke`.
- VQE: 175 ledger rows; versi source `20270413000000` dan `20270414000000` belum tercatat dengan nomor yang sama. Ledger alias `20261211024459` bernama `hris_employee_account_scope`; 17 SQL statements-nya cocok SHA-256 dengan source `20270413000000`, tetapi alias belum direkonsiliasi dalam ledger. Preflight tetap memblokir penerapan sampai metadata dibenahi melalui proses yang disetujui. Tidak ada DDL atau ledger yang diubah.
- PTSAS: 100 ledger rows sampai `20270316000000`; 76 source version belum tercatat, tidak ada remote-only version, dan tiga baris tidak bernama (`20261205000000`, `20261206000000`, `20270118000000`). Metadata ini tidak membuktikan kesamaan DDL.
- Ini pemeriksaan metadata saja; bukan diff DDL, urutan promosi, atau bukti pemulihan Production.

## Gerbang yang tetap terbuka

- Audit padanan di atas belum menggantikan UAT setiap alur pada build PR #320 yang sama.
- Production PTSAS masih memerlukan rekonsiliasi DDL penuh, dependency dan urutan migration per objek, peninjauan temuan Advisor, serta bukti backup yang berhasil dipulihkan. Jangan menjalankan ulang PR lama atau `db push` massal ke Production.
- Status cutover Production, batas Finance/akuntansi, dan feature yang memang belum tersedia dicatat dalam dokumen kesiapan aktif; audit ini tidak mengubah database, flag, akun, atau deployment.
