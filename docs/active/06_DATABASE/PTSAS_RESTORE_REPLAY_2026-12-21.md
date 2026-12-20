# Pemulihan dan latihan migrasi PTSAS

## Pembaruan laporan aset tetap

Pada salinan terisolasi dari cadangan yang sama, 104 migrasi berhasil dijalankan
berurutan hingga ledger berisi 282 versi. Uji siklus akuntansi lulus, termasuk
perolehan, penyusutan, pelepasan, pembalikan, dan isolasi laporan aset.
VQE menerapkan migrasi `20270729000000` dan pemeriksaan sesudahnya tidak
menemukan versi tertunda. PTSAS Production tetap belum diubah.

## Bukti latihan

Inventaris baca-saja PTSAS menunjukkan 178 versi. Sumber pada commit
`b098be09bc300488ece44b2b47b373eb4c48aa80` memuat 281 migrasi.
Semua versi PTSAS ditemukan di sumber. Tiga versi tidak memiliki nama di
ledger. Sebanyak 103 migrasi yang belum tercatat berada setelah versi tertinggi
PTSAS, `20270416000000`. VQE mencatat 281 versi yang sama.

Cadangan logis baru mencakup skema aplikasi, Auth, metadata Storage dan ledger.
Arsip dienkripsi dan disimpan di lokasi lokal terbatas, dengan kunci dilindungi
Windows DPAPI. Storage memiliki empat bucket dan nol objek pada pemeriksaan
ini. Konfigurasi layanan dan rahasia platform memerlukan pemulihan tersendiri.
Arsip, kunci dan baris data tidak disimpan di repositori.

Pemulihan ke PostgreSQL 17 lokal terisolasi memverifikasi hash data 229 tabel,
definisi kolom, relasi, constraint, fungsi, kebijakan dan peran. Posisi fisik
70 kolom berubah akibat dump logis. Definisi kolom tetap cocok.

Pada salinan tersebut, 103 migrasi dijalankan berurutan dengan SQL berakhir
baris LF. Ledger hasil berisi 281 versi. Seluruh 269 tabel `public`
mengaktifkan dan memaksa RLS. Tiga constraint bertanda NOT VALID berhasil
divalidasi pada salinan dalam transaksi yang dibatalkan. Status aslinya tetap
dipertahankan saat membandingkan katalog.

Latihan tambahan menjalankan 913 pernyataan dari 103 migrasi dalam satu
transaksi lokal. Pembungkus BEGIN dan COMMIT per berkas diganti dengan satu
transaksi luar. Pemeriksaan katalog, data asli, dan constraint dilakukan sebelum
commit lokal. SHA-256 gabungan SQL berurutan setelah normalisasi LF ialah
`4a4cc4512cd9d59e874a0f92a288aeab3a4e18f8c1fb0cb7edccf3804c1cdd06`.

Katalog hasil cocok dengan VQE untuk relasi, definisi kolom, constraint,
indeks, enum, fungsi, pemicu, kebijakan dan hak akses relasi serta fungsi.
Sidik definisi fungsi menormalkan CRLF menjadi LF. Posisi fisik kolom berbeda
dan tidak dipakai sebagai bukti kesetaraan definisi.

## Dampak pada salinan

Hash baris berubah pada tabel yang memperoleh kolom baru. Pemeriksaan hash
per kolom asli pada penempatan izin, calon santri, pengumuman, tagihan dan
buku kas tidak menemukan perubahan nilai asli atau penghapusan baris.
Satu seri penomoran dan satu bucket ditambahkan. Ledger migrasi bertambah
103 baris. Tabel lain mempertahankan hash data pada pemeriksaan ini.

Latihan per migrasi dan latihan transaksi tunggal berhasil pada salinan.
Latihan ini belum membuktikan durasi penguncian, pemulihan layanan, atau
kompatibilitas versi aplikasi yang sedang melayani Production. Tidak ada
perubahan pada PTSAS.

Latihan mempertahankan seluruh tanda tangan fungsi yang ada dan menambahkan
213 tanda tangan. Perubahan perilaku fungsi tetap perlu diperiksa terhadap
versi aplikasi yang melayani pengguna.

Pemeriksaan baca-saja setelah latihan membandingkan kembali hash data dan
katalog PTSAS dengan snapshot. Keduanya cocok saat pemeriksaan. Uji API Asrama
di VQE juga memeriksa sumber rekap kamar dan isolasi antar-tenant dengan
fixture sintetis yang dibersihkan oleh penguji.

## Pemeriksaan ulang sebelum promosi

1. Ambil ledger PTSAS melalui akses baca-saja dengan kueri berikut dan simpan
   hasil JSON secara lokal sesuai kebijakan organisasi.

   ```sql
   SELECT jsonb_agg(jsonb_build_object('version', version, 'name', name)
                    ORDER BY version)
   FROM supabase_migrations.schema_migrations;
   ```

2. Jalankan `node scripts/compare-ptsas-migration-inventory.mjs ledger.json`.
   Skrip hanya membaca berkas. Tinjau versi hilang, nama berbeda, nama kosong
   dan migrasi yang mendahului batas tertinggi. Cocokkan `pendingSql.sha256`
   dengan sidik gabungan latihan di atas. `pendingSql.files` memuat sidik
   setiap berkas sesuai urutan. Sidik ini tidak membuktikan kesetaraan DDL.
3. Perbarui cadangan terenkripsi dan bukti pemulihan bila data atau katalog
   berubah. Ulangi latihan pada salinan dengan sumber SQL yang sama persis.
4. Tinjau dampak penguncian, waktu henti, kompatibilitas aplikasi lama dan
   baru, constraint, data awal serta rencana pemulihan. Pastikan tidak ada
   perubahan bersamaan selama jendela promosi.
5. Tim pemilik Production menjalankan promosi yang disetujui melalui prosedur
   terkontrol. Verifikasi ledger, katalog, kesehatan aplikasi dan akses tenant
   setelah penerapan. Hentikan bila prasyarat berubah.

Lihat juga [prosedur pemulihan](PTSAS_BACKUP_RESTORE_REHEARSAL_2026-12-15.md).
