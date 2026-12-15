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

## Pemeriksaan katalog tambahan

Pada PTSAS, default ACL `postgres` untuk fungsi global dan objek public sesuai hasil yang diharapkan dari pengerasan source. Empat fungsi pemicu yang disebut migrasi `20261205000000` tidak dapat dieksekusi oleh anon, authenticated, atau service_role. Ini membuktikan sebagian keadaan saat ini, tanpa membuktikan asal migrasinya.

Untuk `20261206000000` dan `20270118000000`, lima tabel `ppdb_legacy_import_batches`, `crm_contacts`, `crm_interactions`, `crm_contact_audit_events`, dan `crm_mutation_requests` ada di PTSAS dan VQE dengan RLS aktif serta dipaksa. Sidik kolom, constraint, indeks, dan pemicu kelima tabel cocok antara kedua proyek. Enam fungsi impor/CRM yang diperiksa juga cocok setelah normalisasi akhir baris. Perbandingan ini memakai VQE sebagai pembanding dan belum membuktikan efek data atau asal ledger.

[Diagnostik seed Pendidikan](PTSAS_EDUCATION_SEED_RESTORE_READ_ONLY.sql) memeriksa jumlah relasi yang perlu ditinjau pada database pemulihan terisolasi. Jalankan hanya pada database dengan nama `erp4_isolated_restore_...` yang telah dipulihkan, memakai `psql -v erp4_isolated_restore=1`. Skrip menolak nama database lain dan membuka transaksi baca-saja. Jumlah nol dapat berarti seed tidak ada. Hasilnya memerlukan penilaian pada salinan aktual.

## Sidik katalog Production

[Snapshot agregat](../../../scripts/fixtures/ptsas-catalog-summary-2026-12-15.json) memuat jumlah dan sidik per kategori dari katalog PTSAS pada 15 Desember 2026. Kueri hanya membaca metadata objek di `public` dan `private`, dengan pengecualian objek milik ekstensi. Tidak ada baris data aplikasi dalam snapshot.

Diagnostik membandingkan snapshot tersebut dengan rekonstruksi lokal tepat setelah versi ledger yang tercatat diterapkan. Perbedaan dilaporkan per kategori. Perbedaan versi PostgreSQL, pemilik, hak akses, urutan kolom, atau riwayat DDL dapat memengaruhi hasil. Kesamaan sidik agregat tetap memerlukan pemeriksaan pada salinan Production yang dipulihkan, termasuk data dan konfigurasi layanan.

Perincian baca-saja [sidik objek](../../../scripts/fixtures/ptsas-catalog-details-2026-12-15.json) membedakan definisi fungsi, hak eksekusi dan pemilik fungsi, serta posisi kolom per tabel. Laporan CI menampilkan jumlah dan contoh objek yang berbeda. Sidik fungsi tidak memuat isi definisi.

## Temuan rekonstruksi pada ledger PTSAS

[Diagnostik katalog](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49530481474) membandingkan metadata Production dengan rekonstruksi lokal pada 100 versi ledger. Sepuluh dari 12 kategori sidik agregat cocok. Jumlah objek dan hak fungsi cocok pada perincian 244 fungsi. Tiga isi fungsi berbeda dan posisi kolom berbeda hanya pada `public.candidates`. Definisi kolom logis cocok pada sidik agregat. Posisi fisik diperiksa lebih rinci pada run berikutnya.

Perbandingan sidik isi fungsi tanpa mengekspor isinya menunjukkan bahwa `create_tenant_laundry_order` cocok dengan badan fungsi di `20261215000000_laundry_mutation_payload_guard.sql`, sedangkan `create_tenant_laundry_order_pre_payload_guard` cocok dengan badan fungsi `create_tenant_laundry_order` di `20270223000000_additional_operational_naming_series.sql`. Rekonstruksi sesuai urutan ledger menghasilkan susunan berbeda. `protect_ga_business_codes` cocok dengan badan fungsi di `20270224000000_ga_business_identifier_update_guard.sql`, yang belum tercatat di ledger snapshot. Ini menunjukkan ketidaksesuaian keadaan katalog dan ledger. Asal serta urutan perubahan masih perlu dibuktikan pada salinan pemulihan aktual.

Tinjau perilaku idempotensi dan penomoran Laundry serta pelindung kode GA pada salinan tersebut sebelum menerapkan migrasi tertunda. Jangan mengubah ledger atau menjalankan ulang migrasi hanya berdasarkan kecocokan sidik badan fungsi. Sidik tidak membuktikan hasil transaksi maupun keadaan data.

CI juga merekonstruksi tiga variasi fungsi tersebut pada database lokal terisolasi dari source migrasi yang cocok dengan sidik badan dan konfigurasi yang tercatat. Hasil replay dalam kondisi ini disimpan terpisah sebagai `ptsas-function-drift-report.json`. Simulasi tidak menyalin data Production dan tidak merekonstruksi seluruh riwayat DDL.

### Hasil perincian dan simulasi

[Run diagnostik](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49532758605) menemukan perbedaan posisi hanya pada `public.candidates.created_by_user_id` dan `public.candidates.organization_unit_id`. Di Production posisinya masing-masing 58 dan 57. Urutan migrasi source menambahkan kolom pembuat lebih dahulu. Perbedaan ini menyangkut posisi fisik, dengan sidik definisi kolom yang cocok.

Simulasi tiga fungsi mencocokkan sidik badan, mode keamanan, dan konfigurasi dengan metadata Production. Replay langsung tetap berhenti pada `20270412000000`. Dengan bridge diagnostik lokal, 78 migrasi dapat direplay. Pengujian pgTAP Laundry, sarana, dan penomoran setelah simulasi ditambahkan untuk memeriksa perilaku transaksi. Hasil ini belum menggantikan pengujian pada cadangan Production yang dipulihkan.
