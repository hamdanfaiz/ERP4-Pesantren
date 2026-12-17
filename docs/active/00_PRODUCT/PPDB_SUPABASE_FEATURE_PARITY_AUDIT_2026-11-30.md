# Audit Paritas Fitur PPDB Supabase

**Status:** audit source baca-saja; rekomendasi belum diterapkan
**Tanggal:** 30 November 2026
**Baseline:** branch `codex/rbac-user-feature-hierarchy-20261129`, HEAD `fd949888cbb98f93c6faea1cb01f875bc9f172b0`, dengan perubahan lokal yang belum di-commit.
**Batas audit:** source, migration, dan tes lokal. Tidak ada baris Production/VQE, feature flag, Auth, Storage, hosting, PR, atau deployment yang diubah.

## Ringkasan

Runtime PPDB aktif pada source memakai Supabase dan memiliki alur utama: pendaftaran dan impor, daftar tenant, penilaian, dokumen privat, tagihan yang terhubung ke Finance, serta onboarding santri. Namun, layar PPDB Supabase belum memuat beberapa bagian dari layar lama: papan jadwal wawancara, penugasan pewawancara, dan pengelolaan undangan WhatsApp. Ini bukan sekadar masalah tampilan: model lama menyimpan slot dan pewawancara sebagai teks, sementara tombol WhatsApp lama menandai undangan terkirim saat tautan `wa.me` dibuka. Perilaku itu tidak boleh dipindahkan apa adanya.

Penilaian ini berlaku untuk source lokal. Kesetaraan build yang berjalan di VQE/PTSAS dan UAT baca-simpan-baca belum dibuktikan dalam sesi ini. Tidak ada perubahan implementasi PPDB yang dibuat.

## Capability mapping

