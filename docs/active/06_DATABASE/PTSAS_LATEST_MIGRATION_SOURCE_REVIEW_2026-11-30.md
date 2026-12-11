# Tinjauan source migrasi terbaru untuk PTSAS Production — 30 November 2026

## Kesimpulan

Tinjauan ini membaca sembilan file migrasi terbaru pada worktree lokal dan mencocokkannya dengan inventaris katalog Production/VQE bertanggal 30 November 2026. Tinjauan **tidak** membuktikan seluruh 171 migrasi, DDL aktual lengkap, atau keamanan seluruh API. Tinjauan ini juga **bukan** urutan rilis yang disetujui.

Production mencatat 100 dari 171 versi source sampai `20270316000000`; 71 versi source setelahnya belum tercatat pada ledger Production. Katalog menunjukkan beberapa objek yang dibutuhkan migrasi terbaru hanya ada di VQE, antara lain katalog Al-Qur'an, proyeksi ayat Tahfidz, tabel idempotensi CRM, acara dan tracer Alumni, serta jadwal shift HRIS. Ledger yang berbeda tidak membuktikan objek DDL belum pernah dibuat manual, sehingga tiap versi tetap perlu dicocokkan dengan DDL aktual sebelum rencana penerapan.

**Jangan menjalankan sembilan migrasi ini langsung di Production atau menjalankan seluruh 71 versi yang belum tercatat sebagai satu batch.** Dua migrasi Tahfidz berisi dependency/backfill dan satu lock tulis; migrasi RBAC mengubah helper yang dipakai kontrol akses; migrasi lain menambahkan tabel dan prosedur baru. Belum ada uji clone Production atau bukti restore pada tinjauan ini.

## Cakupan dan bukti

- Worktree: branch `codex/rbac-user-feature-hierarchy-20261129`, HEAD `fd949888cbb98f93c6faea1cb01f875bc9f172b0`.
- Lingkungan yang dibandingkan dalam inventaris sebelumnya: Production PTSAS `ptsasgdvgrbdtgyqieie`, staging VQE `vqemuyzveuirlkvdggjd`.
- Baseline metadata: [rekonsiliasi katalog Production dan VQE](PTSAS_PRODUCTION_SCHEMA_CATALOG_RECONCILIATION_2026-11-30.md).
- File yang ditinjau: versi `20270402000000` sampai `20270409000000` (sembilan file, termasuk `20270404010000`).
- Pemeriksaan katalog Production baca-saja pada 30 November mengonfirmasi ledger 100 entri sampai `20270316000000`; 11 nama tabel target yang diperiksa tidak ada di `public`; kolom `tahfidz_records.surah_number` tidak ditemukan; fungsi `record_tahfidz_daily_targets_bulk`, `list_tahfidz_leaderboard`, empat RPC shift, dua RPC event Alumni, RPC tracer, dan helper `private.has_module_access` tidak ditemukan dengan nama/signature pada source; `pgcrypto` sudah terpasang di schema `extensions`.
- Pemeriksaan source: definisi fungsi/tabel/indeks, RLS dan grant, lock/backfill, rute server, serta bukti uji statis role-ceiling yang ada di source.
- Tidak membaca baris data aplikasi atau secret. Query hanya menyentuh ledger migrasi dan katalog PostgreSQL. Tidak menjalankan SQL tulis, CLI migrasi, tes database, perubahan flag, commit, push, atau deployment.

### Validasi lokal yang berjalan pada 30 November 2026

