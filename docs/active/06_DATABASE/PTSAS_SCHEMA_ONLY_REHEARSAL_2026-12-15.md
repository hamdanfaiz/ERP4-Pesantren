# Simulasi skema publik PTSAS pada PostgreSQL lokal

## Hasil 15 Desember 2026

Skema `public` aktual PTSAS dipulihkan ke PostgreSQL 17 lokal yang terisolasi menggunakan `pg_dump --schema-only`. Tidak ada baris data aplikasi, objek Storage, atau kata sandi yang disalin. Ledger migrasi dan nama role dibaca dalam transaksi baca-saja. Berkas DDL dan hasil mentah tetap lokal dan tidak disimpan di Git.

| Pemeriksaan | Hasil |
| --- | --- |
| Ledger sumber PTSAS | 100 versi, 77 versi sumber belum tercatat |
| Urutan tanpa penyesuaian | 73 dari 77 SQL berhasil, lalu `20270412000000` berhenti pada penjaga `manage_ga_inventory_item` |
| Percobaan dengan bridge lokal | 77 dari 77 SQL berhasil setelah pemulihan rantai GA dan Marketplace |
| Katalog setelah pemulihan rantai tambahan | Definisi dan izin 306 fungsi cocok dengan VQE setelah normalisasi akhir baris CRLF ke LF |
| Objek lain | 2.161 kolom, 1.789 batasan, 736 indeks, 6 kebijakan, 195 relasi, 99 pemicu, 4 sequence, dan izin relasi cocok dalam cakupan sidik katalog |
| Posisi kolom | 65 perbedaan pada `candidates` (55), `hris_employees` (7), dan `library_books` (3) |
| Pemulihan data Production | Belum dibuktikan |

Pemulihan rantai tambahan untuk Laundry, Koperasi, Wakaf, dan Donasi dilakukan pada salinan lokal sesudah SQL tertunda berjalan. Bridge mengambil definisi dari migration sumber. Seluruh fungsi dan izin dalam sidik katalog akhir cocok dengan VQE setelah normalisasi akhir baris. Sidik mentah 39 fungsi berbeda karena akhir baris. Hasil ini belum membuktikan kesetaraan perilaku setiap fungsi.

[Rincian posisi kolom dan jumlah objek](PTSAS_SCHEMA_ONLY_REHEARSAL_DIFF_2026-12-15.json) tersedia tanpa DDL mentah.

## Cara mengulang dengan aman

1. Gunakan salinan skema publik yang diperoleh melalui prosedur pencadangan berizin dan disimpan pada lokasi terbatas. Jangan menyimpan DDL mentah, URL koneksi, atau kredensial di Git. Catat waktu pengambilan dan ledger. Pengambilan terpisah belum menjamin snapshot atomik.
2. Pulihkan ke PostgreSQL 17 lokal terisolasi. Simulasi ini memakai role dan tabel/fungsi Auth tiruan, ekstensi `pgcrypto` dan `pg_trgm`, serta default privilege fungsi global `postgres` yang dicocokkan dengan metadata PTSAS. Role, Auth, Storage, dan konfigurasi layanan terkelola yang sebenarnya belum dipulihkan.
3. Jalankan SQL migrasi sumber sesuai daftar yang belum tercatat. Tinjau kegagalan penjaga dan rantai fungsi. [Diagnostik replay](../../../scripts/diagnose-ptsas-migration-replay.mjs) memuat eksperimen bridge lokal. Urutan dan definisi bridge perlu ditinjau sebelum menjadi rencana promosi.
4. Pada kedua lingkungan pembanding, jalankan [kueri fingerprint](SCHEMA_REHEARSAL_CATALOG_READ_ONLY.sql) dalam transaksi baca-saja dengan `search_path = pg_catalog, public, extensions`. Simpan satu objek JSON hasilnya per lingkungan. Bandingkan menggunakan `node scripts/compare-schema-rehearsal-catalog.mjs expected.json actual.json`. Kode keluar 1 berarti ada selisih, termasuk posisi kolom. Kode 2 berarti input tidak valid.
5. Tinjau perbedaan posisi kolom dan konsumen yang memakai urutan. Pemeriksaan statis tidak menemukan `SELECT *` langsung, penyisipan tanpa daftar kolom, atau `SETOF` untuk ketiga tabel tersebut pada sumber yang diperiksa. Ditemukan 12 penggunaan `%ROWTYPE` dalam migrasi. Konsumen eksternal dan kompatibilitas data tetap memerlukan uji.
6. Lakukan pemulihan cadangan lengkap, validasi data agregat dan relasi, uji login, Storage, izin lintas tenant, backfill, durasi lock, dan prosedur pemulihan pada lingkungan yang disetujui sebelum promosi.

## Batas dan keputusan