| Kapabilitas | Klasifikasi | Bukti dan catatan |
|---|---|---|
| Daftar pendaftar per tenant, pencarian, filter tahap, paginasi | **Already Implemented** | `src/pages/SupabasePpdbManager.tsx`; `listSupabasePpdbCandidates` di `src/server/supabasePpdb.ts`; RPC `list_admin_ppdb_candidates_page` pada `supabase/migrations/20270115000000_ppdb_admin_search_keyset.sql`. Halaman memakai kursor stabil dan pencarian dengan batas panjang/minimum. |
| Pendaftaran Admin dan impor CSV | **Already Implemented** | Form dan pratinjau di `SupabasePpdbManager.tsx`; `createSupabasePpdbCandidates` dan `previewSupabasePpdbCandidates` di `supabasePpdb.ts`; validasi aplikasi pada `scripts/test-ppdb-csv-import.ts`. Nomor registrasi dibuat di backend; NIK/NISN ditangani melalui jalur terenkripsi/fingerprint. |
| Tahap seleksi dan prasyarat nilai/dokumen | **Already Implemented** | Endpoint `PATCH /api/ppdb/candidates/:candidateId` di `server.ts`; RPC `update_ppdb_candidate_guarded` pada `20261119000000_ppdb_guarded_admin_workflows.sql` menegakkan urutan seleksi dan mencatat metadata perubahan tanpa PII/nilai. |
| Nilai ujian, wawancara, dan asesmen Al-Qur’an/Tahfidz | **Already Implemented** | UI detail di `SupabasePpdbManager.tsx`; validasi workflow di `supabasePpdb.ts`; asesmen religi ditambahkan melalui `20261130000000_ppdb_religious_assessment.sql`. |
| Dokumen kandidat privat | **Already Implemented** | `CandidateDocumentManager` di `SupabasePpdbManager.tsx`; upload/download backend di `supabasePpdb.ts` dan route `server.ts`; storage privat dan kontrol per tenant. Flag dokumen tetap menentukan ketersediaan runtime. |
| Tagihan kandidat dan status | **Already Implemented / Needs Integration** | `CandidateBilling` hanya menerbitkan tagihan dan menampilkan jumlah/status; `create_tenant_ppdb_candidate_bill` di `20270110000000_ppdb_candidate_finance_bills.sql` menautkan kandidat ke `finance_bills`. Pembayaran, bukti, dan verifikasi harus tetap dilakukan melalui Finance (`SupabaseFinanceManager.tsx`, `supabaseFinance.ts`), bukan transaksi duplikat di PPDB. |
| Cetak kuitansi kandidat | **Unknown / Requires Verification** | Nomor kuitansi ada pada alur Finance dan ditampilkan di buku transaksi (`src/pages/SupabaseFinanceManager.tsx`), tetapi UI aktif PPDB tidak memiliki pratinjau/cetak kuitansi seperti komponen lama `src/components/PPDBReceiptModal.tsx`. Perlu diputuskan apakah kuitansi dicetak dari Finance saja atau tersedia sebagai tampilan baca-saja pada PPDB. Jangan membuat transaksi atau nomor kuitansi kedua. |
| Onboarding kandidat diterima menjadi santri, kelas/kamar, wali | **Already Implemented** | Dialog onboarding di `SupabasePpdbManager.tsx`; route onboarding PPDB pada `server.ts`; validasi pilihan kamar pada `src/utils/ppdbOnboardingRooms.ts`; tes `scripts/test-ppdb-onboarding-rooms.ts`. Proses bergantung pada Master Data dan Asrama aktif serta relasi tenant yang benar. |
| Papan jadwal wawancara dan penugasan pewawancara | **Needs Integration / Needs Extension** | Source DB memiliki kolom `interviewer`, `interview_slot`, `interview_notified` (`20260603000000_initial_schema.sql`). RPC lama `update_ppdb_candidate` masih menerima `interviewer`, `interviewSlot`, dan `interviewNotified` (`20261029000000_ppdb_admin_workflows.sql`), tetapi adapter aktif membatasi `CORE_FIELDS` ke `stage` dan `notes` (`src/server/supabasePpdb.ts`), tipe kandidat layar aktif tidak memuat jadwal, dan layar `SupabasePpdbManager.tsx` tidak menyediakan papan jadwal. Saat ini belum ada relasi ke akun/staf atau katalog slot terstruktur yang terbukti. |
| Undangan wawancara WhatsApp dan status terkirim | **Needs Integration / Not Applicable as currently implemented** | Legacy `PPDBManagerLegacy.tsx` membuat link `wa.me` memakai nama pewawancara/slot hard-coded dan mengubah `interviewNotified=true` ketika tautan dibuka, bukan ketika pesan terkirim. Active candidate mapping juga tidak membawa nomor WhatsApp ke UI admin. Jangan port status terkirim palsu; gateway/email/outbox dan bukti delivery perlu ditetapkan dahulu. |
| Sinkronisasi skor CBT otomatis ke PPDB | **Not Applicable as active capability** | `src/services/ppdbIntegrationService.ts` secara eksplisit menonaktifkan sinkronisasi dan simulasi CBT karena belum ada hasil resmi tersimpan yang dapat dipetakan. Jangan membawa simulasi skor lama ke runtime Supabase. Integrasi dapat dipertimbangkan lagi setelah kontrak hasil CBT resmi stabil. |
| Pendaftaran publik dan unggah lampiran | **Already Implemented in source / Unknown at runtime** | Route publik PPDB dan konfigurasi tenant berada di `server.ts`; `src/server/supabasePublicPpdb.ts` memvalidasi pendaftaran serta berkas; migrasi `20261028000000_public_ppdb_runtime.sql` dan `20270123000000_public_ppdb_idempotency.sql`. Runtime memerlukan flag server dan tenant publik yang benar; belum diverifikasi di environment aktif pada audit ini. |

## Izin rinci dan batas tenant