| Pemeriksaan | Hasil |
| --- | --- |
| `npm run lint` | Lulus |
| `npm run build` | Lulus; Vite memberi peringatan chunk besar (termasuk `react-pdf.browser`) dan komentar anotasi dependency `zod` yang dihapus saat bundling |
| `test:rbac-permissions`, `test:supabase-runtime-no-firebase`, `test:document-list-filters`, `test:customer-deployment-flags` | Lulus |
| `test:migration-preflight`, `test:private-api-schema`, `test:api-route-auth-policy` | Lulus; static/API-source checks, bukan eksekusi PostgreSQL live |
| `test:tahfidz-leaderboard`, `test:tahfidz-bulk-targets`, `test:hris-shift-scheduling`, `test:alumni-workflow` | Lulus; adapter/source checks dan deklarasi pgTAP, bukan eksekusi seluruh assertion di database |
| `test:ci-coverage`, `test:user-messages:security`, `test:ui-copy`, `test:runtime-diagnostics`, `test:auth-recovery-redirect` | Lulus; 83 skrip package tercakup dalam workflow CI dan pemeriksaan pesan/redirect/dampak runtime lolos |
| `test:hris-legacy-import`, `test:master-data-transfer-csv`, `test:master-data-no-browser-drafts`, `test:supabase-quran-catalog`, `test:public-ppdb-validation` | Lulus sebagai tes source/adapter; tes katalog Al-Qur'an juga memverifikasi aplikasi gagal-tertutup saat API mengembalikan 503, bukan koneksi live |
| `test:api:auth-tenant` | Terhenti sebelum assertion: `spawnSync supabase ENOENT`; Supabase CLI tidak tersedia. Docker dan `psql` juga tidak tersedia pada workspace |

Build ini dibangun dari worktree lokal; bukan bukti artefak yang sedang digunakan hosting atau Production. Tes lokal di atas tidak menggantikan pgTAP/emulator, UAT dengan Auth, concurrency test terhadap database, atau rehearsal migration pada clone Production.

### Spot check objek pada Production

Query katalog baca-saja memakai `pg_class`/`pg_namespace`, `information_schema.columns`, `pg_proc`/`pg_namespace`, `pg_extension`, dan agregat ledger migrasi. Hasil untuk target migrasi terbaru:

| Pemeriksaan katalog | Hasil Production |
| --- | --- |
| Ledger | 100 entri; maksimum `20270316000000` |
| Tabel `quran_surahs`, `tahfidz_student_ayah_progress`, `tahfidz_target_bulk_write_requests` | Tidak ada pada `public` |
| Tabel CRM broadcast request/penerima | Keduanya tidak ada pada `public` |
| Tabel event Alumni dan dua tabel tracer | Tidak ada pada `public` |
| Tiga tabel jadwal shift HRIS | Tidak ada pada `public` |
| Kolom `tahfidz_records.surah_number` | Tidak ditemukan |
| Fungsi/RPC target migrasi `20270402`–`20270409` yang diperiksa, termasuk helper `private.has_module_access` | Tidak ditemukan dengan nama/schema target pada source |
| Extension `pgcrypto` | Sudah ada pada schema `extensions` |

Spot check ini mengonfirmasi bahwa target set objek migrasi paling baru belum hadir melalui nama/schema/signature yang diperiksa. Ia **tidak** memetakan seluruh 71 versi tertinggal, membuktikan semua objek lintas schema, atau menyingkirkan implementasi manual dengan nama berbeda.

## Matriks risiko source

