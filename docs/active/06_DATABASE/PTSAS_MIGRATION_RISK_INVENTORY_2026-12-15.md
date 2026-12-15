# Inventaris risiko migrasi PTSAS

## Cakupan

[Inventaris statis](../../../scripts/fixtures/ptsas-migration-risk-2026-12-15.json) mencatat lokasi pernyataan SQL tingkat atas dalam 78 migrasi yang tertunda pada snapshot 15 Desember 2026. [Skrip](../../../scripts/inventory-ptsas-migration-risk.mjs) memakai pemisah SQL preflight yang sudah ada dan memeriksa sidik sumber. Jalankan node scripts/test-ptsas-migration-risk.mjs untuk memeriksa inventaris.

Inventaris mencatat 9 pernyataan penulisan data, 1 pemanggilan kueri, 11 blok dinamis, 6 indeks unik, dan 1 penguncian tabel eksplisit. Angka ini menghitung pernyataan, bukan baris terdampak. Definisi fungsi dan pemicu memerlukan peninjauan terpisah. Inventaris tidak membuktikan urutan atau keamanan migrasi pada data aktual.

## Pemeriksaan pada salinan terisolasi

| Migrasi | Pemeriksaan sebelum penerapan |
| --- | --- |
| 20261213000000 Marketplace | Periksa kunci permintaan ganda, aktor, relasi produk dan pesanan, serta baris yang akan diisi oleh empat INSERT pada baris 179–239. ON CONFLICT DO NOTHING dapat menyembunyikan benturan kunci. |
| 20261214000000 Donasi | Periksa kunci permintaan dan aktor audit pada INSERT baris 36. Pastikan replay lama dengan payload yang tidak tersedia mengikuti pembatasan aktor dan operasi. |
| 20270109000000 Kamar | SELECT pada baris 73 menjalankan fungsi pengisian riwayat. Periksa penempatan aktif, referensi kamar dan gedung, serta riwayat baseline yang sudah ada. |
| 20270205000000 Wali | UPDATE baris 44 mengisi email yang kosong dari kandidat. Periksa relasi tenant dan jumlah perubahan yang diharapkan. Pertahankan email yang sudah diisi. |
| 20270320000000 Tahfidz | INSERT katalog dan UPDATE baris 155 menghubungkan nama surah lama. Periksa nama yang tidak cocok, konflik katalog, dan rentang ayat. |
| 20270403000000 Tahfidz | LOCK baris 4 dan INSERT baris 78 membangun proyeksi ayat. Periksa rentang Ziyadah, referensi tenant, jumlah proyeksi, durasi, dan dampak penguncian. |

[Preflight data](RESTORED_PTSAS_BACKFILL_PREFLIGHT_READ_ONLY.sql) tersedia setelah prasyarat terkait diterapkan pada salinan terisolasi. [Pemeriksaan seed Pendidikan](PTSAS_EDUCATION_SEED_RESTORE_READ_ONLY.sql) memerlukan lingkungan pemulihan terisolasi. Kedua pemeriksaan memerlukan hasil pemulihan aktual untuk menilai dampak data.

Enam indeks unik dan perubahan batasan perlu diperiksa terhadap duplikasi atau nilai lama. Blok DO dapat menjalankan DDL dinamis dan validasi. Tinjau setiap lokasi pada inventaris, hak akses, pemicu, dan efek fungsi sebelum menyetujui urutan. Indeks biasa serta perubahan tabel juga dapat menunggu atau menahan penguncian. Ukur durasi dan siapkan batas waktu pada salinan.

## Pemeriksaan agregat PTSAS 15 Desember

[SQL agregat baca-saja](PTSAS_AGGREGATE_PREFLIGHT_READ_ONLY.sql) memeriksa kunci Marketplace dan Donasi, calon pengisian email Wali, riwayat Kamar, serta ISBN Perpustakaan. Hasil baca langsung menemukan 16 calon riwayat Kamar. Kelompok pemeriksaan lainnya pada kueri ini menghasilkan nol. Hasil berlaku pada waktu pembacaan dan perlu diperbarui sebelum perubahan. Kueri mengembalikan jumlah tanpa identitas atau isi baris aplikasi.

Pemeriksaan ini belum mencakup seluruh efek migrasi, termasuk validasi katalog dan proyeksi Tahfidz setelah prasyarat tersedia, data seed Pendidikan, dan dampak penguncian. Jalankan dengan transaksi baca-saja dan batas waktu singkat pada target yang telah dikonfirmasi.

### Pemeriksaan Tahfidz sebelum migrasi

Generator [SELECT Tahfidz](../../../scripts/preflight-ptsas-tahfidz.mjs) memakai katalog 114 Surah dari migrasi sumber. Jalankan node scripts/preflight-ptsas-tahfidz.mjs --emit untuk menghasilkan kueri, lalu tinjau target dan gunakan transaksi baca-saja dengan batas waktu singkat.

Pembacaan agregat PTSAS pada 15 Desember menemukan 17 setoran Ziyadah, tanpa nama Surah yang tidak cocok, rentang tidak valid, referensi tenant yang hilang, atau waktu kosong. Batas atas proyeksi 119 baris. Angka ini merupakan perkiraan sebelum deduplikasi dan perlu diperbarui sebelum perubahan. Pengujian pada salinan tetap diperlukan untuk membuktikan perilaku migrasi.

## Batas keputusan

Inventaris dihasilkan tanpa koneksi basis data. Penerapan Production memerlukan ledger terbaru, cadangan yang terbukti dapat dipulihkan, pemeriksaan data pada salinan, dan peninjauan bridge yang dijelaskan di [rencana pemulihan](PTSAS_BACKUP_RESTORE_REHEARSAL_2026-12-15.md).
