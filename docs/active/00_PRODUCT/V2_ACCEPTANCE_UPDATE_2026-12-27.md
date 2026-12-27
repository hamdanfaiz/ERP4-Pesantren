# Pembaruan bukti Goal V2 — 27 Desember 2026

## Head dan cakupan verifikasi

Source implementasi PR #623 yang diuji adalah commit `04e322bf157aa097910737057aeb8c5a08669ed9` pada branch `codex/v2-confidential-counseling-20261224`. Head PR dokumentasi saat CI dijalankan adalah `f2e30524ad43f2c5d6ed2b968116b6604ac63d32`; commit dokumentasi tidak mengubah source implementasi.

- [Supabase database tests](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52021009596) selesai sukses. Ketiga job berhasil: instalasi NPM untuk lingkungan pelanggan, migrasi/API auth/pgTAP, serta build frontend dan Firebase bundle guard.
- [PTSAS migration replay diagnostic](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52021009542) selesai sukses pada head yang sama.

Run pada head PR `f2e30524` selesai sukses: ketiga job lulus. Rerun dokumentasi head `e6a25e5ddf6b3f0e2bf074232eaf1d2056c6b405` juga selesai sukses:
- [Supabase database tests](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52023353788): ketiga job lulus, termasuk replay/migrasi, pgTAP, integrasi Accounting lokal, UAT modul sintetis, navigasi/RBAC desktop-mobile, kartu/Storage privat, serta backup/restore sintetis.
- [PTSAS migration replay diagnostic](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52023353844): job selesai sukses. Laporan replay mencatat 17 perubahan posisi kolom antara katalog sesudah bridge sintetis dan source replay bersih; tidak ada objek yang hanya ada di salah satu sisi dan laporan menandai `blocking: false`. Ini simulasi sintetis, bukan perbandingan live atau rencana penerapan.

Source implementasi tetap `04e322bf157aa097910737057aeb8c5a08669ed9`; commit head `e6a25e5` hanya dokumentasi.

## Batas bukti

Workflow menggunakan database Supabase lokal yang dibuat khusus untuk CI. Hasilnya membuktikan tes yang disebut pada workflow untuk source head tersebut; hasil ini tidak membuktikan penerapan migrasi, data, izin, atau alur login di VQE/PTSAS maupun pengoperasian pada Hostinger. Tidak ada database live, feature flag, atau deployment yang diubah.

Snapshot baca-saja VQE yang dicatat pada pembaruan sebelumnya masih menunjukkan migrasi source belum tercatat di ledger. Karena itu, status penerimaan tetap terpisah dari CI lokal. Register tetap mencatat **29/29 area memiliki bukti parsial, 0/29 lulus penuh, dan 0/29 diterima lembaga**; tidak ada status area yang dinaikkan hanya karena workflow ini hijau.

## Dampak terhadap area utama

- **Accounting:** integrasi lokal memeriksa posting jurnal, laporan, persetujuan, ekspor, serta browser. Angka dan simpan-baca pada environment tujuan serta tinjauan akuntan belum dibuktikan.
- **Pengadaan:** UAT HTTP sintetis memeriksa peran, tenant, permintaan/persetujuan, replay, penerimaan stok dan rancangan utang yang tertaut. Ia tidak memposting jurnal atau membayar utang otomatis.
- **Dapur dan Katering:** CI memeriksa migrasi kategori dan penolakan saat ada stok/pembelian yang bertentangan, UAT inventaris Kitchen terpisah dari Facilities, perencanaan/produksi, kebutuhan bahan dan tampilan cetak desktop/mobile dengan status peninjauan alergen. Snapshot baca-saja VQE menunjukkan ledger dan referensi kategori yang dibutuhkan belum tersedia. UAT VQE sebelumnya berhenti sebelum menulis stok; dua tenant uji Kitchen terakhir tercatat `suspended`, sehingga tidak di-hard-delete. Production tidak disentuh.
- **E-Office, E-Document dan kartu:** tes lokal memeriksa simpan-baca surat, snapshot identitas/kop, Storage privat dan desain kartu dengan versi serta pembatasan tenant. Tata letak cetak fisik dan UAT Hostinger tetap terbuka.
- **Konseling dan Helpdesk:** pgTAP/replay lokal berjalan di CI, termasuk privasi konseling dan replay transisi tiket. Runtime konseling tetap nonaktif; alur pengguna, pengelolaan kunci dan penerimaan kebijakan belum selesai.