Simulasi memakai eksekusi SQL lokal, bukan `supabase db push` terhadap Production. Skrip tidak mencatat ulang ledger Production. Tidak ada perubahan pada PTSAS atau VQE selama simulasi ini. Perbedaan posisi kolom dapat diabaikan oleh konsumen yang memakai nama kolom, tetapi tetap perlu ditinjau. Mengubah urutan fisik kolom dapat memerlukan operasi yang merusak. Jangan lakukan perubahan tersebut tanpa analisis dan persetujuan terpisah.

Pemulihan lengkap dan pengujian data nyata belum dilakukan. Status promosi Production tetap tertahan sampai bukti pemulihan dan kompatibilitas data tersedia. Lihat [rencana pemulihan](PTSAS_BACKUP_RESTORE_REHEARSAL_2026-12-15.md) dan [perbandingan PTSAS/VQE](PTSAS_VQE_CATALOG_COMPARISON_2026-12-15.md).
## Urutan replay yang dipatok

`scripts/lib/ptsas-strict-rehearsal.mjs` membangun urutan eksperimen dari
manifest sumber dan sidik SQL bridge. Urutan tersimpan pada
`scripts/fixtures/ptsas-strict-rehearsal-sequence-2026-12-16.json` mencakup
78 migrasi dan tiga tahap bridge. Bridge GA dan Marketplace dijalankan sebelum
`20270412000000`, lalu rantai fungsi lain dipulihkan sesudah migrasi terakhir.
Pemeriksaan sumber, urutan, dan sidik SQL harus cocok sebelum replay lokal.

Workflow diagnostik menjalankan urutan tersebut pada Supabase lokal sintetis
dengan simulasi perbedaan fungsi PTSAS. Pengujian mencakup suite database dan
perbandingan katalog dengan replay sumber bersih. Perbedaan posisi kolom dapat
dilaporkan terpisah. Hasil ini belum membuktikan kelayakan penerapan pada data
PTSAS aktual. Bridge tetap merupakan eksperimen, belum menjadi skrip promosi.
Pemulihan cadangan aktual dan peninjauan hak serta dampak data tetap diperlukan.

## Pemeriksaan ulang katalog dan ledger, 16 Desember

Pembacaan metadata PTSAS pada 16 Desember cocok dengan seluruh 12 jenis sidik
katalog dalam baseline 15 Desember, termasuk posisi kolom dan izin efektif.
Katalog mencakup objek non-extension pada schema public dan private. Ledger
berisi 100 versi sampai 20270316000000. Sidik versi dan nama dicatat pada
scripts/fixtures/ptsas-ledger-summary-2026-12-16.json.

Perbandingan baca-saja VQE dan PTSAS dengan sidik mentah juga mempertahankan
daftar selisih objek sebelumnya. Satu sidik fungsi VQE berubah pada
checkout_cooperative_wallet_sale_pre_wallet_guard, sesuai fungsi yang disentuh
migrasi 20270416000000. Hash mentah sensitif terhadap akhir baris sehingga
pemeriksaan katalog normalisasi tetap menjadi pembanding utama.

Untuk mengulang pemeriksaan, hasilkan SQL dengan
node scripts/check-ptsas-catalog-drift.mjs --sql
lalu jalankan SELECT yang dihasilkan pada proyek PTSAS yang telah dipastikan.
Simpan hanya JSON kolom snapshot di lokasi lokal terbatas. Pemeriksaan berkas
dilakukan dengan
node scripts/check-ptsas-catalog-drift.mjs --check snapshot.json --project-ref ptsasgdvgrbdtgyqieie

Kode keluar 0 berarti cocok, 1 berarti ada perbedaan, dan 2 berarti input atau
identitas proyek yang dinyatakan tidak valid. Identitas proyek harus diperiksa
di konektor karena SQL tidak membuktikan identitas proyek. Perbedaan versi
PostgreSQL atau search_path juga menahan hasil. Pemeriksaan ini tidak membaca
baris aplikasi, Auth, atau objek Storage dan tidak membuktikan pemulihan data.

## Paket tinjauan urutan SQL, 16 Desember

Dari root repository, node scripts/plan-ptsas-review-bundle.mjs --plan
menampilkan jumlah langkah. Gunakan --write <direktori-baru> untuk membuat
salinan SQL dan manifest urut, serta --verify <direktori> untuk memeriksa
kembali isi, urutan, dan sidik setiap berkas terhadap sumber yang dipatok.

Paket berisi 78 migrasi dan tiga bridge diagnostik. Setiap migrasi mencantumkan
versi dan nama ledger yang diharapkan. Bridge tidak memiliki entri ledger.
Skrip tidak memiliki koneksi database dan tidak menjalankan SQL atau mengubah
ledger. Direktori yang sudah ada tidak ditimpa.

Paket ini adalah bahan peninjauan. Sebelum promosi, cocokkan katalog dan ledger
live, buktikan pemulihan data, uji paket pada hasil restore terisolasi, dan
tinjau transaksi, izin, durasi lock, serta prosedur pemulihan. Persetujuan dan
pencatatan ledger harus mengikuti hasil penerapan nyata. Jangan menjalankan
seluruh berkas secara otomatis atau menandai migrasi selesai sebelum berhasil.
