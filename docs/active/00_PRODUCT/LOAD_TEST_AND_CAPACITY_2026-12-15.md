# Uji beban dan kapasitas — 15 Desember 2026

## Pengukuran lokal 23 Desember 2026

Build commit `49ebf09` diuji dengan `load-test-erp4.mjs --target mock` pada loopback. Beban terdiri dari 75% pembacaan profil dan 25% struktur Data Induk, 1.000 catatan sintetis, serta penundaan backend 20 ms. Setiap tingkat berlangsung sekitar 8 detik, dengan batas 500 permintaan/detik dan 40 HTTP bersamaan.

| Pengguna virtual | Permintaan berhasil | p95 | Puncak RSS Node | Gagal |
|---|---:|---:|---:|---:|
| 50 | 1.862 | 185,1 ms | 252,0 MiB | 0 |
| 250 | 2.449 | 227,3 ms | 287,1 MiB | 0 |
| 1.000 | 2.612 | 217,3 ms | 298,4 MiB | 0 |

Pengguna virtual berbagi satu identitas sintetis. Pengukuran ini mencakup proses Node lokal dan belum mewakili kapasitas hosting, basis data, transaksi tulis, atau jumlah pengguna nyata. Production dan staging tidak diakses.

## Cakupan dan batas

Uji memakai server Node hasil build, autentikasi sintetis, 75% pembacaan profil dan 25% struktur Data Induk. Akun sintetis dibagi di antara pengguna virtual. Uji mock memakai satu identitas, sedangkan uji VQE terbaru memakai lima identitas lokal dan tiga identitas hosting. Tingkat pengguna menunjukkan jumlah klien virtual. Jumlah permintaan yang benar-benar bersamaan dilaporkan terpisah. Uji loopback memakai layanan Supabase tiruan dengan 1.000 struktur dan penundaan 20 ms. Uji VQE hanya membaca melalui API aplikasi dengan satu tenant uji sementara. Tenant dan profil disuspensi dan akun Auth diblokir sesudah uji. Riwayat audit tetap ada. Tidak ada uji beban Production.

## Hasil lokal sintetis

| Pengguna virtual | Maksimum permintaan bersamaan teramati | Permintaan/detik | p95 | Puncak RSS proses server | Gagal |
| --- | --- | --- | --- | --- | --- |
| 50 | 38 | 227,40 | 183,7 ms | 277,1 MiB | 0 |
| 250 | 40 | 296,50 | 226,0 ms | 294,5 MiB | 0 |
| 1.000 | 40 | 304,65 | 220,7 ms | 313,7 MiB | 0 |

Setiap tingkat berlangsung delapan detik dengan waktu pikir 100 ms dan batas laju 500 permintaan/detik. Proses server dipakai ulang antartingkat sehingga pemanasan dan pengumpulan sampah memengaruhi hasil. RSS tidak mencakup generator beban, Supabase tiruan, OS, atau basis data. Uji terpisah dengan batas klien 200 permintaan bersamaan dan penundaan backend 100 ms menghasilkan 52 respons 503 dari 148 permintaan. Pengujian dihentikan saat ambang kegagalan terlampaui. Ini menunjukkan penolakan terukur ketika pembatas baca penuh.

## Hasil VQE

Uji lokal dengan backend VQE memakai tingkat 1, 5, dan 10 pengguna virtual, maksimum dua permintaan/detik dan tiga permintaan bersamaan. Sebanyak 25 permintaan berhasil. RSS proses server lokal mencapai sekitar 80 MiB. Ini uji singkat dengan data sintetis terbatas. Kapasitas RAM server hosting dan Supabase tidak diukur dengan metode ini.

Uji VQE melalui server lokal memakai lima akun sintetis, tingkat 10, 25, dan 50 pengguna virtual, maksimum lima permintaan/detik dan delapan permintaan bersamaan. Masing-masing tingkat menyelesaikan 40 permintaan tanpa gagal. Puncak permintaan bersamaan teramati 6, 4, dan 4. Puncak RSS server lokal 97,9 MiB. p95 berturut-turut 1.011,3 ms, 673,6 ms, dan 744,1 ms.

