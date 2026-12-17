# Rencana pencadangan dan uji pemulihan PTSAS

## Temuan 15 Desember 2026

Dashboard PTSAS menampilkan paket Free dan pemberitahuan bahwa pencadangan terjadwal tidak tersedia. Belum ada bukti cadangan manual yang dapat dipulihkan. Daftar cabang PTSAS hanya memuat cabang utama. Tidak ada pemulihan, perubahan skema, atau peningkatan paket yang dilakukan.

Menurut [dokumentasi pencadangan Supabase](https://supabase.com/docs/guides/platform/backups), objek Storage memerlukan pencadangan terpisah. [Panduan pemulihan melalui CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) menjelaskan pemindahan skema, data, riwayat migrasi, dan konfigurasi yang perlu disiapkan kembali.

## Urutan untuk lingkungan terisolasi

1. Catat persetujuan lokasi pemulihan, biaya, pemilik akses, waktu pemulihan, serta target kehilangan data yang dapat diterima. Jangan membuat cabang atau proyek berbayar tanpa persetujuan.
2. Gunakan prosedur pencadangan logis resmi Supabase dengan koneksi PTSAS yang berizin baca. Simpan skema, data, peran yang diperlukan, dan riwayat `supabase_migrations` di penyimpanan terenkripsi dengan akses terbatas. Jangan masukkan berkas, URL koneksi, atau kunci ke Git dan log. Pastikan objek Storage dan konfigurasi Auth, kunci, fungsi, serta pengaturan layanan dicadangkan melalui prosedur terpisah yang sesuai.
3. Catat waktu pencadangan, versi PostgreSQL dan CLI, ukuran, checksum, serta hasil pemeriksaan berkas. Checksum membuktikan integritas berkas. Bukti pemulihan memerlukan proses restore yang berhasil.
4. Pulihkan ke proyek terisolasi yang telah disetujui. Tinjau trigger, webhook, cron, pengiriman email, dan koneksi eksternal sebelum mengaktifkannya agar salinan tidak menjalankan efek samping ke layanan nyata. Ikuti prosedur resmi untuk skema terkelola dan kunci enkripsi bila digunakan.
5. Bandingkan katalog, kebijakan RLS, fungsi dan tanda tangannya, ledger migrasi, jumlah baris agregat, serta relasi penting dengan sumber. Uji login, akses lintas tenant, simpan-baca, dan akses objek privat pada salinan.
6. Jalankan [preflight agregat](RESTORED_PTSAS_BACKFILL_PREFLIGHT_READ_ONLY.sql) setelah prasyaratnya tersedia. Tinjau [triase migrasi](PTSAS_PRODUCTION_PENDING_MIGRATION_TRIAGE_2026-12-14.md) dan [perbandingan katalog](PTSAS_VQE_CATALOG_COMPARISON_2026-12-15.md). Uji urutan migrasi pada salinan, termasuk 49 versi yang berada di bawah batas ledger.
7. Catat hasil pemulihan dan migrasi, durasi, selisih katalog, kegagalan, serta prosedur pemulihan kembali. Promosi Production menunggu bukti uji salinan dan hasil UAT staging. Terapkan hanya rencana yang telah ditinjau.

## Status

Pemeriksaan dashboard telah dilakukan. Pencadangan dan uji pemulihan belum dilakukan karena belum ada lingkungan pemulihan yang disetujui dan bukti akses koneksi pencadangan yang tervalidasi. Tidak ada perubahan pada PTSAS dalam pemeriksaan ini.

## Simulasi tambahan tanpa data Production

Workflow `ptsas-replay-diagnostic.yml` membangun basis sintetis dari 100 versi ledger PTSAS yang dicatat pada 15 Desember, lalu mencoba 77 versi yang belum tercatat. Skrip hanya menerima koneksi loopback Supabase lokal dengan izin eksplisit. Simulasi menjalankan file SQL melalui `psql` dan mencatat versi secara berurutan. Hasil dapat berbeda dari perilaku CLI dan DDL aktual PTSAS.

Laporan mencatat versi kegagalan pertama bila basis sintetis atau migrasi tertunda tidak dapat dijalankan. Hasil `replayed` juga belum membuktikan pemulihan data Production. Laporan tersedia pada ringkasan dan artefak workflow.

Simulasi awal berhasil membangun 100 versi dan menjalankan 73 dari 77 versi tertunda. Migrasi `20270412000000` berhenti karena fragmen penjaga `manage_ga_inventory_item` tidak ditemukan. Versi lama `20261222000000` yang belum tercatat dapat menimpa pembungkus penomoran yang sudah dipasang oleh `20270222000000`. Eksperimen lokal memulihkan fungsi legacy dan pembungkus dari source sebelum mencoba kembali. Eksperimen ini hanya untuk diagnosis dan memerlukan pembuktian pada salinan PTSAS sebelum dipakai sebagai rencana pemulihan.

Eksperimen lanjutan memulihkan rantai fungsi Marketplace yang juga tertimpa. Setelah dua pemulihan lokal tersebut, 77 versi dapat dijalankan. Workflow membandingkan sidik katalog hasil eksperimen dengan replay source bersih untuk menemukan perbedaan fungsi, izin, tabel, indeks, kebijakan, dan objek lain. Data serta konfigurasi PTSAS aktual tetap belum diuji melalui pemulihan.

### Hasil perbandingan katalog

Pada [workflow 49459620914](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49459620914), eksperimen juga memulihkan rantai fungsi pemasok koperasi, aset wakaf, dan donasi. Setelah itu seluruh 77 versi berhasil dijalankan pada basis sintetis. Perbandingan katalog `public` dengan replay source bersih menemukan 17 perbedaan posisi kolom dan tidak menemukan objek tambahan atau hilang. Sidik definisi kolom, fungsi, izin fungsi dan relasi, indeks, batasan, kebijakan, pemicu, tampilan, serta enum yang diperiksa cocok.

Perbedaan posisi terdapat pada `candidates`, `hris_employees`, dan `library_books`. Urutan kolom dapat memengaruhi pembacaan posisi dan penggunaan `SELECT *`. Pencarian statis pada migrasi tidak menemukan penyisipan ke ketiga tabel tanpa daftar kolom, `SELECT *` langsung dari tabel tersebut, atau pengembalian `SETOF` tabel tersebut. Pemeriksaan ini belum mencakup seluruh konsumen eksternal. Uji kompatibilitas konsumen tetap diperlukan pada salinan PTSAS.

Pemulihan rantai fungsi adalah eksperimen lokal. Urutan tanpa pemulihan masih gagal dan tidak boleh dijalankan di Production. Perbandingan sidik katalog tidak membuktikan isi data, konfigurasi layanan, efektivitas izin, atau kemampuan memulihkan cadangan.

[Perbandingan rantai fungsi PTSAS](PTSAS_FUNCTION_CHAIN_COMPARISON_2026-12-15.md) mencatat perbedaan definisi aktual terhadap replay bersih. Gunakan temuan tersebut untuk meninjau urutan pada salinan hasil pemulihan.

## Simulasi skema aktual tambahan

[Simulasi skema publik aktual](PTSAS_SCHEMA_ONLY_REHEARSAL_2026-12-15.md) berhasil memulihkan DDL publik ke PostgreSQL lokal tanpa baris aplikasi. Setelah bridge diagnostik, 77 SQL berjalan dan sidik katalog cocok dengan VQE setelah normalisasi akhir baris, kecuali 65 posisi kolom. Bukti pemulihan data dan kompatibilitas layanan tetap diperlukan.

### Pemeriksaan pemulihan lokal lanjutan

Workflow mencadangkan basis Supabase sintetis pada runner Linux yang terisolasi. Percobaan pemulihan dengan role postgres gagal karena pembatasan parameter PostgreSQL. Pengujian berikutnya membatasi arsip pada schema aplikasi `public`, `auth`, dan `supabase_migrations`. Schema layanan terkelola seperti realtime dan Storage memerlukan prosedur terpisah. Sidik relasi, ledger, RLS, kebijakan, pemilik dan grant tabel publik dibandingkan sesudah pemulihan tanpa memulihkan kepemilikan objek Auth. Ini hanya pengujian mekanisme lokal. Bukti backup dan restore data PTSAS aktual tetap diperlukan sebelum promosi.

### Cakupan pemulihan sintetis terbaru

Skrip `scripts/test-synthetic-backup-restore.sh` mengarsipkan schema public, private, auth dan supabase_migrations di runner Linux lokal yang terisolasi. Default ACL Auth yang dikelola Supabase dilewati saat pemulihan karena tidak dapat diubah oleh role postgres. Grant objek aplikasi tetap dipulihkan dan dibandingkan, bersama pemilik objek, definisi fungsi, RLS, kebijakan, ledger dan relasi sintetis. Storage dan layanan terkelola lain memerlukan verifikasi terpisah. Hasil uji berikutnya diperlukan untuk membuktikan perubahan skrip ini. Prosedur ini tidak memulihkan Production.

[CI head ebe7b71](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49506403992) meluluskan uji pemulihan satu tabel sintetis. Diagnostik arsip dengan cakupan aplikasi belum lulus karena format nama berkas sementara pada kontainer. Format tersebut telah diperbaiki dan menunggu pemeriksaan CI.

Percobaan berikutnya juga menemukan default ACL supabase_admin pada schema public. Skrip kini mengecualikan default ACL peran terkelola ketika memulihkan arsip lokal. Default ACL postgres pada schema aplikasi dan grant objek dibandingkan. Pemulihan default ACL terkelola dan konfigurasi layanan tetap memerlukan verifikasi tersendiri pada proses pemulihan penuh.

[Diagnostik head 6cc4c6d](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49510038837) meluluskan pemulihan arsip sintetis dengan cakupan aplikasi. Enam default ACL peran terkelola dilewati karena batas izin. Grant objek, default ACL postgres pada schema aplikasi, relasi sintetis, ledger, RLS, kebijakan, pemilik tabel dan definisi fungsi dibandingkan. Skema layanan terkelola dan cadangan Production aktual tetap memerlukan pengujian terpisah.


## Pemeriksaan ulang dan manifest latihan

Pembacaan metadata PTSAS pada 15 Desember 2026 kembali menemukan 100 versi ledger dengan nama dan sidik SQL kanonis yang sama seperti snapshot. Dari 100 versi itu, 96 cocok dengan source, tiga tanpa metadata lengkap, dan satu memiliki SQL berbeda sesuai catatan sebelumnya. Sidik 12 kelompok katalog juga cocok dengan snapshot. Pemeriksaan ini tidak membaca baris data aplikasi.

Manifest [latihan cutover](../../../scripts/fixtures/ptsas-cutover-rehearsal-2026-12-15.json) mengikat 178 berkas migrasi, urutan 78 versi tertunda, 49 versi pada atau sebelum batas ledger, empat pengecualian metadata SQL historis, serta input diagnostik dan preflight. Jalankan pemeriksaan lokal dari akar repo.

`node scripts/plan-ptsas-cutover-rehearsal.mjs --check`

`node scripts/test-ptsas-cutover-rehearsal.mjs`

Jika sumber berubah, pemeriksaan akan gagal sampai perubahan ditinjau dan manifest dibuat ulang secara sengaja. Perintah `--emit` hanya menulis manifest ke keluaran standar. Manifest tidak menjalankan migrasi dan tidak memberikan izin promosi. Latihan SQL memakai bridge diagnostik khusus lokal. Pemulihan cadangan data, pemeriksaan data yang bergantung pada isi, peninjauan bridge, dan persetujuan perubahan Production masih diperlukan.

## Kandidat SQL bridge diagnostik

Generator [kandidat bridge](../../../scripts/lib/ptsas-bridge-candidates.mjs) menghasilkan SQL yang sama dengan eksperimen replay sebelumnya. Uji lokal membandingkan ketiga hasil SQL dengan source diagnostik sebelum pemisahan.

Jalankan dari akar repo untuk meninjau satu kandidat, misalnya node scripts/lib/ptsas-bridge-candidates.mjs --emit ga. Pilihan lainnya marketplace dan remaining. Generator hanya mencetak SQL dan tidak membuka koneksi basis data.

Urutan eksperimen lokal memulihkan GA setelah kegagalan yang diharapkan pada 20270412000000. Marketplace dipulihkan jika percobaan ulang menemukan ketidaksesuaian yang diharapkan. Rantai sisanya diperiksa setelah semua versi tertunda berhasil. Pemeriksaan kondisi ada di [diagnostik replay](../../../scripts/diagnose-ptsas-migration-replay.mjs).

Kandidat memerlukan peninjauan definisi, hak akses, kondisi awal, dan uji pada salinan aktual. SQL ini belum disetujui sebagai skrip deployment Production. Jangan menjalankannya langsung pada PTSAS.

### Arsip sintetis terenkripsi

Uji CI membuat kunci acak sementara untuk data sintetis, mengenkripsi keluaran pg_dump dengan AES-256-GCM, memverifikasi integritas sebelum dekripsi, lalu memulihkan ke basis lokal terisolasi. [Uji arsip](../../../scripts/test-encrypted-archive.mjs) juga memeriksa penolakan kunci salah, arsip rusak, dan penimpaan berkas.

Format dan penyimpanan kunci sementara ini khusus uji sintetis. Pemulihan data aktual memerlukan izin, pengelolaan kunci terpisah yang disetujui, koneksi pencadangan yang aman, serta prosedur Auth dan Storage. Tidak ada cadangan data PTSAS yang dibuat oleh uji ini.


## Pemeriksaan dashboard ulang 16 Desember 2026

Dashboard PTSAS menampilkan Free Plan does not include project backups. Tidak ada cadangan terjadwal yang dapat dibuktikan dari tampilan ini. Cadangan eksternal yang mungkin dimiliki tim belum diperiksa. Tidak ada perubahan paket, pemulihan, atau perubahan Production.

Uji CI terbaru menjalankan arsip sintetis terenkripsi dan pemulihan lokal terisolasi. Hasilnya membuktikan mekanisme uji pada data sintetis. Untuk data PTSAS aktual masih diperlukan otorisasi pencadangan data sensitif, koneksi baca yang aman, pengelolaan kunci terpisah, dan tempat pemulihan terisolasi yang disetujui. Cakupan Storage dan konfigurasi layanan memerlukan prosedur tersendiri.

[Audit katalog keamanan](PTSAS_SECURITY_ADVISORS_2026-12-16.md) mencatat pemeriksaan ulang fungsi, RLS, dan indeks. Peringatan keamanan dan urutan migrasi harus dinilai kembali sebelum perubahan Production.

## Latihan PostgreSQL 17 di Windows, 16 Desember

Skrip `scripts/test-windows-postgres-restore.mjs` telah lulus pada PostgreSQL 17.12 Windows. Skrip membuat klaster sementara di loopback, memasukkan data sintetis, membuat arsip terenkripsi, memverifikasi dan memulihkannya ke database terpisah. Jumlah baris, relasi, RLS, dan policy dibandingkan. Kunci uji hanya berada di memori. Klaster dihentikan dan folder sementara dibersihkan setelah uji.

Untuk mengulang, arahkan `ERP4_SYNTH_PG_BIN` ke direktori bin PostgreSQL 17 tepercaya dan jalankan `node scripts/test-windows-postgres-restore.mjs`. Biner Windows yang digunakan berasal dari [EDB](https://www.enterprisedb.com/download-postgresql-binaries), dengan SHA-256 arsip `a8cc32b7b87f849fe02f53a07a08f5f3fea1941bd607d347f1454e0502806a08` sesuai checksum penerbit. Latihan ini memakai data sintetis saja dan belum membuktikan pemulihan PTSAS aktual.

## Uji migrasi dengan data sintetis

`scripts/test-ptsas-data-migrations.mjs` menjalankan SQL sumber penempatan kamar
dan katalog Surah pada database lokal baru yang dibuat khusus untuk pengujian.
Fixture mencakup dua tenant dengan kode kamar yang sama, penempatan tanpa kamar,
riwayat yang sudah ada, serta nama Surah lama yang cocok dan tidak cocok.
Pengujian memeriksa idempotensi snapshot, pemisahan nama antar-tenant, katalog
114 Surah, pembatasan akses, normalisasi, dan penolakan rentang atau referensi
yang tidak valid. Baris lama dengan rentang tidak valid tetap memerlukan
pemeriksaan agregat sebelum promosi.

CI menjalankannya terhadap Supabase lokal setelah memeriksa alamat loopback.
Untuk menjalankan secara lokal, gunakan `ERP4_SYNTHETIC_MIGRATIONS_LOCAL_ONLY=true`
dan `ERP4_SYNTHETIC_MIGRATION_DB_URL` dari Supabase CLI lokal, lalu jalankan
`npm run test:ptsas-data-migrations`. `psql` harus tersedia pada PATH atau melalui
`ERP4_SYNTH_PG_BIN`. Skrip membuat dan menghapus hanya database uji acak.
Skema fixture diperkecil sehingga hasil ini belum membuktikan kompatibilitas
seluruh data dan layanan PTSAS.


## Pemeriksaan hosting dan cadangan ulang 16 Desember 2026

Preview staging Hostinger menampilkan commit a4196d0 dan sidik sumber
cocok dengan checkout. Health dan konfigurasi publik mengarah ke VQE.
Domain Production yang dikelola tim merespons health/live dan health/ready
serta konfigurasi publik menunjuk PTSAS. Endpoint build-info tidak
mengembalikan JSON, sehingga kesesuaian build Production belum terbukti.

Dashboard PTSAS tetap menampilkan Free Plan does not include project
backups. Banner juga menampilkan jadwal pemeliharaan 16 Desember pukul
03.00–07.00 menurut tampilan dashboard. Cadangan eksternal aktual dan
uji pemulihannya belum dibuktikan. Tidak ada perubahan database Production.

## Hasil pemulihan snapshot PTSAS aktual, 16 Desember 2026

Dengan persetujuan pengguna, snapshot logis skema aplikasi, Auth, Storage,
dan ledger migrasi dienkripsi dan disimpan di lokasi lokal dengan akses terbatas.
Kunci dilindungi secara terpisah oleh Windows DPAPI. Tidak ada arsip, kunci,
atau data baris yang disimpan di repo. Storage memiliki empat bucket dan nol
objek pada waktu pemeriksaan. Konfigurasi layanan, rahasia platform, dan Vault
memerlukan prosedur pemulihan tersendiri.

Pemulihan ke PostgreSQL lokal terisolasi membuktikan kesamaan hash data
200 tabel serta definisi kolom, relasi, fungsi, kebijakan, indeks, pemicu,
dan grant. Dump logis mengubah posisi fisik 69 kolom tanpa mengubah definisinya.
Peran lokal dibuat tanpa login. Pengaturan ACL skema dan default yang tidak
ikut dump dipulihkan dari katalog sumber pada salinan lokal.

Latihan 78 migrasi dan tiga bridge lulus pada salinan tersebut. Ledger hasil
berisi 178 versi. Seluruh 191 tabel public menggunakan RLS dan FORCE RLS.
Definisi katalog hasil cocok dengan VQE selain posisi fisik kolom. Tiga
constraint anggaran yang ditambahkan sebagai NOT VALID berhasil divalidasi
pada salinan. Uji transaksi atomik juga berhasil di salinan lokal.
Tidak ada penulisan ke Production selama latihan.

Sebelum promosi, periksa kembali perubahan data dan katalog sejak snapshot,
kesehatan layanan, kompatibilitas aplikasi yang sedang berjalan, serta
prosedur pemulihan. Hentikan promosi bila prasyarat berubah.