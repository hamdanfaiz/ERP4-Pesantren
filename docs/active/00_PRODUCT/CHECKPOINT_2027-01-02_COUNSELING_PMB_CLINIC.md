# Checkpoint — Konseling, PMB, dan penilaian klinik — 2 Januari 2027

## Tujuan dan terminologi

- PMB berarti **Penelusuran Minat dan Bakat**. **PPDB** adalah penerimaan peserta didik baru. Jangan memakai PMB untuk penerimaan.
- Goal mencakup Pendampingan & Konseling di Academic & Boarding, asesmen digital, RPL dan layanan, janji, kasus/rujukan, mediasi/home visit, buku pribadi lintas modul, laporan konseling, tracer alumni, dan asesmen pertumbuhan/gigi UKS.
- Feature flag runtime konseling tetap fail-closed; migrasi skema tidak mengaktifkan fitur.

## Source dan database

- Worktree: `erp4-v2-ux-20270101`, branch `codex/counseling-pmb-clinic-assessment-20270102`, basis `0427083 docs: close out V2 cross-environment verification (#642)`.
- Source memuat migrasi `20270926000000`–`20271006000000` untuk asesmen pertumbuhan/gigi, asesmen konseling/PMB, program/layanan, janji, lifecycle kasus/rujukan, laporan beban, dan klasifikasi layanan individu/mediasi/kunjungan rumah.
- Ledger VQE `vqemuyzveuirlkvdggjd` dan PTSAS `ptsasgdvgrbdtgyqieie` masing-masing memiliki 352 versi dan cocok persis dengan 352 file migration source. Tidak ada versi source tertinggal atau ledger-only. PTSAS semula memiliki alias stale `20270101194822`; setelah memastikan migration laporan beban `20271005000000` sudah ada, alias itu ditandai reverted lalu dry-run hanya menjadwalkan `20271006000000`.
- Migration `20271006000000_boarding_counseling_service_kinds.sql` diterapkan dan diverifikasi di kedua proyek. Tabel metadata layanan memakai RLS + FORCE RLS; akses tabel langsung ditolak bagi `anon`/`authenticated`; empat RPC bertipe adalah `SECURITY INVOKER`, hanya dapat dijalankan `service_role`.
- Uji pgTAP VQE lulus: 435 assertion pada enam suite konseling (privasi 246, janji 31, lifecycle 39, program/layanan 73, workload 17, asesmen PMB 29) serta 18 assertion pertumbuhan/gigi. Semua fixture berada di dalam transaksi test dan di-rollback. Uji lokal lint, build, migration preflight, RBAC, enkripsi lampiran, recovery key sintetis, route auth (448 route privat), dan coverage CI (143 test scripts) juga lulus.
- Tidak ada runtime flag yang diubah dan tidak ada data aplikasi yang disalin.

## Backup dan rehearsal pemulihan

- Cadangan penuh PTSAS dibuat dalam format terenkripsi AES-256-GCM. File dan kunci DPAPI disimpan pada folder lokal terbatas; manifest dan SHA-256 ada di folder yang sama. Snapshot ini dibuat sebelum migration `20271006000000`; migration tersebut hanya menambah metadata/RPC dan tidak menghapus atau mengubah data aplikasi.
- Pemeriksaan Storage saat pencadangan menemukan 0 objek. Restore lokal PostgreSQL 17.12 berhasil dan menghitung 330 tabel `public`, 6 akun Auth, serta 0 objek Storage.
- Restore rehearsal mengecualikan empat entri Vault terkelola Supabase karena ekstensi `supabase_vault` tidak tersedia pada PostgreSQL lokal. Arsip terenkripsi penuh tetap menyimpan dump asli; rehearsal ini tidak membuktikan pemulihan layanan Vault.
- File restore plaintext dan kunci mentah sudah dibersihkan. Jangan memindahkan arsip atau DPAPI key ke repo.

## Bukti pemeriksaan source

`npm run lint`, `npm run build`, `npm run test:migration-preflight`, `npm run test:rbac-permissions`, `npm run test:user-messages`, `npm run test:user-messages:security`, `npm run test:ui-copy`, `npm run test:customer-deployment-flags`, `npm run test:counseling-assessment-privacy`, `npm run test:counseling-service-form`, `npm run test:counseling-workload-report`, `npm run test:counseling-student-record`, `npm run test:ci-coverage` (145 script terjadwal), `npm run test:api-route-auth-policy` (452 route privat dilindungi), `npm run test:counseling-attachment-crypto`, dan `npm run test:counseling-key-recovery` lulus. Uji consent browser juga lulus di Chrome headless di luar sandbox.

Uji consent browser berhasil pada Chrome headless di luar sandbox Windows. Chrome tidak dapat dimulai dari sandbox dan Edge di sandbox tidak menyelesaikan navigasi CDP; setelah pengujian diizinkan berjalan di luar sandbox, semua assertion UI persetujuan Santri/Wali, privasi catatan, simpan keputusan, dan fail-closed lulus. Build berhasil dengan peringatan komentar `@__PURE__` Zod dan chunk PDF besar. `git -c core.whitespace=cr-at-eol diff --check` lulus.

## Belum selesai

1. Jenis layanan individu, mediasi, dan kunjungan rumah kini tersimpan terstruktur. Perubahan lokal PR ini melengkapi form mediasi per Santri dan form kunjungan rumah (tujuan, alamat terenkripsi, pihak hadir, hasil, tindak lanjut, persetujuan dokumentasi Wali). Catatan tetap per Santri; berita acara bersama lintas Santri belum ada. Server menolak lampiran kunjungan rumah tanpa persetujuan dokumentasi Wali pada field terstruktur. Perubahan ini belum diuji lintas browser atau masuk CI.
2. Buku pribadi/cumulative record dan early-warning sekarang tersedia di source. Izin dibatasi per tab, aksi, dan bidang; hasil hanya memuat ringkasan lintas modul, tidak memuat isi catatan mentah atau kontak wali. Early-warning menampilkan ambang transparan untuk peninjauan manusia, bukan diagnosis atau keputusan otomatis. Tes sintetis baru memverifikasi filter tenant, join absensi bertanggal, privasi keluaran, dan ambang risiko.
3. UAT portal Santri/Wali belum terkonfirmasi; peninjauan teks persetujuan oleh lembaga dan pemulihan kunci operasional setelah restore belum terverifikasi. Karena itu runtime tetap nonaktif. Uji key recovery yang lulus memakai key dan fixture sintetis, bukan key operasional.
4. Worktree belum di-commit, dipush, atau di-merge; CI GitHub untuk kelanjutan belum dijalankan. Integrasi status WhatsApp/email/Midtrans kini disiapkan sebagai metadata aman untuk SuperAdmin; Xendit dan BSI VA tetap berstatus belum tersedia.

## Langkah lanjutan

1. Pertahankan runtime fail-closed sampai UAT portal dan pemulihan key operasional terbukti.
2. Verifikasi CI GitHub penuh. Perbaikan identitas memakai relasi foreign key eksplisit untuk mengatasi embed profiles-to-tenants yang ambigu.
3. Commit/push kelanjutan ke PR #643, tunggu CI penuh, audit hasilnya, lalu merge. Database VQE dan PTSAS sudah sinkron sampai versi source saat ini; perubahan buku pribadi/deteksi dini dan status integrasi tidak menambah migrasi DB. Hostinger serta aktivasi flag production belum dikerjakan/diubah dari sesi ini.
