# Rekonsiliasi isi ledger PTSAS — 15 Desember 2026

Pemeriksaan baca-saja membaca metadata `version, name, statements` dari `supabase_migrations.schema_migrations` PTSAS. Tidak ada baris aplikasi yang dibaca atau perubahan Production. [Snapshot sidik per versi](../../../scripts/fixtures/ptsas-ledger-statement-review-2026-12-15.json) mencatat hasil pada commit `7c4c3d2`. Sidik menggunakan normalisasi SQL pada [preflight](../../../scripts/preflight-supabase-migrations.mjs), lalu SHA-256 atas array pernyataan. Source migrasi lokal yang dipakai identik dengan branch pada seluruh versi ledger yang diperiksa.

## Hasil

- 100 versi tercatat di PTSAS. Sebanyak 96 nama dan isi SQL cocok dengan source setelah normalisasi.
- Versi `20261205000000`, `20261206000000` dan `20270118000000` tidak memiliki nama atau metadata SQL pada ledger. Source masing-masing bernama `data_api_default_privilege_hardening`, `ppdb_legacy_candidate_import` dan `crm_contact_management`. Kesetaraan DDL dan efek data ketiganya belum terbukti.
- Versi `20270313000000`, `education_boarding_operational_seed`, memiliki 26 pernyataan pada kedua sisi. Pernyataan 8–12, 17 dan 18 berbeda. SQL ledger memakai nama mata pelajaran dan kelas literal untuk contoh CBT/LMS. Source kini memakai referensi tenant aktif dan hubungan kelas pada penugasan. Sidik SQL berbeda secara substantif.
- Ada 78 versi source yang belum tercatat di PTSAS. Sebanyak 49 berada sebelum atau pada batas versi tertinggi `20270316000000`. Simulasi berurutan tanpa penyesuaian gagal. [Diagnostik](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49512112444) mencatat bridge lokal dan perbedaan posisi kolom. Kelulusan diagnostik tidak mengesahkan penerapan langsung.

## Strategi pada salinan terisolasi

1. Pulihkan cadangan aktual dengan prosedur layanan terkelola yang sudah diverifikasi. Cocokkan katalog DDL, grant, RLS, fungsi, konfigurasi Auth/Storage, serta ledger dengan PTSAS sebelum perubahan.
2. Untuk tiga entri tanpa SQL, periksa objek dan efek data sesuai file source pada salinan. Pertahankan ledger asli sampai bukti cukup untuk keputusan rekonsiliasi.
3. Untuk seed Pendidikan, periksa pada salinan relasi tenant, referensi mata pelajaran/kelas, soal dan penugasan CBT, serta kelas dan pendaftaran LMS. Tentukan apakah perbaikan maju diperlukan berdasarkan data dan persetujuan pemilik data. Jangan menjalankan ulang seed atau mengganti metadata ledger untuk menutupi perbedaan.
4. Uji urutan migrasi tertunda dan bridge pada salinan, bandingkan katalog, uji akses per peran dan tenant, serta periksa hasil data. Catat rencana pemulihan sebelum keputusan promosi.
5. Jalankan preflight baca-saja kembali terhadap target yang tepat setelah rekonsiliasi. Tahan promosi apabila masih ada versi di luar urutan, metadata tanpa bukti, atau perbedaan SQL yang belum dijelaskan.

Snapshot ini merekam metadata saat pemeriksaan. Perubahan ledger berikutnya memerlukan pembacaan ulang.
