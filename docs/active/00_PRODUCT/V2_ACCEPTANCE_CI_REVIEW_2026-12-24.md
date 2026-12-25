# Tinjauan bukti CI Goal V2 — 24 Desember 2026

Dokumen ini mencatat verifikasi terbaru atas PR #623 dan memisahkan hasil teknis otomatis dari penerimaan lembaga. Bukti ini tidak menyatakan bahwa V2 telah selesai atau layak digunakan pada semua environment.

## Pembaruan CI — 25 Desember 2026

Pada head PR #623 saat ini, `263a36e93180037166d553e80a09d1446316109b`, [Supabase database tests](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51756105872) dan [PTSAS migration replay diagnostic](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51756105881) lulus. Workflow database mencakup tes accounting report comparisons/exports, ukuran dan pagination desain/cetak kartu, `boarding_counseling_privacy.test.sql`, uji role/tab/field dalam Chrome terisolasi, dan rangkaian database. Replay membandingkan migrasi pada database lokal terisolasi, backup/restore sintetis, serta drift tercatat.

Pada worktree lokal yang berbasis commit `f82f8e9917e8df7a38075a3ea6bd0bf9dee68817` pada 25 Desember 2026, `npm run test:accounting-report-comparison`, `npm run test:accounting-report-export`, `npm run test:finance-discount-report`, `npm run test:printable-card-designs`, `npm run test:document-letter-template-fields`, `npm run test:report-ui`, `node scripts/test-ui-copy.mjs`, dan `node scripts/test-user-messages.mjs` lulus. Tes tersebut memeriksa kalkulasi/perbandingan laporan, ekspor workbook, diskon/tagihan, desain kartu, field templat surat, pratinjau/penyajian rapor, istilah implementasi pada teks pengguna di komponen/halaman aktif non-Legacy, serta 14 skenario pemetaan error aman. Pemeriksaan salinan tidak mencakup halaman bernama Legacy dan bukan UAT atas setiap pesan yang mungkin dikirim layanan. Tes-tes ini tidak mengakses atau mengubah database Supabase. Tes browser lokal untuk navigasi bertingkat dan lembar cetak kartu belum berjalan karena Chrome headless gagal saat memulai Crashpad pada host Windows Codex (exit code `4294930433`). Penambahan `--disable-crash-reporter` tidak mengubah hasil; probe Chrome terisolasi langsung dengan `--headless --dump-dom about:blank` juga keluar dengan kode `-2147483645`. Test cetak kini melaporkan kegagalan startup dengan cepat dan tidak menyamarkannya sebagai kegagalan aplikasi. Pada head CI yang sama, kedua langkah Chrome terisolasi tersebut berhasil.

Untuk halaman publik, lapisan warna di atas foto banner dikurangi agar foto kampus lebih terlihat pada desktop dan mobile. Source tetap memakai navbar sticky, tiga panel mockup bertepi tajam dengan perspektif, dan tombol pendaftaran berlapis. `npm run build` lulus setelah perubahan CSS; pemeriksaan tampilan visual di browser belum dilakukan.

## Bukti lintas area V2: navigasi dan persediaan

- `src/components/Sidebar.tsx` menempatkan Finance dan Accounting berurutan di Operations, Kitchen sejajar dengan Clinic, Canteen dan Laundry, serta Fleet & Logistics di Operations. Facilities berada di Resource Management.
- `src/pages/SupabaseFinanceManager.tsx` mengelompokkan tab tagihan ke Tagihan, Pembayaran, Pengeluaran, Buku & Rekonsiliasi, Laporan, dan Pengaturan. `src/components/AccountingWorkspace.tsx` dan `src/components/ERPHierarchicalNavigation.tsx` memisahkan kelompok/submodul; tampilan ringkas menggunakan pemilih native pada viewport lebih kecil.
- Migrasi `20270817000000_kitchen_inventory_categories.sql` memberi Kitchen domain kategori terpisah. `supabase/tests/ga_kitchen_planning.test.sql` dan `scripts/test-ga-kitchen-uat-http.mjs` memeriksa penolakan referensi silang, pemisahan daftar/mutasi, dan bahwa peralatan tetap di Facilities.
- Pada run database terbaru untuk head PR, langkah migrasi kategori Kitchen, kebutuhan bahan, tes Kitchen di Chrome, semua navigasi modul, dan navigasi bertingkat desktop/mobile berhasil. UAT pengguna lembaga tetap belum dilakukan.

Hasil ini hanya membuktikan skenario data sintetis di CI terisolasi. Tidak ada migrasi cloud, aktivasi flag, atau UAT portal konseling pada staging. Persetujuan sesi, ringkasan Santri/Wali, retensi, pemulihan kunci, dan penerimaan lembaga tetap terbuka. Head `5369cf0c3ee1e1706a3721c579904e0bfc9751b2` dan run `51732357762`/`51732357736` adalah verifikasi sebelumnya, bukan bukti terbaru untuk head PR.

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
- Penerimaan lembaga masih terbuka. Akses catatan mentah dibatasi pada konselor pencatat dan konselor lain yang ditunjuk satu per satu pada kasus; Admin/SuperAdmin tetap dibatasi tenant dan izin rinci. Eskalasi mendesak memakai kanal eksternal. Pihak yang wajib menyetujui sesi, retensi dan penghapusan, frekuensi audit, detail pemulihan kunci, serta UAT masih perlu diselesaikan.
- Belum ada catatan konseling nyata atau migrasi cloud yang dilakukan sebagai bagian dari pemeriksaan ini. Jangan aktifkan flag pada VQE atau Production tanpa keputusan dan UAT yang sesuai.
- Area lain pada [register penerimaan V2](V2_ACCEPTANCE_REGISTER.md) tetap mengikuti skenario masing-masing. Lulusnya rangkaian CI tidak otomatis menerima 29 area sekaligus.

## Modul yang masih direncanakan

Modul yang sudah berada di peta jalan tetap boleh disebut dalam materi produk jika ditandai **rencana**, **kandidat**, atau **sedang dikaji**. Peta status dan daftar rencana ada di [Kapabilitas rencana ERP4](../02_PRODUCT/ERP4_PRODUCT_PLANNED_CAPABILITIES_ID.md). Jangan menampilkannya sebagai menu aktif, fitur yang sudah dapat digunakan, atau komitmen tanggal rilis.