- `loadPpdbActor` pada `server.ts` memerlukan profil aktif dengan tenant valid, akses modul PPDB, serta role Admin/SuperAdmin. Route lalu memeriksa izin tindakan/bidang melalui `requirePpdbPermission`.
- `src/rbac.ts` mendefinisikan izin tab, tindakan, dan kelompok data PPDB (`ppdb.tab.candidates`, tindakan buat/impor/perubahan tahap/penilaian/dokumen/tagihan/onboarding, serta bidang kontak, status, nilai, berkas, tagihan, dan onboarding).
- `src/server/ppdbPermissions.ts` memproyeksikan keluar bidang yang tidak boleh dibaca sebelum respons dikirim ke browser. Izin `selection-status` juga mengendalikan tahap dan metadata wawancara yang diproyeksikan.
- Fungsi database guarded hanya dapat dipanggil oleh `service_role` dan tetap memvalidasi tenant, profil Admin aktif, serta izin modul PPDB. Karena database belum mengimplementasikan izin layar/bidang per akun, route server harus tetap menjadi batas tepercaya bagi izin rinci; jangan memberi grant RPC langsung ke browser.
- Tes lokal `scripts/test-api-auth-tenant.mjs` sudah memiliki cakupan penolakan akses role/modul, pembuatan, impor, tahap, tagihan, dan dokumen. Hasil tersebut bukan pengganti UAT simpan-baca-baca per permission pada build staging yang sama.

## Risiko dan rekomendasi minimal

1. **Jangan mengaktifkan layar lama atau menyalin write Firestore.** Gunakan API Supabase tenant yang sudah ada.
2. **Jadwal wawancara perlu kontrak data yang nyata.** Pilihan aman adalah memakai referensi jadwal dan pewawancara yang terikat tenant/staf, memvalidasi benturan/ketersediaan, serta mempertahankan perubahan melalui endpoint server. Kolom teks lama belum cukup untuk membuktikan relasi atau kapasitas jadwal.
3. **Tambah izin tindakan khusus sebelum membuka penjadwalan.** Gunakan action RBAC terpisah untuk mengatur jadwal dan izin field untuk membaca jadwal; API harus menolak patch yang tidak diizinkan. SQL tetap dibatasi service role.
4. **Gunakan status notifikasi yang jujur.** Bedakan draf/link dibuka, permintaan dikirim, diterima gateway, dan gagal. Status “terkirim” tidak boleh disimpan hanya karena browser membuka `wa.me`.
5. **Pertahankan Finance sebagai sumber pembayaran.** Jika perlu kuitansi dari PPDB, tautkan/baca record Finance yang sama dan gunakan nomor kuitansi yang sama.
6. **UAT staging setelah pemilik kembali aktif:** uji Admin/role khusus, tenant lain, daftar dan pencarian, CSV, asesmen, dokumen privat, tagihan lalu verifikasi Finance, onboarding santri, serta penolakan izin setelah dicabut. Tidak ada fixture yang dibuat dalam audit ini.

## Bukti lokal

Tes berikut berjalan lokal dan lulus pada worktree ini:

- `npm run test:ppdb-csv-import`
- `npm run test:ppdb-onboarding-rooms`
- `npm run test:rbac-permissions`

Build/CI atau UAT pada hash yang sama di staging belum dibuktikan. Tidak ada perubahan database, flag, hosting, Production, commit, push, merge, atau deployment dalam audit ini.

## Langkah berikut

- Catat keputusan produk untuk jadwal wawancara dan kuitansi pada PPDB.
- Setelah kontrak jadwal disepakati, buat perubahan paling kecil yang memakai sumber identitas staf/jadwal kanonis dan RBAC per tindakan.
- Uji lokal, CI pada source yang sama, lalu VQE staging dengan fixture sintetis; jangan promosikan migrasi ke PTSAS hanya berdasarkan tes lokal.
- Pertahankan audit akuntansi terpisah sebagai bahan tinjauan pengguna; dokumen ini tidak mengimplementasikan atau mengubah desain Finance & Accounting.


## Revalidasi source PR #320 — 13 Desember 2026

Pemeriksaan ulang dilakukan pada head PR #320 `c3fa8367e7058dbdc81cbb7c4199d662d4979799`; tidak mengubah kode atau database.