Untuk uji hosting, target dibatasi ke domain staging utama dan sidik sumber serta target Supabase diverifikasi terlebih dahulu. Build sumber f4acb880 cocok dengan hosting VQE. Uji tiga akun sintetis pada tingkat 3, 5, dan 10 pengguna virtual, maksimum dua permintaan/detik, menyelesaikan 48 permintaan tanpa gagal. Puncak permintaan bersamaan teramati 2. p95 tiap tingkat 921,6 ms, 868,5 ms, dan 1.011,4 ms. RAM hosting belum diukur. Hasil tersebut merupakan pemeriksaan singkat dengan identitas sintetis bersama.

## Menjalankan ulang

Bangun dengan `npm run build`. Contoh lokal tanpa akses jaringan eksternal

```sh
npm run load:erp4 -- --target mock --users 50,250,1000 --seconds 8 --rps 500 --inflight 40 --think-ms 100 --records 1000 --backend-delay-ms 20
```

Untuk VQE, gunakan kredensial server staging melalui berkas lingkungan yang diabaikan Git. Set `ERP4_SUPABASE_TEST_TARGET=staging` dan `ERP4_ALLOW_STAGING_MUTATIONS=true`, lalu jalankan melalui pemuat lingkungan yang disetujui. Skrip membuat dan mengisolasi tenant serta akun sintetis. Gunakan `--identities 5` untuk lima akun lokal. Target `vqe-local` dibatasi 10 permintaan/detik dan 10 akun, `vqe-hosted` dua permintaan/detik dan lima akun. Jangan gunakan kunci Production. Jangan kirim nilai secret dalam laporan.

## Perlindungan dan kapasitas

Pembatas pada `src/server/readConcurrency.ts` membatasi GET dan HEAD API per proses Node. Batas umum adalah dua kali `ERP4_READ_CONCURRENCY_LIMIT`, paling banyak 256. Rute baca berat yang dipilih memiliki batas tersendiri, dengan nilai awal 48 dan rentang konfigurasi 1–256. Ketika penuh, server mengembalikan 503 dengan `Retry-After: 1`. Slot dilepas ketika respons selesai atau koneksi ditutup. Operasi tulis memiliki pembatas terpisah. Pemeriksaan kesehatan tidak dibatasi oleh mekanisme baca. Permintaan yang sudah terputus dapat meninggalkan pekerjaan upstream yang masih berjalan.

Untuk perencanaan produksi, ukur RSS per instans dalam durasi panjang dengan data dan identitas yang representatif. Sediakan ruang untuk OS, proses lain, dan lonjakan. Tambahkan instans sesuai hasil pengukuran dan batas koneksi basis data. Pantau RSS, heap, CPU, jeda event loop, p95/p99, respons 503/5xx, serta koneksi dan latensi basis data. Atur batas koneksi dan laju pada proxy, terapkan batas waktu upstream, serta gunakan pengulangan bertahap pada operasi baca yang aman. Uji tulis, variasi tenant, dan lonjakan nyata masih diperlukan di lingkungan terisolasi. Angka di atas belum menetapkan kapasitas pengguna Production.
Sebagai ilustrasi lokal, puncak 314 MiB dengan cadangan 50% membutuhkan sekitar 471 MiB untuk proses Node pada beban sintetis ini. Tambahkan kebutuhan OS dan proses lain. Angka tersebut belum dapat digunakan untuk menentukan ukuran server produksi.


## Metadata kapasitas PTSAS

Pembacaan katalog PTSAS pada 15 Desember 2026 mencatat ukuran basis data 31.184.563 byte (29,74 MiB). Sebanyak 162 tabel pada schema public dan private memakai sekitar 11,63 MiB termasuk indeks dan TOAST. Tabel terbesar dalam sampel adalah candidates, sekitar 552 KiB. Angka baris dari pg_stat_user_tables merupakan perkiraan statistik.

[SQL baca-saja](../06_DATABASE/PTSAS_CAPACITY_METADATA_READ_ONLY.sql) mengambil ukuran katalog tanpa membaca isi baris aplikasi. Ukuran ini tidak mencakup objek Storage di luar basis data, kapasitas RAM, atau proyeksi beban serentak. Data PTSAS saat ini belum mewakili pesantren besar. Perencanaan kapasitas memerlukan pengujian dengan volume representatif, pemantauan hosting dan basis data, serta pengukuran latensi tulis dan koneksi.

## Uji tulis dan pembatas terbaru