## Langkah berikutnya

Lanjutkan audit/implementasi per gap dan catat bukti per area. Pertahankan perubahan database hanya pada CI terisolasi sampai ada rencana staging yang disetujui dan hasil rehearsal sesuai register. Jangan menandai V2 selesai sebelum semua persyaratan, gerbang lintas area, UAT yang berlaku, dan keputusan kebijakan memiliki bukti.

## Pembaruan bukti CI — head 19b84ff (27 Desember 2026)

Source head PR #623 `19b84ff93ec1705ea4c9d246ecb771d0dba2e821` menambahkan retry-safe status transition Helpdesk dengan fingerprint tenant/aktor/tiket/status, serta tes pemulihan kunci fixture sintetis untuk lampiran konseling.

- [Supabase database tests](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52030133902) selesai sukses. Ini memverifikasi rangkaian build dan tes pada Supabase lokal terisolasi, termasuk tes kriptografi konseling yang diperbarui.
- [PTSAS migration replay diagnostic](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52030133968) selesai sukses dan menghasilkan artifact laporan replay sintetis.

Tes kunci mensimulasikan pergantian ke kunci fixture yang tidak cocok lalu pemulihan ke nilai fixture awal: dekripsi dan fingerprint kembali sesuai setelah fixture dipulihkan. Tes ini **bukan** backup/restore kunci operasional; lokasi penyimpanan, petugas berwenang, prosedur recovery, serta latihan pemulihan tetap belum dibuktikan.

Kedua workflow tersebut tidak mengubah VQE atau Production. Snapshot penerimaan tetap **29/29 area memiliki bukti parsial, 0/29 lulus penuh, dan 0/29 diterima lembaga**. Runtime konseling tetap nonaktif, dan UAT Hostinger/portal serta validasi environment tujuan masih terbuka.

## Pemeriksaan runtime publik Hostinger — 27 Desember 2026