- `src/server/supabasePpdb.ts` masih memetakan `interviewer`, `interviewSlot`, dan `interviewNotified` dari hasil baca, tetapi `CORE_FIELDS` hanya mengizinkan `stage` dan `notes`. `src/pages/SupabasePpdbManager.tsx` tidak membawa properti jadwal dalam tipe kandidat atau menyediakan kontrol penjadwalan.
- Fungsi database `update_ppdb_candidate` masih menerima kolom teks `interviewer` dan `interviewSlot`, tetapi tidak ada relasi `candidates.interviewer` ke `hris_employees`. Karena itu, kolom yang ada tidak cukup untuk menjamin pewawancara valid, berasal dari tenant yang sama, masih aktif, atau bentrok jadwal dicegah secara transaksi.
- `src/pages/PPDBManagerLegacy.tsx` membentuk tiga sesi contoh dan nama pewawancara tetap. `src/services/ppdbIntegrationService.ts` mengandung operasi Firestore yang memakai adapter yang kini gagal-tertutup. Pembuat tautan WhatsApp juga memakai nomor cadangan sintetis, nama pesantren bawaan, dan layar lama menandai notifikasi saat tautan dibuka. Bagian tersebut tidak aman untuk dipakai sebagai runtime atau bukti pesan terkirim.
- PPDB aktif tetap memiliki penilaian wawancara; temuan ini khusus pada papan jadwal, relasi penugasan pewawancara, dan notifikasi wawancara.

Perubahan minimal yang disarankan sebelum menghapus jalur lama:
1. Tambahkan relasi tenant-scoped kandidat–pegawai yang mengacu pada `hris_employees(tenant_id,id)`, tanpa menghapus kolom lama selama kompatibilitas diperlukan.
2. Gunakan pilihan pegawai aktif dari direktori SDM, validasi slot terstruktur dan konflik secara transaksional di backend, serta mencatat perubahan melalui jalur audit tenant yang sudah ada.
3. Tambahkan izin RBAC terpisah untuk membaca dan mengatur jadwal. Jangan memberi akses RPC langsung kepada browser.
4. Buat pesan dari kontak kandidat dan konfigurasi tenant yang tersimpan. Jangan memakai nomor cadangan; jangan menyimpan status “terkirim” sebelum ada bukti dari kanal pengiriman.
5. Tambahkan pgTAP, API simpan-baca, isolasi tenant, konflik bersamaan, pembatasan izin, dan UAT VQE sebelum fitur diaktifkan.

Perubahan skema/UI tersebut **belum diterapkan**; tidak ada migrasi, flag, atau data yang diubah. CI pada head PR #320 lulus 3/3 job, tetapi belum menguji kemampuan jadwal yang memang belum tersedia, dan preview Hostinger masih menyajikan commit lama.
## Konfirmasi metadata staging VQE — 13 Desember 2026

Pemeriksaan hanya-baca terhadap katalog PostgreSQL dan ledger VQE mengonfirmasi bahwa `candidates` memiliki kolom jadwal warisan `interviewer` dan `interview_slot` sebagai teks serta `interview_notified` sebagai boolean. Belum ada kolom waktu terstruktur atau foreign key dari kandidat ke `hris_employees`. RLS dan FORCE RLS pada tabel `candidates` aktif. Ledger staging memuat 176 migration, versi maksimum `20270414000000`, tanpa nama kosong. Tidak ada baris kandidat yang dibaca dan tidak ada perubahan database.

Temuan ini mempertahankan klasifikasi **Needs Extension** untuk jadwal wawancara. Revisi yang aman tetap memerlukan skema relasional, pilihan pegawai aktif satu tenant, pencegahan konflik transaksi, izin RBAC terpisah, dan bukti simpan-baca/penolakan lintas tenant. Jangan menandai jadwal atau notifikasi sebagai tersedia hanya dari kolom lama. Build PR dan suite CI yang lulus tidak menggantikan UAT browser pada build terkini; preview Hostinger belum dapat dijangkau pada pemeriksaan ini.