| Versi | Perubahan source yang terkonfirmasi | Dependency / gap yang terlihat | Risiko dan pemeriksaan sebelum promosi |
| --- | --- | --- | --- |
| `20270402000000` — `tahfidz_bulk_target_precision_guard` | Mengganti RPC massal dengan batas 250 santri, penolakan nilai presisi lebih dari dua desimal, duplikasi ID, dan kunci idempotensi; meneruskan tiap santri melalui RPC target kanonis. | Memerlukan tabel request massal dan RPC target yang berasal dari migrasi lebih awal. Ledger Production tertinggal 71 versi, sehingga keberadaan dan definisi tepat dependency belum cukup dibuktikan oleh ledger. | Uji pembulatan/presisi, retry dengan payload sama/berbeda, transaksi rollback jika satu santri gagal, batas 250, role dan isolasi tenant. Pastikan seluruh prasyarat DDL cocok sebelum fungsi diganti. Bukti source: [`20270402000000_tahfidz_bulk_target_precision_guard.sql`](../../../supabase/migrations/20270402000000_tahfidz_bulk_target_precision_guard.sql:4). |
| `20270403000000` — `tahfidz_unique_memorization_leaderboard` | Membuat proyeksi unik ayat per tenant/santri/halaqah, trigger pada setoran baru, backfill dari riwayat, dan RPC leaderboard berdasarkan jumlah ayat unik. | Source mengandalkan `quran_surahs` serta `tahfidz_records.surah_number` dari migrasi katalog Al-Qur'an yang belum ada di ledger Production; rekonsiliasi katalog menandai keduanya sebagai objek VQE-only. | `LOCK TABLE public.tahfidz_records IN SHARE ROW EXCLUSIVE MODE` menahan operasi tulis selama migrasi. Backfill menggagalkan seluruh transaksi bila ada setoran Ziyadah dengan surah/rentang ayat tidak valid. Ukur durasi/lock dan temukan seluruh data tak valid pada clone representatif; bandingkan hasil leaderboard dengan perhitungan independen. Bukti source: [`20270403000000_tahfidz_unique_memorization_leaderboard.sql`](../../../supabase/migrations/20270403000000_tahfidz_unique_memorization_leaderboard.sql:4). |
| `20270404000000` — `tahfidz_unique_ayah_projection_indexes` | Menambah dua indeks dan mengganti policy tenant untuk tabel proyeksi. | Tabel proyeksi baru dibuat pada `20270403000000`; tidak dapat diperlakukan sebagai migration mandiri. | Indeks dibuat tanpa `CONCURRENTLY`; evaluasi lock dan waktu pembuatan. `IF NOT EXISTS` tidak membuktikan indeks yang sudah ada memiliki definisi sama. Tinjau ulang efek drop/recreate policy dan role pemilik pada clone. Bukti source: [`20270404000000_tahfidz_unique_ayah_projection_indexes.sql`](../../../supabase/migrations/20270404000000_tahfidz_unique_ayah_projection_indexes.sql:4). |
| `20270404010000` — `crm_broadcast_idempotency` | Menambah ledger permintaan/penerima siaran CRM, transisi status tetap, validasi persetujuan pemasaran, prosedur reservasi/pengiriman, dan perlakuan hasil tidak pasti agar tidak dikirim ulang otomatis. | Kedua tabel termasuk objek VQE-only; bergantung pada CRM contacts dan fungsi actor guard yang sudah ada. | Seluruh tabel/RPC dikunci untuk `service_role`; tinjau bahwa rute hanya dapat dipanggil setelah autentikasi, hak aksi, validasi consent, dan pengecekan tenant. Uji retry serentak, pencabutan consent tepat sebelum klaim, provider timeout ambigu, serta status `unknown` tanpa resend. Source menyatakan isi pesan tidak disimpan. Bukti: [`20270404010000_crm_broadcast_idempotency.sql`](../../../supabase/migrations/20270404010000_crm_broadcast_idempotency.sql:6). |
| `20270405000000` — `role_permission_fallback` | Mengganti assignment unit lokasi Asrama dan mengubah pemetaan akun Wali yang telah ada; fungsi pemetaan mensyaratkan profil Wali aktif dengan email terkonfirmasi, data anak aktif, dan actor Admin tenant berizin. | Fungsi mengganti implementasi yang lebih lama; objek terkait harus dicocokkan dan kompatibilitas pemanggil lama diperiksa. | Uji actor beda tenant, role non-Admin, izin `users` ditolak/malformed, akun email belum terkonfirmasi, Wali tanpa santri aktif, konflik akun, retry. Fungsi memakai `SECURITY DEFINER` tetapi execute dicabut dari role klien dan diberikan hanya ke `service_role`; review tetap perlu memastikan rute server menyuplai actor terverifikasi. Bukti: [`20270405000000_role_permission_fallback.sql`](../../../supabase/migrations/20270405000000_role_permission_fallback.sql:140), pemanggil [`identityStore.ts`](../../../src/server/identityStore.ts:724). |
| `20270406000000` — `alumni_community_events` | Menambah tabel event Alumni dan fungsi buat/perubahan status dengan validasi tenant, role Admin, serta idempotensi pada pembuatan. | `alumni_community_events` adalah tabel VQE-only. Akses database langsung ditutup; fungsi memberi execute hanya kepada `service_role`. | Uji request ganda, perubahan status terminal, event mendatang tidak dapat ditandai selesai, tenant silang, serta pembatasan izin aksi pada API. Deskripsi adalah teks bebas sampai 2.000 karakter; panduan pengguna perlu mencegah penyimpanan data identitas/sensitif yang tidak diperlukan. Bukti: [`20270406000000_alumni_community_events.sql`](../../../supabase/migrations/20270406000000_alumni_community_events.sql:5); route baca memeriksa izin komunitas dan route tulis memeriksa aksi buat/perubahan status pada [`server.ts`](../../../server.ts:1325). |
| `20270407000000` — `hris_shift_scheduling` | Menambah template shift, penugasan rentang tanggal, dan event idempotensi; RPC memakai advisory lock per tenant/pegawai dan mengecek benturan shift termasuk lintas tengah malam. | Tiga tabel HRIS shift adalah VQE-only. RPC `SECURITY DEFINER` hanya dapat dieksekusi `service_role`; `hris_assert_admin` memeriksa role, tenant, dan akses dasar HRIS. | Uji penugasan bersamaan bagi pegawai yang sama, benturan lintas tengah malam, template nonaktif, retry, pembatalan, dan zona waktu kerja. Benturan serialisasi mengandalkan advisory lock dan query; tidak ada exclusion constraint yang menggantikan uji concurrency. API server juga memeriksa izin tab, jadwal, dan direktori pegawai. Bukti: [`20270407000000_hris_shift_scheduling.sql`](../../../supabase/migrations/20270407000000_hris_shift_scheduling.sql:5), [`server.ts`](../../../server.ts:4871). |
| `20270408000000` — `alumni_tracer_study` | Mengaktifkan `pgcrypto` pada schema `extensions`, menambah jawaban tracer kategorikal per alumni/tahun dengan waktu persetujuan dan receipt idempotensi. Tidak ada field teks bebas pada tabel jawaban. | Dua tabel jawaban/receipt belum ditemukan pada Production. Extension `pgcrypto` sudah terpasang pada `extensions`, jadi perintah `CREATE EXTENSION IF NOT EXISTS` tampak idempoten untuk objek tersebut. | Data respons terhubung ke identitas Alumni, sehingga tetap data pribadi meski pilihannya kategorikal. Pastikan consent disimpan sebelum pencatatan, actor Admin dan izin tab diuji, pengambilan respons mengikuti hak data identitas, serta kebijakan retensi/koreksi disepakati. RPC execute hanya bagi `service_role`. Bukti: [`20270408000000_alumni_tracer_study.sql`](../../../supabase/migrations/20270408000000_alumni_tracer_study.sql:6), route `server.ts` memeriksa tab Tracer di [`server.ts`](../../../server.ts:1286). |
| `20270409000000` — `rbac_role_module_ceiling` | Mengganti helper `private.has_module_access`: role baseline menjadi batas keras; override modul per pengguna hanya dapat menolak akses dalam baseline. | Helper digunakan pada kontrol database/RLS; efek menjalar ke banyak modul. | Perlu matriks positif/negatif untuk semua role, tenant aktif/nonaktif, izin null/false/malformed, dan override `true` di luar baseline. Tes source yang ada membandingkan daftar modul SQL dengan `ROLE_MODULES` TypeScript, tetapi bukan pengujian live policy/RLS. Bukti: [`20270409000000_rbac_role_module_ceiling.sql`](../../../supabase/migrations/20270409000000_rbac_role_module_ceiling.sql:5), [`test-rbac-permissions.ts`](../../../scripts/test-rbac-permissions.ts:1050). |

