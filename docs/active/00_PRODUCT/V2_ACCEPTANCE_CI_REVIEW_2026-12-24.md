# Tinjauan bukti CI Goal V2 — 24 Desember 2026

Dokumen ini mencatat verifikasi terbaru atas PR #623 dan memisahkan hasil teknis otomatis dari penerimaan lembaga. Bukti ini tidak menyatakan bahwa V2 telah selesai atau layak digunakan pada semua environment.

## Pembaruan CI — 25 Desember 2026

Pada head `5369cf0c3ee1e1706a3721c579904e0bfc9751b2`, [Supabase database tests](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51732357762) dan [PTSAS migration replay diagnostic](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51732357736) lulus. Workflow database menyelesaikan 90 langkah; `boarding_counseling_privacy.test.sql`, uji role/tab/field dalam Chrome terisolasi, dan rangkaian database lulus. Replay manifest strict r119 dan replay sintetis dengan drift tercatat juga lulus.

Hasil ini hanya membuktikan skenario data sintetis di CI terisolasi. Tidak ada migrasi cloud, aktivasi flag, atau UAT portal konseling pada staging. Persetujuan sesi, ringkasan Santri/Wali, retensi, pemulihan kunci, dan penerimaan lembaga tetap terbuka.

## Perubahan yang diperiksa

PR [#623](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/623) pada head `69fc629131e3fb9e7a7d90d083af9236cdce6e63` adalah versi sebelum sinkronisasi dengan `main` terbaru. Fondasi sesi konseling rahasia ditambahkan pada commit `d96707449dcc666e483274ba4e836d933b89bc8a`: catatan dienkripsi di server, tabel memaksa RLS dan akses browser langsung ditutup. Flag runtime tetap `false`. PR masih draft dan belum digabung.

## Bukti pengembangan

| Pemeriksaan | Hasil | Batas bukti |
|---|---|---|
| `node scripts/test-ptsas-cutover-rehearsal.mjs` | Lulus | Memeriksa manifest rehearsal dan perlindungan dari perubahan yang tidak sesuai. |
| `node scripts/test-ptsas-strict-rehearsal-sequence.mjs` | Lulus | Memeriksa urutan sumber yang dipatok serta perubahan ledger yang tidak sesuai. |
| `npm run test:migration-preflight` | Lulus | Memeriksa perbandingan versi/nama/SQL, parsing aman, TLS, dan SQL inventaris baca-saja. |
| `npm run test:rbac-permissions` | Lulus | Mencakup batas peran, tab/tindakan/field, enkripsi, dan pembatasan akses konseling. |
| `npm run test:ci-coverage` | Lulus | Memastikan semua 132 skrip test package dijadwalkan pada workflow database CI. |
| `npm run lint` | Lulus | TypeScript tanpa emit. |
| `npm run build` | Lulus | Build frontend dan server berhasil; bundler tetap memberi peringatan ukuran chunk besar, bukan kegagalan build. |

CI pada head PR terbaru lulus:

- [Supabase database tests, run 4114](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51539555959), termasuk migrasi, pengujian API/RBAC, pgTAP, dan uji browser sintetis.
- [PTSAS migration replay diagnostic, retry run 315](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51539555913), termasuk replay, pemeriksaan backup/pemulihan pada data sintetis lokal, serta rekonsiliasi katalog sintetis. Percobaan pertama menemui HTTP 502 pada restart Supabase lokal di runner; retry menyelesaikan seluruh langkah dengan sukses.

Workflow tersebut menggunakan database lokal terisolasi dan data sintetis. Hasilnya tidak membuktikan bahwa migrasi telah diterapkan atau fitur telah diuji pada VQE atau PTSAS Production.

CI pada head sebelum sinkronisasi main lulus:

- [Supabase database tests, run 4115](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51544498748).
- [PTSAS migration replay diagnostic, run 316](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51544498850).

Cabang tersebut kemudian tersinkron dengan perubahan terbaru ke `main`. Perubahan Accounting memakai versi migrasi `20270908000000` untuk membatasi persediaan Facilities, sehingga migrasi konseling dipindahkan ke versi forward-only `20270909000000`. Migrasi cakupan akses per sesi menggunakan versi `20270910000000`; rehearsal gabungan Accounting dan konseling dipatok pada manifest `2026-12-25-r118`. Pada saat catatan 24 Desember ini dibuat, CI atas perubahan terbaru masih diperlukan. Kesimpulan historis itu disupersesi oleh pembaruan CI 25 Desember di bagian atas.

## Status penerimaan

- Area 23, kedisiplinan dan konseling, memiliki implementasi awal; pengujian SQL/pgTAP dan replay terisolasi lulus pada CI terbaru.
- Penerimaan lembaga masih terbuka. Akses staf dan eskalasi mendesak lewat kanal eksternal sudah diputuskan. Pihak yang wajib menyetujui sesi, retensi dan penghapusan, frekuensi audit, detail pemulihan kunci, serta UAT masih perlu diselesaikan.
- Belum ada catatan konseling nyata atau migrasi cloud yang dilakukan sebagai bagian dari pemeriksaan ini. Jangan aktifkan flag pada VQE atau Production tanpa keputusan dan UAT yang sesuai.
- Area lain pada [register penerimaan V2](V2_ACCEPTANCE_REGISTER.md) tetap mengikuti skenario masing-masing. Lulusnya rangkaian CI tidak otomatis menerima 29 area sekaligus.

## Modul yang masih direncanakan

Modul yang sudah berada di peta jalan tetap boleh disebut dalam materi produk jika ditandai **rencana**, **kandidat**, atau **sedang dikaji**. Peta status dan daftar rencana ada di [Kapabilitas rencana ERP4](../02_PRODUCT/ERP4_PRODUCT_PLANNED_CAPABILITIES_ID.md). Jangan menampilkannya sebagai menu aktif, fitur yang sudah dapat digunakan, atau komitmen tanggal rilis.