Runtime dengan sidik 91efa829905cf79abb439f53e2f406f84da6cad4d08cc6b0ebea087f5f0b6e7e diuji pada 15 Desember 2026. Empat akun sintetis VQE menjalankan dua gelombang di tiap tingkat. Uji mencatat 28 penyimpanan Gedung dan 28 pembacaan bersamaan, lalu memverifikasi semua ID unik dan membaca ulang 28 data.

| Tulis bersamaan | Puncak HTTP baca dan tulis | p95 tulis | p95 baca | Gagal |
| --- | --- | --- | --- | --- |
| 2 | 4 | 2.198,1 ms | 1.564,5 ms | 0 |
| 4 | 8 | 1.202,5 ms | 959,9 ms | 0 |
| 8 | 16 | 1.505,1 ms | 1.478,4 ms | 0 |

Puncak RSS server Node lokal 92,9 MiB dari dasar 72,1 MiB. Uji tambahan dengan batas satu tulis menerima satu dari delapan permintaan bersamaan dan menolak tujuh dengan 503 dan Retry-After. Baca ulang memastikan permintaan yang ditolak tidak membuat data. Tenant dan profil uji disuspensi, akun Auth diblokir. Jejak audit tetap tersimpan.

Pembatas POST, PUT, PATCH, dan DELETE API berlaku per proses sebelum penguraian JSON. Nilai awal ERP4_WRITE_CONCURRENCY_LIMIT adalah 32 dengan rentang 1–128. Respons SERVER_BUSY berarti permintaan ditolak sebelum masuk ke handler. Untuk kegagalan jaringan atau batas waktu, periksa hasil transaksi sebelum mengulang. Koneksi yang ditutup dapat meninggalkan pekerjaan upstream yang masih berlangsung. Ukur beban lintas proses, durasi tulis, kapasitas basis data, dan pola transaksi lain sebelum menetapkan batas produksi.

Uji mock terbaru dengan 1.000 pengguna virtual dan maksimal 40 HTTP bersamaan mencatat puncak RSS 294,4 MiB dan p95 218,1 ms. Uji jenuh terpisah menolak 53 dari 151 permintaan dengan 503 dan berhenti sesuai ambang. Pengujian ini menggunakan layanan Supabase tiruan. RAM hosting dan basis data belum diukur.

### Hosting staging runtime terbaru