## Implementasi jadwal wawancara dalam source — 13 Desember 2026

Perubahan source kini disiapkan pada PR #320. Migrasi `20270415000000_ppdb_interview_schedule.sql` menambah jadwal tenant-scoped dengan foreign key ke kandidat dan pegawai SDM, pencegahan benturan pewawancara secara transaksional, pembatasan RLS/grant untuk server, serta event audit append-only. UI detail kandidat menyediakan jadwal, penjadwalan ulang, pembatalan, dan penyelesaian. Catatan jadwal punya izin field tersendiri; bila pengguna tidak berhak membaca catatan, perubahan jadwal mempertahankan catatan yang sudah tersimpan.

Flag `SUPABASE_PPDB_INTERVIEW_SCHEDULE_ENABLED` dan variabel UI terkait tetap `false` secara bawaan. Lint, build, tes RBAC, API, validasi PPDB, salinan UI, preflight migrasi, dan pemeriksaan runtime Supabase-only lulus lokal. CI run `49115832780` pada head `741570c` lulus build/Firebase guard dan instalasi NPM, tetapi pgTAP menemukan fixture jenjang kandidat yang belum disiapkan. Setelah fixture jenjang dan jabatan HRIS diperbaiki, CI run `49117377819` pada head `d889ba8` menemukan bahwa fixture pegawai belum memiliki unit organisasi tenant yang aktif; fixture kini menyiapkan unit `PPDB` sintetis untuk kedua tenant. CI run `49119402078` pada head `0b7398b` berhasil melewati migrasi dan replay, tetapi satu assertion PgTAP untuk benturan jadwal memakai rentang waktu yang ternyata tidak bertumpang tindih dengan jadwal aktif. Rentang uji kini diselaraskan agar benar-benar bertumpang tindih. Pemeriksaan source juga menemukan bahwa API baca selalu melaporkan status `scheduled`; perbaikannya mempertahankan status tersimpan yang valid dan menolak status tak dikenal, dengan regresi untuk status selesai/dibatalkan. CI run `49120365618` pada head `568b4cc` lulus **3/3 job**: replay migrasi dan seluruh rangkaian tes database/pgTAP, API autentikasi/tenant, tes Storage, instalasi NPM, serta build dan guard Firebase. Feature flag jadwal tetap mati; migrasi belum diterapkan ke VQE atau PTSAS, dan UAT pada build terbaru belum dilakukan. Karena itu kemampuan jadwal belum boleh dianggap tersedia bagi pengguna.

Notifikasi WhatsApp dan bukti pengiriman **tetap belum diimplementasikan**. Perubahan ini tidak menyalin status palsu dari layar lama dan tidak mengubah Finance, data kandidat, Auth, Storage, feature flag live, atau Production.

## Rehearsal skema PPDB di staging VQE — 13 Desember 2026

Migration `20270415000000_ppdb_interview_schedule` diterapkan pada Supabase VQE saja setelah CI head kode lulus. Konektor Supabase memberi versi berdasarkan waktu saat apply, sehingga satu baris metadata ledger staging direkonsiliasi ke versi source yang benar; SQL migration tidak dijalankan ulang. Verifikasi setelah perubahan menunjukkan 177 migration, tabel jadwal dan event ada dengan RLS serta FORCE RLS, tanpa policy/grant untuk `anon` atau `authenticated`; role `service_role` hanya mendapat operasi yang dibutuhkan dan tidak dapat menghapus jadwal/event. RPC jadwal tidak dapat dieksekusi `anon`/browser dan hanya tersedia untuk `service_role`. Migration ini aditif, tidak mengubah data PPDB lama, dan tidak menanam fixture.

Feature flag tetap nonaktif dan aplikasi pada preview terbaru belum tersaji untuk UAT. Karena itu migration belum diaktifkan untuk pengguna. PTSAS Production, data aplikasi, Auth, Storage, konfigurasi flag, dan hosting Production tidak disentuh.
