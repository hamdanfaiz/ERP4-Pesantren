# Checkpoint — Konseling, PMB, dan penilaian klinik — 2 Januari 2027

## Tujuan dan terminologi

- PMB berarti **Penelusuran Minat dan Bakat**. **PPDB** adalah penerimaan peserta didik baru. Jangan memakai PMB untuk penerimaan.
- Goal mencakup Pendampingan & Konseling di Academic & Boarding, asesmen digital, RPL dan layanan, janji, kasus/rujukan, mediasi/home visit, buku pribadi lintas modul, laporan konseling, tracer alumni, dan asesmen pertumbuhan/gigi UKS.
- Feature flag runtime konseling tetap fail-closed; migrasi skema tidak mengaktifkan fitur.

## Source dan database

- Worktree: `erp4-v2-ux-20270101`, branch `codex/counseling-pmb-clinic-assessment-20270102`, basis `0427083 docs: close out V2 cross-environment verification (#642)`.
- Source memuat migrasi 20270926000000–20271007000000 untuk asesmen pertumbuhan/gigi, asesmen konseling/PMB, program/layanan, janji, lifecycle kasus/rujukan, laporan beban, klasifikasi layanan, serta BAP mediasi lintas Santri. PMB berarti Penelusuran Minat dan Bakat; penerimaan tetap PPDB.
- Pada pemeriksaan terbaru, VQE vqemuyzveuirlkvdggjd memiliki 353 versi sampai 20271007000000_counseling_mediation_bap; PTSAS ptsasgdvgrbdtgyqieie terbaca baca-saja dengan 352 versi sampai 20271006000000_boarding_counseling_service_kinds. Migration BAP baru ada di VQE; Production belum diubah. Migration 20271006000000 sebelumnya tercatat pada kedua proyek.
- Migration `20271006000000_boarding_counseling_service_kinds.sql` diterapkan dan diverifikasi di kedua proyek. Tabel metadata layanan memakai RLS + FORCE RLS; akses tabel langsung ditolak bagi `anon`/`authenticated`; empat RPC bertipe adalah `SECURITY INVOKER`, hanya dapat dijalankan `service_role`.
- Sebelum migration BAP, CI pgTAP lulus 435 assertion konseling dan 18 assertion pertumbuhan/gigi. Migration 20271007000000 menambah pengujian privasi dan perilaku BAP ke suite konseling. GitHub Actions untuk head cb3573a3c0266f08cbcd970ca5192038001ea29f telah selesai sukses: Supabase database tests run 53227418931 dan PTSAS migration replay diagnostic run 53227419040. Uji lokal pada batch sebelumnya: rehearsal cutover, strict rehearsal sequence, privacy asesmen, form layanan, workload, cumulative record, attachment crypto, key recovery sintetis, UI copy, API auth-policy, lint, build, dan coverage CI (145 test scripts) lulus.
- Tidak ada runtime flag yang diubah dan tidak ada data aplikasi yang disalin.

## Backup dan rehearsal pemulihan

- Cadangan penuh PTSAS dibuat dalam format terenkripsi AES-256-GCM. File dan kunci DPAPI disimpan pada folder lokal terbatas; manifest dan SHA-256 ada di folder yang sama. Snapshot ini dibuat sebelum migration `20271006000000`; migration tersebut hanya menambah metadata/RPC dan tidak menghapus atau mengubah data aplikasi.
- Pemeriksaan Storage saat pencadangan menemukan 0 objek. Restore lokal PostgreSQL 17.12 berhasil dan menghitung 330 tabel `public`, 6 akun Auth, serta 0 objek Storage.
- Restore rehearsal mengecualikan empat entri Vault terkelola Supabase karena ekstensi `supabase_vault` tidak tersedia pada PostgreSQL lokal. Arsip terenkripsi penuh tetap menyimpan dump asli; rehearsal ini tidak membuktikan pemulihan layanan Vault.
- File restore plaintext dan kunci mentah sudah dibersihkan. Jangan memindahkan arsip atau DPAPI key ke repo.
- Backup tersebut dibuat sebelum migration 20271006000000; backup itu bukan snapshot PTSAS terkini untuk rilis baru. Pemeriksaan agregat terbaru membaca ukuran database PTSAS sekitar 46 MB dan 0 objek Storage. VQE sekitar 130 MB dan 2 objek Storage (sekitar 6,2 MB). Angka agregat ini hanya membantu memperkirakan kebutuhan ruang; bukan bukti cadangan atau keberhasilan restore.

## Bukti pemeriksaan source