Preview [VQE](https://lightgreen-jay-425688.hostingersite.com/) terverifikasi sehat dan melayani sidik 91efa829905cf79abb439f53e2f406f84da6cad4d08cc6b0ebea087f5f0b6e7e. Uji baca hosting menyelesaikan 24 permintaan pada maksimum dua HTTP bersamaan tanpa gagal. Uji simpan-baca hosting dengan dua akun sintetis memverifikasi empat Gedung dan dua pembacaan. Permintaan dimulai dengan jarak sedikitnya 550 ms dan maksimum dua berjalan bersamaan. Tenant dan profil uji disuspensi, akun Auth diblokir.

Untuk menjalankan smoke test, gunakan lingkungan VQE staging berizin dan jalankan node -r dotenv/config scripts/test-vqe-hosted-write-smoke.mjs. Target hosting ditetapkan pada preview VQE. Pemeriksaan target dan sidik build dilakukan sebelum membuat fixture. Tidak ada pengujian beban pada Production.


### Konfigurasi basis data PTSAS 16 Desember 2026

[SQL metadata koneksi](../06_DATABASE/PTSAS_CONNECTION_CAPACITY_READ_ONLY.sql) mencatat ukuran basis data 29,74 MiB, batas max_connections 60, shared_buffers 224 MiB, work_mem 2,13 MiB, dan maintenance_work_mem 32 MiB. Saat pembacaan terdapat satu koneksi klien aktif dan lima idle. Ini satu cuplikan waktu, mencakup layanan lain yang memakai koneksi. Batas koneksi bukan jumlah pengguna aplikasi yang didukung.

work_mem berlaku per operasi kueri dan dapat dipakai beberapa kali dalam satu kueri. shared_buffers dan effective_cache_size tidak menunjukkan total RAM mesin. Ukuran Storage di luar basis data belum tercakup.

Sebagai ilustrasi dari uji tiruan terbaru, 294,4 MiB × 1,5 menghasilkan sekitar 442 MiB untuk proses Node yang diukur. Rencana awal dapat memakai 1 GiB per proses aplikasi untuk pilot, dengan RAM OS dan layanan lain dihitung terpisah. Ukur ulang pada hosting dengan volume representatif sebelum memilih ukuran final. Jangan memuat Production dengan uji beban tanpa rencana dan izin terpisah. Pantau p95, 503, antrean, RSS, koneksi, dan latensi basis data pada lingkungan uji.


### Simulasi lokal tambahan 16 Desember 2026

Uji mock memakai 500 catatan sintetis, latensi backend 80 ms, batas 700 permintaan per detik dan maksimum 80 HTTP bersamaan. Komposisi 75% profil dan 25% struktur Data Induk. Setiap tingkat berlangsung sekitar delapan detik.

| Pengguna virtual | Puncak HTTP bersamaan | Permintaan berhasil | p95 | Puncak RSS Node |
| --- | --- | --- | --- | --- |
| 50 | 50 | 1.169 | 378,5 ms | 203,1 MiB |
| 500 | 80 | 2.428 | 398,2 ms | 257,6 MiB |
| 2.000 | 80 | 2.472 | 406,3 ms | 265,4 MiB |

Tidak ada kegagalan dalam tiga tingkat ini. Laju teramati sekitar 138–291 permintaan per detik. Pengguna virtual berbagi identitas sintetis. CPU generator dan memori layanan tiruan tidak masuk RSS Node yang dilaporkan. Hasil singkat ini belum membuktikan kapasitas 2.000 pengguna nyata atau 2.000 permintaan serentak. Uji VQE dan hosting tetap menggunakan batas aman tersendiri.

### Uji ulang VQE 16 Desember

Runtime kandidat lokal memakai database VQE dan 10 akun sintetis. Beban baca terdiri dari 75% profil dan 25% struktur Data Induk. Batas 10 permintaan/detik, maksimum 20 HTTP bersamaan, dan 10 detik per tingkat.

| Pengguna virtual | Permintaan berhasil | Puncak HTTP bersamaan | p95 | Puncak RSS Node |
| --- | --- | --- | --- | --- |
| 10 | 92 | 5 | 566,0 ms | 91,7 MiB |
| 50 | 92 | 6 | 583,4 ms | 105,6 MiB |
| 100 | 92 | 6 | 562,4 ms | 93,6 MiB |

Tidak ada kegagalan. Satu tenant dan sepuluh profil sintetis disuspensi, serta akun Auth uji diblokir setelah pengujian. Pengguna virtual berbagi identitas uji. Hasil ini tidak menetapkan batas kapasitas hosting atau Production.
### Uji ulang hosting staging 16 Desember

Build hosting cocok dengan sidik sumber lokal sebelum pengujian. Lima identitas sintetis dipakai bersama oleh 3, 10, dan 20 pengguna virtual. Batas dua permintaan per detik dan lima HTTP bersamaan. Sebanyak 60/60 permintaan berhasil. Puncak HTTP bersamaan teramati masing-masing 2, 3, dan 3. p95 masing-masing 892,5 ms, 970,3 ms, dan 1.588,1 ms. RSS hosting tidak tersedia. Pengguna uji diisolasi sesudah pengujian.

Latensi pada tingkat terakhir perlu diperiksa pada pengujian lebih panjang dengan variasi data. Pengujian singkat ini tidak menetapkan kapasitas hosting pada beban besar.

### Gelombang baca dengan sesi berbeda — 16 Desember 2026

Runtime lokal terhubung ke VQE dengan 10 akun sintetis berbeda. Setiap gelombang
mengirim satu permintaan per akun secara serentak dari klien, tiga gelombang per
tingkat. Beban mencampur profil dan struktur Data Induk.

| Sesi | Puncak HTTP klien | Berhasil | p95 | p99 |
| --- | --- | --- | --- | --- |
| 2 | 2 | 6/6 | 959,5 ms | 959,5 ms |
| 5 | 5 | 15/15 | 757,5 ms | 757,5 ms |
| 10 | 10 | 30/30 | 784,1 ms | 839,2 ms |

RSS Node lokal naik dari 73,3 menjadi puncak teramati 90,3 MiB, dengan heap
puncak 22,4 MiB. Sampel diambil berkala sehingga lonjakan sangat singkat dapat
terlewat. Puncak klien mencakup waktu jaringan dan tidak membuktikan semua
handler berjalan bersamaan. Pengukuran tidak mencakup RAM Supabase atau hosting.

Dengan batas baca berat satu, gelombang sepuluh permintaan menerima satu respons
200 dan sembilan respons 503 dengan Retry-After. Pembacaan berikutnya kembali 200.
Satu tenant dan sepuluh akun sintetis diisolasi setelah uji. Ulangi melalui
`scripts/load-test-vqe-read-bursts.mjs` memakai konfigurasi VQE yang diabaikan Git,
`ERP4_SUPABASE_TEST_TARGET=staging`, dan `ERP4_ALLOW_STAGING_MUTATIONS=true`.
Build harus cocok dengan sumber. Pengujian ini tidak menerima target Production.

### Uji lintas tenant VQE, 16 Desember

Runtime lokal memakai lima tenant sintetis, masing-masing dua akun. Uji
menyimpan sepuluh gedung melalui API lalu membaca ulang dengan sepuluh sesi
sebelum dan sesudah gelombang baca. ID bisnis dapat berulang antar-tenant.
Pemeriksaan membandingkan ID dan nama dalam cakupan tenant masing-masing.
Percobaan pertama gagal karena pemeriksaan uji keliru mengharuskan ID unik
secara global. Pemeriksaan diperbaiki dan pengulangan berikut lulus.

| Sesi serentak | Respons berhasil | p95 |
| --- | --- | --- |
| 2 | 6/6 | 531,1 ms |
| 5 | 15/15 | 741,2 ms |
| 10 | 30/30 | 924,1 ms |

RSS Node lokal naik dari 72,8 ke 93,0 MiB dan heap puncak 25,0 MiB.
Pengujian tidak mengukur RAM hosting atau Supabase. Pada kedua percobaan,
fixture diisolasi dengan menangguhkan tenant dan profil serta memblokir akun
Auth. Jejak audit tetap tersimpan.

Uji ulang tersedia melalui scripts/load-test-vqe-multitenant.mjs dengan
konfigurasi VQE lokal yang diabaikan Git, ERP4_SUPABASE_TEST_TARGET=staging,
dan ERP4_ALLOW_STAGING_MUTATIONS=true. Build harus cocok dengan sumber.


### Uji volume struktur 10.000 catatan — 16 Desember 2026

Uji lokal memakai backend tiruan dengan 10.000 struktur sintetis, latensi
backend 20 ms, batas 20 permintaan/detik dan maksimum 10 HTTP bersamaan.
Profil menyumbang sekitar 75% permintaan dan struktur Data Induk 25%.
Masing-masing tingkat berlangsung sekitar lima detik. Identitas sintetis
dibagi oleh pengguna virtual.

| Pengguna virtual | Berhasil | Puncak HTTP | p95 | Puncak RSS Node |
| --- | --- | --- | --- | --- |
| 50 | 82/82 | 6 | 521,0 ms | 174,9 MiB |
| 200 | 84/84 | 6 | 556,4 ms | 259,1 MiB |

Puncak RSS mencakup proses Node lokal saja dan dapat dipengaruhi pemakaian
memori dari tingkat sebelumnya. Laju aktual 14,6–16,3 permintaan/detik.
Hasil ini belum mengukur RAM Supabase atau kapasitas pengguna nyata.

Pembacaan struktur dibatasi 10.000 catatan per permintaan dan mengembalikan
HTTP 413 jika batas terlampaui. Pengujian unit memeriksa batas 0, 1.000,
10.000, dan 10.001 catatan. Urutan tambahan berdasarkan ID menjaga urutan
tetap konsisten untuk nama yang sama saat mengambil halaman. Perubahan data
di tengah pembacaan dengan offset masih dapat memengaruhi hasil.


### Verifikasi hosting build a4196d0 — 16 Desember 2026

Dashboard Hostinger menampilkan commit a4196d0 sebagai deployment staging
aktif. Pemeriksaan GET untuk health, konfigurasi publik, target VQE, dan
sidik sumber build lulus. Dua akun sintetis menjalankan 15/15 pembacaan pada
tingkat 1, 3, dan 5 pengguna virtual, dengan batas satu permintaan per detik.
p95 masing-masing 550,1 ms, 539,1 ms, dan 546,7 ms. Puncak HTTP satu
permintaan, sehingga uji ini belum mengukur lima permintaan serentak.
Tenant dan profil disuspensi, serta akun Auth uji diblokir. RSS hosting tidak
tersedia. UAT Data Induk dan hak akses pada VQE lulus 1/1.