## Kontrol server dan batas bukti

Beberapa RPC sensitif memang ditutup untuk `PUBLIC`, `anon`, dan `authenticated`, lalu hanya diberikan kepada `service_role`. Ini mengurangi akses langsung melalui Data API, tetapi membuat rute server menjadi batas otorisasi kritis karena `service_role` dapat melewati RLS. Dalam source yang dibaca:

- Route leaderboard Tahfidz mewajibkan Auth dan memanggil helper yang memverifikasi profil, tenant, role, serta izin Tahfidz: [`server.ts`](../../../server.ts:4198), [`supabaseTahfidz.ts`](../../../src/server/supabaseTahfidz.ts:438), dan roster guard [`20270108000000_tahfidz_dashboard_follow_up_summary.sql`](../../../supabase/migrations/20270108000000_tahfidz_dashboard_follow_up_summary.sql:26).
- Route shift HRIS memuat actor dari sesi terautentikasi lalu memeriksa tab dan field yang dibutuhkan sebelum RPC: [`server.ts`](../../../server.ts:4871) dan [`server.ts`](../../../server.ts:4887).
- Route Alumni tracer mewajibkan Auth dan izin tab tracer: [`server.ts`](../../../server.ts:1286).

Ini adalah pembacaan source, bukan bukti runtime. Belum diverifikasi bahwa artefak source yang sama sedang berjalan di VQE/Production, bahwa konfigurasi secret/flag sesuai, atau bahwa seluruh jalur RPC/policy aman pada database live. Isi ekspresi RLS, grant fungsi aktual Production, data dan ukuran tabel, log, serta backup/restore tidak termasuk pemeriksaan ini.