Endpoint `/runtime-config.json` pada preview [PR #623](https://rugged-whitesmoke-mink-46.hostingersite.com/) dibaca melalui browser. Konfigurasi klien mengarah ke proyek VQE `vqemuyzveuirlkvdggjd`. Dari 20 pilihan runtime klien yang terlihat, 18 bernilai aktif; `VITE_SUPABASE_BOARDING_COUNSELING_RUNTIME_ENABLED` dan `VITE_SUPABASE_PPDB_INTERVIEW_SCHEDULE_ENABLED` kosong. Nilai publishable key tidak disalin ke catatan ini.

Ini hanya bukti konfigurasi publik yang dikirim ke browser. Pemeriksaan tidak membuktikan environment variable server, login, izin Admin, API, atau simpan-baca data. Halaman preview masih menampilkan formulir masuk dan UAT Admin belum berlangsung. Flag Konseling yang kosong sesuai dengan gate keamanan yang belum lulus; fitur tetap tidak boleh dianggap siap dipakai.

Tidak ada perubahan Hostinger, Supabase, feature flag, data, atau Production. Register tetap **29/29 parsial, 0/29 lulus penuh, 0/29 diterima lembaga**.

## Pengulangan pemeriksaan lokal — head `737282e` (27 Desember 2026)

Pada worktree PR #623, lima pemeriksaan lokal selesai sukses:

- `npm run test:rbac-permissions` — batas role dan izin tab/tindakan/kolom, batas pemberian izin, serta kebijakan akses konseling.
- `npm run test:kitchen-material-requirements` — perhitungan kebutuhan bahan dan stok Kitchen.
- `npm run test:report-ui` — validasi kontrak dan tampilan pratinjau laporan Accounting.
- `npm run test:printable-card-designs` — validasi desain kartu dan batas akses.
- `npm run test:ui-copy` — salinan UI yang menghadap pengguna, hierarki modul, dan pemeriksaan HRIS.

Ini tes source lokal yang sudah tercakup pada fungsi masing-masing; tes tersebut tidak menghubungkan browser ke Hostinger, tidak membaca/menulis Supabase, dan tidak menambah bukti UAT. Status register tetap **29/29 parsial, 0/29 lulus penuh, 0/29 diterima lembaga**. PR #623 tetap draft.

## Pemeriksaan lokal V2 tambahan — source `f035046`, bukti diuji pada `404bd34` (27 Desember 2026)

Pada Windows, `npm run test:accounting-report-export`, `npm run test:accounting-report-comparison`, `npx tsx scripts/test-accounting-report-refresh.ts`, dan `npm run test:report-download-browser` lulus. Browser test dijalankan serial memakai Edge melalui loopback lokal dan data fixture; `test-report-download-browser` memvalidasi unduhan PDF/Excel sintetis, sedangkan `test-financial-report-freshness-browser.mjs` lulus pada viewport 1100 dan 600 px termasuk refresh serta status keluaran laporan. `test-hierarchical-navigation-browser.mjs` juga lulus pada lebar 1100 dan 600 px. Percobaan paralel awal gagal pada diagnostik pemetaan; pengulangan serial lulus, sehingga hasil paralel tersebut tidak dicatat sebagai lulus. Vite mencatat permintaan fixture lain ke API port 3000 yang tidak aktif; permintaan itu tidak menggagalkan assertion laporan dan navigasi pada run serial.

Browser test meninggalkan dua profil sementara di `node_modules` yang diabaikan Git dan terkunci saat upaya pembersihan Windows. Tidak ada file ter-track berubah akibat tes. Hasil ini memperkuat verifikasi lokal laporan, cetak, dan ekspor, tetapi tidak membuktikan angka PostgreSQL tujuan, konfigurasi Hostinger, atau UAT peran. Register tetap **29/29 parsial, 0/29 lulus penuh, 0/29 diterima lembaga**.

Pemeriksaan tambahan pada worktree yang sama: `npm run test:ci-coverage` memastikan semua 136 test script package terjadwal di workflow database; `npm run test:runtime-config-http` lulus setelah diizinkan menghubungi server loopback; `npm run test:deployment-target`, `npm run test:customer-deployment-flags`, `npm run test:build-source-fingerprint`, `npm run lint`, dan `npm run build` lulus. Guard konfigurasi menemukan 23 nilai runtime publik dalam allowlist dan 44 gate server fail-closed. Build menghasilkan bundle server dan klien, dengan peringatan chunk `react-pdf` sekitar 1,46 MB (0,49 MB gzip) serta anotasi komentar paket Zod yang dihapus Rollup. Ini masih build/test lokal tanpa koneksi Supabase; tidak membuktikan environment Hostinger, migrasi tujuan, atau alur pengguna nyata.

## Perbandingan ledger VQE dan PTSAS — baca-saja

Pada head source PR #623 `ac085255a4d59eb36edd99046b750191c0aa3967`, ledger kedua proyek dibaca ulang melalui konektor Supabase pada 27 Desember 2026. Versi dibandingkan dengan nama file migrasi di `supabase/migrations` pada head PR dan `origin/main` lokal. Tidak ada SQL mutasi yang dijalankan.

| Sumber | Jumlah versi | Versi paling akhir | Versi source yang belum tercatat |
| --- | ---: | --- | ---: |
| Source PR #623 | 334 | `20270918000000` | — |
| `origin/main` | 324 | `20270908000000` | — |
| VQE staging `vqemuyzveuirlkvdggjd` | 283 | `20270730000000` | 51 dari source PR (41 dari main dan 10 khusus PR) |
| PTSAS Production `ptsasgdvgrbdtgyqieie` | 178 | `20270416000000` | 156 dari source PR (146 dari main dan 10 khusus PR) |

Semua versi yang ada pada ledger VQE maupun PTSAS ditemukan dalam source PR saat pemeriksaan; tidak ditemukan versi ledger live yang berada di luar source tersebut. Seluruh 178 versi Production juga terdapat pada ledger VQE. Ini membuktikan **ledger migrasi kedua proyek tidak sama**, walaupun konfigurasi aplikasi/hosting mungkin menggunakan variabel yang serupa. Merge source ke `main` sendiri tidak membuktikan bahwa migrasi database sudah diterapkan.

Perbandingan ledger tidak membuktikan kesamaan atau perbedaan DDL aktual, isi data, policy/RLS, extension, trigger, Storage, atau environment Hostinger. Karena Production ledger tertinggal lebih jauh, jangan menganggap migrasi PR otomatis aman untuk diterapkan setelah merge. Tim deployment perlu meninjau DDL aktual, backup/restore, dependency dan urutan migrasi, lalu menjalankan rehearsal terisolasi dan rencana penerapan yang disetujui. Pemeriksaan ini tidak melakukan langkah-langkah tersebut dan tidak mengubah VQE, PTSAS, flag, ataupun deployment.

## Gerbang pengembangan Dashboard lulus — head `acd01bb` (27 Desember 2026)

Pada head `acd01bb9e89eb4ead76fc9043ffa63fc60eda9a9`, skenario pengembangan Dashboard memenuhi kriteria register. Di [CI Frontend build dan Firebase bundle guard](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52128005698/job/161188178466), tes laporan sintetis di browser, alur preferensi widget UI, perbandingan arus kas, dan kualitas data selesai sukses. Di [CI Migrations, API auth, dan pgTAP](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52128005698/job/161188178136), `Verify local synthetic UAT Analitik dan batas izin` selesai sukses.

Kombinasi tes mencakup perubahan visibilitas, urutan dan ukuran widget; simpan-baca preferensi API; pemisahan akun dan dua tenant sintetis; penolakan akses role/akun; serta izin ekspor. Ini menutup **gerbang pengembangan** Dashboard saja. Hasil tetap berasal dari browser fixture dan Supabase lokal CI, bukan UAT Hostinger/VQE atau data tenant aktif. Penerimaan lembaga Dashboard masih terbuka. Register sekarang mencatat **1/29 lulus pengembangan, 28/29 parsial, dan 0/29 diterima lembaga**. Workflow lainnya pada head ini masih berjalan saat catatan dibuat.

## Gerbang pengembangan E-Office lulus — bukti CI head `acd01bb`

Pada head `acd01bb9e89eb4ead76fc9043ffa63fc60eda9a9`, [tes HTTP Document Center](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52128005698/job/161188178136) lulus untuk pembuatan/baca ulang surat, templat ber-field, hak pilih unit/penandatangan, proses review hingga disetujui, dan snapshot identitas/kop yang tetap sama setelah profil/unit asal berubah. [Tes browser laporan dan cetakan](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52128005698/job/161188178466) lulus untuk pratinjau surat dan PDF berkop yang mencantumkan identitas serta waktu persetujuan. Pemeriksaan RBAC browser terisolasi pada job database juga selesai sukses.

Bukti itu menutup **gerbang pengembangan E-Office**. Hasil memakai tenant sintetis dan Supabase lokal CI; layout pada hosting, konfigurasi environment tujuan, dan penerimaan lembaga masih terbuka. Register kini mencatat **2/29 lulus pengembangan, 27/29 parsial, dan 0/29 diterima lembaga**. Workflow baru pada head dokumentasi `6e40f20` masih berjalan; hasil ini merujuk pada langkah-langkah yang sudah lulus di head `acd01bb`.

## Verifikasi lanjutan CI dan preview Hostinger — head `a1eda86` (27 Desember 2026)

Source pada head PR #623 `a1eda862fdc6916d5f3d7259a4f14ed4928fb465` menyertakan penguatan uji batas persediaan Kitchen dan alur jabatan pegawai HRIS. File tes di worktree Windows cocok persis dengan file pada head PR.

- [Supabase database tests — run 52132283113](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52132283113) selesai sukses: build frontend/Firebase guard 147/147 langkah, database/migrasi/API auth/pgTAP 92/92, dan pemasangan NPM 7/7.
- [PTSAS migration replay diagnostic — run 52132283065](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52132283065) selesai sukses pada Supabase lokal terisolasi, termasuk replay terhadap drift sintetis dan backup/restore sintetis.
- Pemeriksaan Kitchen mencakup migrasi kategori dengan stok sintetis yang sudah ada, perencanaan menu, kebutuhan bahan, produksi terencana dan aktual, browser desktop/mobile, serta batas Kitchen/Facilities. Setelah transfer dan konsumsi bahan, jumlah, riwayat, serta mutasi persediaan Facilities harus tetap tidak berubah; alat/peralatan yang memang milik Facilities tetap dikelola di sana.
- Pemeriksaan HRIS memastikan jabatan yang dibuat melalui API muncul pada snapshot formulir pegawai terbaru, tersimpan sebagai relasi pegawai, dan tidak dapat dibaca atau dipakai tenant lain. Uji ini dijalankan bersama rangkaian SDM dan isolasi tenant.
- Rangkaian yang sama juga lulus pemeriksaan navigasi/tab semua modul, hierarki desktop/mobile, izin role/field/tab, dan pemulihan backup aplikasi pada data sintetis.

Preview Hostinger PR #623 melayani head `10316c6` (commit dokumentasi saja; source implementasi tetap `a1eda86`); halaman publik terbuka di browser. Ini membuktikan build preview dan halaman awal saja. Login serta simpan-baca tiap modul di preview belum diuji pada sesi ini.

Semua tes CI di atas memakai Supabase lokal terisolasi dan data sintetis. VQE serta PTSAS Production tidak diubah. Pemeriksaan baca-saja sebelumnya tetap menunjukkan VQE belum mencatat migrasi Kitchen `20270815000000` dan `20270817000000`; karena itu tidak ada klaim bahwa skema live sudah siap atau sama dengan source. PR #623 masih draft dan belum merged. Register tetap **2/29 lulus pengembangan, 27/29 parsial, 0/29 diterima lembaga** karena kriteria penutupan lintas area dan penerimaan runtime/kelembagaan yang tertulis masih belum semuanya dibuktikan.


## Pengulangan CI pada head dokumentasi `10316c6` — 27 Desember 2026

Setelah pembaruan bukti ini, seluruh workflow pada head PR `10316c64f171d89325236363fcdf08a15f11162e` selesai sukses:

- [Supabase database tests — run 52134482121](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52134482121): build/Firebase guard 147/147 langkah, database/migrasi/API auth/pgTAP 92/92 langkah, serta pemasangan NPM 7/7 langkah.
- [PTSAS migration replay diagnostic — run 52134482149](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52134482149): replay sequence, drift sintetis, dan backup/restore sintetis lulus.
- PR tetap draft dan belum merged. Source aplikasi pada head tersebut tidak berubah dari `a1eda86`; commit `10316c6` hanya memperbarui bukti dokumentasi.

Ini adalah verifikasi otomatis lokal sintetis. Hasil tidak membuktikan login atau simpan-baca setiap modul pada Hostinger, tidak menyamakan ledger VQE dengan source, dan tidak menjadi persetujuan penerimaan lembaga. Tidak ada migrasi database live atau perubahan Production.
