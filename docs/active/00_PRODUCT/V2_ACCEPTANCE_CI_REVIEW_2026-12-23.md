# Tinjauan bukti CI Goal V2

Sumber utama ialah [register penerimaan](V2_ACCEPTANCE_REGISTER.md), [Goal V2](GOAL_V2_COMPETITIVE_ADVANCEMENT.md) dan [PRD V2](../02_PRODUCT/PRD_V2_COMPETITIVE_GAP.md). Tinjauan ini mencocokkan skenario register dengan langkah yang berhasil pada [CI PR #583](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51300844184). Langkah dan perintah dapat diperiksa di `.github/workflows/supabase-db-tests.yml`.

CI memakai Supabase lokal terisolasi dan data sintetis. Keberhasilan suatu langkah membuktikan skenario yang dijalankan oleh langkah tersebut. Penerimaan lembaga, perangkat fisik, penyedia eksternal dan penerapan lingkungan pelanggan memerlukan bukti terpisah. CI ini berjalan pada commit `b71f2910aac5d463425baefb656939fc7b0a0176`. [CI PR #582](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51299112266) juga lulus, termasuk pembacaan Excel independen. Kedua PR sudah digabungkan ke `main` sampai `48dc9c6`.

| Area | Bukti langkah CI | Bukti lanjutan yang diperlukan |
|---|---|---|
| 1. Dashboard | Operational data quality calculations; dashboard cash-flow accounting; closed-month finance trend calculations | Penerimaan susunan widget dan ekspor oleh lembaga. |
| 2. Data Induk | UAT Data Induk dan akses pengguna | Pemetaan berkas migrasi pilot dan penanganan duplikat. |
| 3. Accounting | Financial report freshness; accounting report comparisons and exports; Run database tests | Rekonsiliasi jurnal, pembalikan, dua periode dan cakupan bersama akuntan. |
| 4. Tagihan dan pembayaran | UAT sirkulasi dan transaksi Keuangan; Finance discount and scholarship report; billing reminder history | Penerimaan alur loket dan pengiriman pada kanal pilihan. |
| 5. Pajak | Tax forms and synthetic report downloads in headless Chrome; Run database tests | Pemeriksaan tarif, periode dan keluaran resmi oleh petugas pajak. |
| 6. ZISWAF | Fund period report; foundation annual reporting advisory | Tinjauan laporan penyaluran bersama amil. |
| 7. PPDB | Guarded PPDB bulk stage updates; legacy PPDB import preview; UAT pendidikan | Penerimaan jalur dan kuota pilot. |
| 8. Akademik dan Diniyah | UAT Akademik, Alumni dan Komunikasi; role, field and tab permissions | Penerbitan dan cetak rapor dengan lembaga. |
| 9. LMS | UAT pendaftaran LMS per kelas | Penerimaan kebijakan peserta, materi dan tugas. |
| 10. CBT | All module navigation; legacy CBT settings import preview | Uji beban serentak dan perangkat ujian pilot. |
| 11. Tahfidz dan Tahsin | Tahfidz catalog, setoran, leaderboard and tenant boundaries; UAT pencatatan Tahsin | Pemeriksaan katalog dan kebijakan penilaian lembaga. |
| 12. Asrama | UAT pendidikan, UKS dan Asrama; boarding occupancy report | Kapasitas dan alur persetujuan kunjungan pilot. |
| 13. Perpustakaan | UAT sirkulasi dan transaksi Keuangan; private digital library Storage HTTP flows | Penerimaan aturan pinjam dan akses koleksi digital. |
| 14. SDM dan penggajian | UAT alur SDM dan Asrama; HRIS employee account links | Kebijakan payroll dan pencocokan penyelesaian pembayaran pilot. |
| 15. Pengadaan | UAT pengadaan dan penerimaan | Penerimaan pemisahan peran pemeriksa. |
| 16. Dapur dan Katering | UAT perencanaan dapur; kitchen material requirements; kitchen requirements in Chrome | Pemeriksaan resep dan alergen oleh pengelola. |
| 17. Aset dan armada | UAT unit, anggaran, aset dan relasi | Pencocokan nilai buku dan mutasi aset oleh pengelola. |
| 18. E-Office | Document Center API, tenant relationships and private Storage | Persetujuan format dan kewenangan penandatangan. |
| 19. E-Document | Document Center API; private Storage | Kebijakan retensi dan peninjauan berkas lembaga. |
| 20. Alumni | UAT Akademik, Alumni dan Komunikasi; Alumni graduation workflow logic | Persetujuan publikasi dan akses kontak alumni. |
| 21. Marketplace | UAT inventaris dan Marketplace | Keputusan model penjual serta komisi bila berlaku. |
| 22. Tabungan dan kantin | UAT sirkulasi dan transaksi Keuangan; operational role UAT | Penerimaan batas belanja dan penyelesaian kasir. |
| 23. Kedisiplinan dan konseling | UAT pendidikan, UKS dan Asrama | Kebijakan kerahasiaan dan alur konseling lembaga. |
| 24. Kesehatan | UAT pendidikan, UKS dan Asrama | Peninjauan akses serta retensi data kesehatan. |
| 25. Presensi dan gate | UAT alur SDM dan Asrama; boarding return timing and timezone | Uji perangkat gerbang jika dipilih. |
| 26. Komunikasi dan portal wali | UAT Akademik, Alumni dan Komunikasi; announcement email delivery | Persetujuan kanal resmi dan pengiriman nyata. |
| 27. Integrasi | Payment gateway adapter and simulator; payment gateway in Chrome with synthetic responses | Kontrak dan pengujian sandbox penyedia terpilih. |
| 28. Analitik dan AI | UAT Analitik dan batas izin | Validasi akurasi dan sumber data bersama lembaga. |
| 29. Helpdesk, audit dan kepatuhan | API auth and tenant isolation; scoped application backup and restore | Kebijakan retensi, penanggung jawab dan proses hak subjek data. |

Seluruh 29 area memiliki rujukan pemeriksaan. Beberapa langkah mencakup sebagian skenario area, sehingga jumlah rujukan belum menjadi jumlah area yang lulus seluruh kriteria. Penetapan persentase pengembangan memerlukan verifikasi skenario, akses negatif, simpan–baca dan regresi per area. Penerimaan lembaga tetap mengikuti persetujuan pemilik proses pada register.

Gerbang lintas area juga masih mencakup ukuran cetak fisik, pengujian beban sesuai profil lembaga dan keputusan penyedia atau perangkat yang berlaku. Tidak ada perubahan database Production dalam tinjauan ini.

## Pembaruan perjalanan dan servis aset

[PR #609](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/609) menambah riwayat perjalanan armada. [CI database](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51428870096) dan [replay](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51428870227) lulus. [PR #610](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/610) menambah pencatatan servis dan perlindungan perjalanan terbuka. [CI database](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51434969735) dan [replay](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51434969949) lulus.

[PR #611](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/611) memeriksa navigasi serta pembukaan dan penutupan formulir pada viewport desktop dan seluler. [CI](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51439283353) lulus. Ketiga PR telah digabung ke main. Uji otomatis memakai lingkungan terisolasi dan data sintetis. Penerapan migrasi di lingkungan pelanggan serta penerimaan pengelola aset tetap memerlukan bukti terpisah.

## Pemeriksaan staging VQE pada revisi 29c8a07

Pembacaan ledger VQE `vqemuyzveuirlkvdggjd` menunjukkan 283 versi. Sumber pada `main` revisi `29c8a07` memuat 321 berkas migrasi. Semua 283 pasangan versi dan nama ledger ditemukan pada sumber. Sebanyak 38 versi sumber belum tercatat, mulai `20270731000000` hingga `20270906000000`. Pemeriksaan ini membandingkan metadata versi dan nama saja. Kesetaraan DDL dan urutan penerapan belum dibuktikan.

Katalog PostgreSQL VQE juga menunjukkan `public.ga_fleet_trips` dan fungsi `public.record_ga_asset_maintenance` belum ada. Karena itu, uji CI armada dan servis pada PR #609–#611 belum membuktikan fitur tersebut tersedia pada staging VQE.

Sebelum penerapan staging, pengelola perlu memeriksa target koneksi, membandingkan SQL yang sudah diterapkan melalui preflight baca-saja, meninjau 38 migrasi beserta dampak datanya, dan menjalankan rehearsal pada salinan terisolasi. Setelah rencana disetujui dan diterapkan ke VQE, verifikasi ledger dan objek katalog, lalu uji simpan–baca perjalanan serta servis dengan data sintetis dan batas izin tenant. Catat commit aplikasi yang diuji. Production tidak diubah dalam pemeriksaan ini.

## Perbandingan SQL ledger VQE

Pemeriksaan baca-saja lanjutan membandingkan 283 entri ledger dengan SQL sumber menggunakan normalisasi pada `scripts/preflight-supabase-migrations.mjs`. Seluruh 283 daftar pernyataan cocok. Hasil ini membuktikan kesamaan metadata SQL yang tercatat, dan belum membuktikan kesamaan seluruh DDL katalog atau keamanan penerapan.

Inventaris statis atas 38 migrasi yang belum tercatat menemukan 5 pernyataan perubahan data, 4 blok dinamis, 25 perubahan skema yang perlu ditinjau, dan 4 pembuatan indeks unik. Kategori ini berasal dari pengelompokan pernyataan utama oleh `scripts/inventory-ptsas-migration-risk.mjs`. Isi fungsi dan blok dinamis tetap perlu ditinjau. Migrasi pemisahan bahan dapur mengubah klasifikasi inventaris dan menghentikan penerapan bila ada pengadaan sarana aktif yang bertentangan. Migrasi kategori dapur memperbarui referensi kategori barang.

Sebelum perubahan VQE, verifikasi cadangan dan pemulihan staging, periksa prasyarat data pada salinan terisolasi, dan tinjau hasil rehearsal serta rencana penerapan. Pemeriksaan ini tidak menjalankan migrasi atau mengubah Production.

## Izin ekspor laporan akuntansi

[PR #616](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/616) menyelaraskan tombol unduh jurnal, neraca saldo, buku besar, penyajian, pengungkapan, arus kas, anggaran, utang dan rekonsiliasi dengan izin ekspor yang sesuai. Uji lokal lint, RBAC, ekspor dan browser lulus. Uji browser mencakup penyembunyian dan pemunculan kembali unduhan neraca saldo setelah izin diubah. [CI](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51459112065) lulus. Ekspor sisi klien ini mengikuti izin antarmuka, sedangkan akses data sumber tetap mengikuti pemeriksaan API dan izin kolom. Penerimaan lembaga masih terbuka.