## Rencana validasi sebelum menyusun batch rilis

1. Cocokkan setiap objek untuk **semua 71 versi yang belum tercatat** dengan katalog DDL aktual: fungsi dan signature, constraint, trigger, indeks, policy `USING`/`WITH CHECK`, grant, extension, sequence, serta view. Tandai objek yang sudah diterapkan manual; jangan mengubah ledger sebagai pengganti rekonsiliasi DDL.
2. Pulihkan backup Production ke clone terisolasi dan buktikan aplikasi, data, constraints, dan tenant boundaries setelah restore. Ukur jumlah baris/tabel yang diperlukan tanpa menyalin hasil sensitif ke laporan.
3. Rehearsal migration satu per satu di clone; catat dependency, durasi, lock, pemeriksaan preflight/postflight, dan hasil integritas. Prioritaskan migrasi seed/backfill, `ALTER`, index, serta fungsi RLS.
4. Jalankan uji server terhadap Auth/role/tenant, request paralel, retry idempotensi, input malformed, fitur flag mati/aktif di staging, dan alur UI konsumen. Pastikan flag tetap mati sampai database dan build yang kompatibel tervalidasi.
5. Baru setelah pemetaan lineage, rehearsal, backup/restore, dan UAT disetujui, susun batch promosi kecil yang menyatukan versi source, schema, build aplikasi, dan flag. Tetapkan stop/backout criteria untuk tiap batch.

## Keputusan

- Tidak ada migrasi Production yang disarankan untuk dijalankan langsung berdasarkan tinjauan ini.
- Migration `20270403` dan `20270409` memerlukan perhatian khusus: yang pertama berpotensi mengunci tabel dan melakukan backfill yang dapat gagal; yang kedua mengubah helper otorisasi lintas modul.
- Source di worktree menunjukkan beberapa kontrol berlapis, tetapi pengujian DB/runtime belum cukup untuk menyatakan migration aman atau sistem siap Go Live.
- Tidak ada tindakan manual yang diminta selama pemilik sedang beristirahat. Tidak ada perubahan database, flag, commit, push, atau deployment yang dilakukan.