`npm run lint`, `npm run build`, `npm run test:migration-preflight`, `npm run test:rbac-permissions`, `npm run test:user-messages`, `npm run test:user-messages:security`, `npm run test:ui-copy`, `npm run test:customer-deployment-flags`, `npm run test:counseling-assessment-privacy`, `npm run test:counseling-service-form`, `npm run test:counseling-workload-report`, `npm run test:counseling-student-record`, `npm run test:ci-coverage` (145 script terjadwal), `npm run test:api-route-auth-policy` (452 route privat dilindungi), `npm run test:counseling-attachment-crypto`, dan `npm run test:counseling-key-recovery` lulus. Uji consent browser juga lulus di Chrome headless di luar sandbox.

Uji consent browser berhasil pada Chrome headless di luar sandbox Windows. Chrome tidak dapat dimulai dari sandbox dan Edge di sandbox tidak menyelesaikan navigasi CDP; setelah pengujian diizinkan berjalan di luar sandbox, semua assertion UI persetujuan Santri/Wali, privasi catatan, simpan keputusan, dan fail-closed lulus. Verifikasi lokal setelah perubahan integrasi: lint, build, UI copy, customer deployment flags, payment gateway, email pengumuman, dan email tagihan lulus; build memberi peringatan vendor Zod dan chunk PDF besar. `git -c core.whitespace=cr-at-eol diff --check` lulus.

## Belum selesai

1. BAP mediasi lintas Santri kini tersedia di source: setiap sesi peserta tetap terpisah, dengan persetujuan masing-masing, isi BAP terenkripsi/append-only, dan akses staf hanya jika Ustadz ditugaskan ke semua kasus peserta atau Admin/SuperAdmin memiliki izin tenant. Assertions SQL dan seluruh workflow database pada head cb3573a lulus.
2. Buku pribadi/cumulative record dan early-warning sekarang tersedia di source. Izin dibatasi per tab, aksi, dan bidang; hasil hanya memuat ringkasan lintas modul, tidak memuat isi catatan mentah atau kontak wali. Early-warning menampilkan ambang transparan untuk peninjauan manusia, bukan diagnosis atau keputusan otomatis. Tes sintetis baru memverifikasi filter tenant, join absensi bertanggal, privasi keluaran, dan ambang risiko.
3. UAT portal Santri/Wali belum terkonfirmasi; peninjauan teks persetujuan oleh lembaga dan pemulihan kunci operasional setelah restore belum terverifikasi. Karena itu runtime tetap nonaktif. Uji key recovery yang lulus memakai key dan fixture sintetis, bukan key operasional.
4. PR #643 terbuka pada head `5a7f7a6b0ed9b020ec350cca1297841af4c5a73e`. Dua workflow GitHub pada head itu sukses: `PTSAS migration replay diagnostic` run `53232532390` dan `Supabase database tests` run `53232532442`. Uji lokal ulang pada 2 Jan 2027 lulus: lint, build, payment gateway, asesmen privacy, form layanan, workload, cumulative record, crypto lampiran, key recovery sintetis, migration preflight, dan coverage (145 test script). Build hanya memberi peringatan vendor Zod serta chunk PDF besar. Xendit dan BSI VA belum tersedia pada runtime ERP4.
5. Ledger PTSAS tertinggal satu migrasi (`20271007000000_counseling_mediation_bap`) dari VQE dan source. VQE sudah memiliki 353 versi hingga `20271007000000`; PTSAS read-only memiliki 352 hingga `20271006000000`. Migration belum diterapkan ke PTSAS; MCP Production hanya baca-saja.

## Status pemulihan dan rilis terbaru — 2 Januari 2027

