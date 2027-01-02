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
4. PR #643 terbuka. Commit terbaru yang didorong sebelumnya mengubah dokumentasi integrasi, contoh environment, dan teks UI. CI pada head e662dda gagal pada assertion khusus yang mengharuskan penjelasan bahwa status kesiapan tidak mengirim pesan/menerima pembayaran; kalimat telah diperbaiki dan tes lokal terkait lulus. CI untuk revisi baru masih menunggu. Xendit dan BSI VA belum tersedia pada runtime ERP4.
5. Ledger PTSAS masih tertinggal satu migrasi (20271007000000_counseling_mediation_bap) dari VQE dan source. MCP Production hanya dipakai baca-saja. Migration belum diterapkan ke PTSAS. Local worktree belum memiliki Supabase CLI, pg_dump, atau URL database Production. Pengguna menyatakan dashboard terbuka, tetapi backup terbaru dan hasil restore belum dapat diverifikasi. Ruang disk lokal kini tersedia; itu sendiri bukan bukti backup/restore.

## Langkah lanjutan

1. Pertahankan runtime fail-closed sampai UAT portal dan pemulihan key operasional terbukti.
2. Verifikasi CI GitHub penuh. Perbaikan identitas memakai relasi foreign key eksplisit untuk mengatasi embed profiles-to-tenants yang ambigu.
3. Manifest rehearsal sudah diperbarui dan dipush ke PR #643. Perbaikan teks sesudah gagal CI perlu didorong dan diuji ulang. VQE sudah sampai 20271007000000; PTSAS masih sampai 20271006000000 dan konektor Production hanya baca-saja. Jangan menyatakan migrasi Production selesai sebelum bukti backup/restore terkini, jalur tulis resmi, dan hasil verifikasi tersedia. Hostinger serta aktivasi runtime flags belum dikerjakan.
4. Integrasi yang sudah ada: OpenWA, queue email Resend, dan Midtrans Core API. Xendit serta VA BSI belum ada di runtime ERP4. File 10_MODULES/INTEGRATION_SETTINGS.md merangkum perilaku serta batas provider; perubahan .env.example dan teks UI sudah diuji lokal tetapi belum di-commit pada checkpoint ini.
