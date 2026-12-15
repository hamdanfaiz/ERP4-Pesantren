# Uji beban dan kapasitas — 15 Desember 2026

## Cakupan dan batas

Uji memakai server Node hasil build, autentikasi sintetis, 75% pembacaan profil dan 25% struktur Data Induk. Akun sintetis dibagi di antara pengguna virtual. Uji mock memakai satu identitas, sedangkan uji VQE terbaru memakai lima identitas lokal dan tiga identitas hosting. Tingkat pengguna menunjukkan jumlah klien virtual. Jumlah permintaan yang benar-benar bersamaan dilaporkan terpisah. Uji loopback memakai layanan Supabase tiruan dengan 1.000 struktur dan penundaan 20 ms. Uji VQE hanya membaca melalui API aplikasi dengan satu tenant uji sementara. Tenant dan profil disuspensi dan akun Auth diblokir sesudah uji. Riwayat audit tetap ada. Tidak ada uji beban Production.

## Hasil lokal sintetis

| Pengguna virtual | Maksimum permintaan bersamaan teramati | Permintaan/detik | p95 | Puncak RSS proses server | Gagal |
| --- | --- | --- | --- | --- | --- |
| 50 | 40 | 234,49 | 174,1 ms | 266,0 MiB | 0 |
| 250 | 40 | 286,47 | 232,9 ms | 277,3 MiB | 0 |
| 1.000 | 40 | 291,56 | 237,5 ms | 301,6 MiB | 0 |

Setiap tingkat berlangsung delapan detik dengan waktu pikir 100 ms dan batas laju 500 permintaan/detik. Proses server dipakai ulang antartingkat sehingga pemanasan dan pengumpulan sampah memengaruhi hasil. RSS tidak mencakup generator beban, Supabase tiruan, OS, atau basis data. Uji terpisah dengan batas klien 100 permintaan bersamaan menghasilkan lima respons 503 pada tingkat 250 pengguna dan dihentikan sebelum tingkat 1.000. Ini menunjukkan respons penolakan saat pembatas baca penuh.

## Hasil VQE

Uji lokal dengan backend VQE memakai tingkat 1, 5, dan 10 pengguna virtual, maksimum dua permintaan/detik dan tiga permintaan bersamaan. Sebanyak 25 permintaan berhasil. RSS proses server lokal mencapai sekitar 80 MiB. Ini uji singkat dengan data sintetis terbatas. Kapasitas RAM server hosting dan Supabase tidak diukur dengan metode ini.

Uji VQE melalui server lokal memakai lima akun sintetis, tingkat 10, 25, dan 50 pengguna virtual, maksimum lima permintaan/detik dan delapan permintaan bersamaan. Masing-masing tingkat menyelesaikan 40 permintaan tanpa gagal. Puncak permintaan bersamaan teramati 4, 3, dan 4. Puncak RSS server lokal 91,8 MiB. p95 berturut-turut 727,3 ms, 603,0 ms, dan 656,1 ms.

Untuk uji hosting, target dibatasi ke domain staging utama dan sidik sumber serta target Supabase diverifikasi terlebih dahulu. Build sumber f4acb880 cocok dengan hosting VQE. Uji tiga akun sintetis pada tingkat 3, 5, dan 10 pengguna virtual, maksimum dua permintaan/detik, menyelesaikan 48 permintaan tanpa gagal. Puncak permintaan bersamaan teramati 2. p95 tiap tingkat 921,6 ms, 868,5 ms, dan 1.011,4 ms. RAM hosting belum diukur. Hasil tersebut merupakan pemeriksaan singkat dengan identitas sintetis bersama.

## Menjalankan ulang

Bangun dengan `npm run build`. Contoh lokal tanpa akses jaringan eksternal

```sh
npm run load:erp4 -- --target mock --users 50,250,1000 --seconds 8 --rps 500 --inflight 40 --think-ms 100 --records 1000 --backend-delay-ms 20
```

Untuk VQE, gunakan kredensial server staging melalui berkas lingkungan yang diabaikan Git. Set `ERP4_SUPABASE_TEST_TARGET=staging` dan `ERP4_ALLOW_STAGING_MUTATIONS=true`, lalu jalankan melalui pemuat lingkungan yang disetujui. Skrip membuat dan mengisolasi tenant serta akun sintetis. Gunakan `--identities 5` untuk lima akun lokal. Target `vqe-local` dibatasi 10 permintaan/detik dan 10 akun, `vqe-hosted` dua permintaan/detik dan lima akun. Jangan gunakan kunci Production. Jangan kirim nilai secret dalam laporan.

## Perlindungan dan kapasitas

Pembatas pada `src/server/readConcurrency.ts` membatasi permintaan GET berat yang dipilih di satu proses Node. Nilai awal 48 dapat diatur melalui `ERP4_READ_CONCURRENCY_LIMIT` dalam rentang 1–256. Ketika penuh, server mengembalikan 503 dengan `Retry-After: 1`. Slot dilepas ketika respons selesai atau koneksi ditutup. Operasi tulis dan pemeriksaan kesehatan tidak dibatasi oleh mekanisme ini. Permintaan yang sudah terputus dapat meninggalkan pekerjaan upstream yang masih berjalan.

Untuk perencanaan produksi, ukur RSS per instans dalam durasi panjang dengan data dan identitas yang representatif. Sediakan ruang untuk OS, proses lain, dan lonjakan. Tambahkan instans sesuai hasil pengukuran dan batas koneksi basis data. Pantau RSS, heap, CPU, jeda event loop, p95/p99, respons 503/5xx, serta koneksi dan latensi basis data. Atur batas koneksi dan laju pada proxy, terapkan batas waktu upstream, serta gunakan pengulangan bertahap pada operasi baca yang aman. Uji tulis, variasi tenant, dan lonjakan nyata masih diperlukan di lingkungan terisolasi. Angka di atas belum menetapkan kapasitas pengguna Production.
Sebagai ilustrasi lokal, puncak 302 MiB dengan cadangan 50% membutuhkan sekitar 453 MiB untuk proses Node pada beban sintetis ini. Tambahkan kebutuhan OS dan proses lain. Angka tersebut belum dapat digunakan untuk menentukan ukuran server produksi.
