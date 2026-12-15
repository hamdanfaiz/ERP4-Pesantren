# Verifikasi target deployment

Gunakan pemeriksaan baca-saja setelah layanan tersedia. Ganti origin aplikasi dan Supabase sesuai lingkungan yang hendak diperiksa.

```sh
node scripts/verify-deployment-target.mjs \
  --base-url https://app.example.org \
  --expected-supabase-url https://PROJECT_REF.supabase.co
```

Untuk pengembangan lokal, origin HTTP hanya diizinkan pada loopback. Skrip tidak menerima URL dengan kredensial, parameter, atau fragmen dan tidak mencetak nilai konfigurasi. Pemeriksaan membaca `/health/live`, `/health/ready`, dan `/runtime-config.json`. Hasil gagal jika layanan belum siap, target Supabase pada konfigurasi klien berbeda, atau konfigurasi publik memuat indikasi kunci rahasia. Status keluar 0 berarti ketiga pemeriksaan lulus.

Pemeriksaan ini belum membuktikan target koneksi server identik dengan target klien, seluruh izin dan alur simpan-baca benar, atau migrasi dan pemulihan telah lulus. Verifikasi target server secara terpisah melalui konfigurasi lingkungan yang berwenang, jalankan UAT sintetis dan pemeriksaan ledger/katalog, serta ikuti [rencana pemulihan PTSAS](../06_DATABASE/PTSAS_BACKUP_RESTORE_REHEARSAL_2026-12-15.md) sebelum promosi.

Uji penjaga tanpa jaringan dengan `npm run test:deployment-target`.

## Memastikan build yang dilayani

Setelah build, Vite menghasilkan `/build-info.json` dengan sidik sumber runtime dan migrasi. Sidik mengabaikan perbedaan akhir baris Windows/Linux dan tidak membaca berkas `.env`. Hitung sidik dari checkout yang diuji, lalu gunakan opsi tambahan berikut untuk memeriksa hosting.

```sh
node scripts/build-source-fingerprint.mjs
node scripts/verify-deployment-target.mjs --base-url https://app.example.org --expected-supabase-url https://PROJECT_REF.supabase.co --expected-source-sha256 SHA256_DARI_CHECKOUT
```

Pemeriksaan menolak build lama, respons HTML, dan sidik yang berbeda. Sidik sumber versi 2 mencakup `src`, `public`, migrasi, dan konfigurasi build. Lockfile dilaporkan terpisah pada `parts.locks` karena instalasi hosting dapat menulis ulang metadata lockfile. Jalankan `node scripts/build-source-fingerprint.mjs --parts` untuk membandingkan kelompok sidik. CI memeriksa instalasi dari lockfile melalui `npm ci` dan Bun dengan lockfile beku. Sidik tidak membuktikan versi dependensi yang terpasang, konfigurasi rahasia server, data, atau izin. Gunakan `node scripts/build-source-fingerprint.mjs --check` setelah build lokal.