- Dashboard PTSAS mengonfirmasi paket organisasi `FREE`; Scheduled Backups menyatakan paket Free tidak menyediakan backup proyek. PITR ditampilkan sebagai add-on Pro mulai US$100/bulan. Tidak ada upgrade yang dilakukan.
- Arsip penuh terenkripsi lokal `ptsas-production-20270102.dump.aesgcm` berukuran 5.205.816 byte dengan SHA-256 `9b59f23add6fd98592fa42c0d1d72bc967d525d0c5e16478ac226f34d3dd0baf`. Arsip menyimpan dump asli, Auth, dan metadata/objek Storage; saat backup, Storage berisi 0 objek. Arsip berada di folder lokal terbatas, bukan repository.
- Rehearsal PostgreSQL lokal berhasil memulihkan 330 tabel `public`, 6 akun Auth, dan 0 objek Storage. Empat entri Vault terkelola Supabase dikecualikan karena ekstensi `supabase_vault` tidak tersedia; pemulihan Vault belum terbukti. Snapshot dibuat sebelum migration `20271006000000`, jadi bukan snapshot tepat sebelum migrasi Production berikutnya.
- CLI Supabase, `pg_dump`, `pg_restore`, Docker, dan Podman tidak tersedia pada PATH/perangkat saat pemeriksaan. Repositori tidak memuat URL Production; file `.env` lama di worktree lain tidak dipakai untuk mengambil cadangan baru. Saat ini tidak ada alat resmi yang dapat membuat dan menguji snapshot Production terbaru tanpa tindakan tambahan.
- Migration `20271007000000_counseling_mediation_bap` sudah diterapkan dan diverifikasi di VQE. Production tetap tidak berubah. PR #643 belum dimerge dan Hostinger staging belum diperbarui dengan head ini.
- WhatsApp/OpenWA, antrean email Resend, dan Midtrans sudah memiliki pengaturan runtime server. Xendit dan VA BSI belum memiliki adapter ERP4; dokumentasi serta UI harus tetap menyatakannya belum terintegrasi dan tidak boleh mengklaim ketersediaan.

## Langkah lanjutan

1. Pertahankan runtime counseling fail-closed sampai UAT portal Santri/Wali, peninjauan teks persetujuan lembaga, dan pemulihan key operasional terbukti.
2. PR #643 memiliki dua workflow GitHub sukses pada head saat checkpoint dibuat; cek ulang head dan required checks sebelum merge.
3. Untuk migrasi Production, siapkan fresh encrypted backup dan rehearsal pemulihan dari kondisi Production terkini. Dashboard PTSAS Free tidak menyediakan backup terjadwal; tool dump resmi Supabase memerlukan Docker. Jangan mengaktifkan `read_only=false` atau melewati gate keamanan tanpa izin eksplisit.
4. Setelah PR siap, merge source dan deploy ke Hostinger staging sesuai instruksi pengguna. Verifikasi build/start dan konfigurasi staging tanpa menyalakan runtime counseling sebelum UAT dan kunci operasional terbukti. Production deployment tidak dilakukan otomatis oleh merge.
5. Integrasi Midtrans tersedia; Xendit dan BSI VA belum diimplementasikan. Catat sebagai gap terpisah sebelum menyatakan semua konfigurasi gateway pengguna terpenuhi.

## Addendum — aturan kohor PMB dan inventaris source, 2 Januari 2027

- Keputusan domain yang dikonfirmasi: PMB adalah **Penelusuran Minat dan Bakat bagi siswa/santri aktif**, untuk memetakan minat studi lanjut—termasuk universitas dan program studi. Alumni tidak masuk kohor asesmen PMB; hasil alumni tetap melalui tracer study. PPDB tetap proses penerimaan peserta baru.
- Source migration `20271009000000_counseling_assessments_require_active_students.sql` memperketat roster, assignment, dan akses jawaban santri ke status `active` atau `aktif`. Status alumni dan status yang tidak dikenal ditolak. Tidak ada perubahan pada tabel, data, atau flag runtime.
- Tes pgTAP kini mencakup status aktif, variasi `Aktif`, alumni, dan status tidak dikenal. `npm run test:counseling-assessment-privacy` lulus.
- Inventaris baca-saja terkini: 355 migration source; VQE 354 versi sampai `20271008000000` (satu migration source terbaru tertunda); PTSAS 352 versi sampai `20271006000000` (tiga migration source tertunda: `20271007000000`, `20271008000000`, dan `20271009000000`). Tidak ada perubahan live pada PTSAS.
- Fixture replay historis r134 diperbarui untuk menyertakan migration source baru. Angka 355/255 di fixture adalah simulasi terhadap ledger snapshot 15 Desember, bukan pembacaan ledger live atau bukti kesiapan cutover; refresh dengan metadata aktual sebelum promosi.
- Rehearsal cutover, strict sequence, migration preflight, migration inventory, PMB privacy tests, dan lint lulus lokal setelah pembaruan. Workflow GitHub dari head sebelum pembaruan fixture masih berjalan/gagal karena manifest lama; CI perlu dijalankan ulang pada head baru.
- Setelah commit `5a0ef7ead0617a123d492f012bbe8910c8393f7a`, workflow Supabase database tests dan PTSAS migration replay diagnostic lulus. Migrasi `20271009000000_counseling_assessments_require_active_students` kemudian diterapkan hanya di VQE staging. MCP sempat mencatat timestamp eksekusi; satu baris ledger metadata dicocokkan kembali ke versi source, lalu diverifikasi: VQE **355/355** sampai `20271009000000`. Tidak ada data aplikasi atau flag runtime yang diubah.
- PTSAS Production tetap baca-saja dan **352/355**; tiga migration source yang disebut di atas belum diterapkan. Backup terkini dan restore rehearsal masih menjadi gate sebelum migrasi Production.

## Addendum — Counseling sebagai modul mandiri, 2 Januari 2027

- Keputusan pengguna: Pendampingan & Konseling ditempatkan sebagai modul utama di grup **Academic & Boarding**, sejajar dengan Boarding dan Academic, karena cakupannya juga melayani kebutuhan akademik.
- `counseling` kini menjadi `ModuleId` tersendiri. Sidebar dan route guard memakai akses modul Counseling, bukan akses modul Boarding. Izin tab, tindakan, dan data konseling tetap rinci; ID izin historis `boarding.*counseling*` dipertahankan agar override tersimpan dan pemeriksaan endpoint tidak putus, tetapi dievaluasi terhadap akses modul Counseling.
- Flag runtime konseling tetap fail-closed. Perubahan ini hanya memisahkan navigasi dan kontrol akses modul; tidak mengaktifkan layanan atau mengubah database/data aplikasi.
- Pemeriksaan MCP terbaru menunjukkan VQE **355/355** sampai `20271009000000`; PTSAS tetap baca-saja **352/355** sampai `20271006000000`. Tiga migration source terakhir belum diterapkan ke Production.
- `npm run lint` dan `npm run build` lulus setelah perubahan modul mandiri. Build menampilkan peringatan Rollup dari anotasi pustaka pihak ketiga dan ukuran chunk; build selesai sukses.
- Perubahan didorong ke PR #643 pada head `b6c4955af1b671c425b944996e11125a561afbc6`. Workflow `Supabase database tests` dan `PTSAS migration replay diagnostic` sedang berjalan; cek ulang keduanya serta Hostinger preview sebelum UAT atau merge.
- Data ledger 354/355 dan status CI historis pada addendum sebelumnya adalah snapshot saat itu; status terbaru di atas menggantikannya.

## Addendum — batas modul Counseling di PostgreSQL, 2 Januari 2027

- Migrasi source `20271010000000_counseling_module_role_ceiling.sql` memperbarui helper `private.has_module_access` agar Counseling menjadi modul mandiri untuk Admin, Ustadz, Santri, Wali Santri, dan SuperAdmin. Pegawai tetap tidak mendapat akses default. Tidak menambah tabel atau mengubah data aplikasi.
- ID granular lama `boarding.*counseling*` dipertahankan untuk kompatibilitas; evaluasi modul induknya kini memakai `counseling`. Pembatasan per tab, tindakan, dan data tetap wajib.
- Inventaris sebelum migrasi baru diterapkan: VQE **355/356** dan PTSAS **352/356**. Migrasi 20271010000000 baru ada di source dan belum diterapkan ke proyek live.
- Lulus lokal: RBAC permissions, counseling assessment privacy, migration preflight, migration inventory, dan TypeScript lint. Build sebelumnya pada commit UI Counseling lulus; peringatan Rollup berasal dari pustaka pihak ketiga.
- Flag Counseling tetap fail-closed. PTSAS tidak diubah; rencana migrasi Production tetap menunggu backup/restore terkini yang terbukti.

## Addendum — menu dan evaluasi LAISSEG, 2 Januari 2027

- Sidebar menampilkan **Pendampingan & Konseling** sebagai modul utama di grup **Academic & Boarding**, sejajar dengan **Boarding** dan **Academic**. Route serta izin modul menggunakan `counseling`; fungsi dan izin rinci yang telah ada dipertahankan.
- Formulir asesmen sekarang menyediakan template **Evaluasi Proses & Hasil (LAISSEG)** untuk survei tindak lanjut terstruktur: jenis layanan, jarak waktu evaluasi, kepuasan, dampak yang dirasakan, pemahaman langkah dukungan, dan kebutuhan tindak lanjut. Template memakai pilihan terstruktur dan laporan agregat yang sama, tanpa meminta narasi rahasia konseling.
- Verifikasi lokal pada head sebelum addendum: `npm run test:counseling-assessment-privacy`, `npm run lint`, dan `npm run build` lulus. Build selesai dengan peringatan ukuran chunk PDF dan anotasi pihak ketiga Zod.
- Pembaruan ini hanya source/UI dan tes; tidak mengubah feature flag, data live, maupun schema Production. CI PR perlu berjalan ulang setelah commit baru.
