# Pemeriksaan keamanan katalog PTSAS

Pemeriksaan 16 Desember 2026 WIB dilakukan melalui metadata PostgreSQL dan Supabase Security/Performance Advisors pada proyek PTSAS. Tidak ada perubahan Production dan tidak ada baris data aplikasi yang dibaca. Hasil dapat berubah dan harus diperiksa ulang sebelum cutover.

## Bukti katalog

[SQL baca-saja](PTSAS_SECURITY_CATALOG_READ_ONLY.sql) mengembalikan agregat tabel, hak akses, sidik isi fungsi, dan status dua indeks. Pada waktu pemeriksaan, 162 dari 162 tabel publik mengaktifkan serta memaksa RLS. Sebanyak 157 tabel tidak mempunyai policy. Tidak satu pun dari 157 tabel itu memberikan SELECT kepada anon atau authenticated. Kedua peran juga tidak memiliki CREATE pada schema public. Ketiadaan policy dapat sesuai dengan akses melalui server. Pemeriksaan ini belum membuktikan seluruh otorisasi API, RPC, atau isolasi tenant.

Empat fungsi SECURITY DEFINER memiliki search_path pg_catalog, public, dapat dijalankan authenticated dan tidak oleh anon. Sidik MD5 isi fungsi cocok dengan definisi dalam [migrasi dasar](../../../supabase/migrations/20261023000000_tenant_profile_foundation.sql).

| Fungsi | MD5 isi pada Production |
| --- | --- |
| current_tenant_id() | abc1fd30700f15b0f6782f431f6b014a |
| current_app_role() | 54b8b8a46a53d9e680aaa93708838137 |
| has_module_access(text) | 3a115819d3c8b174e80a0db8ec3759a5 |
| is_tenant_admin() | 7c2e871f0edfaaf326607a3747aa7dfd |

Fungsi dasar memeriksa identitas, status profil dan tenant, serta izin modul sesuai fungsinya. Hak eksekusi perlu ditinjau bersama penggunaan dalam policy dan pengujian peran. Mencabutnya tanpa analisis dapat merusak akses yang sah. Sidik isi tidak membuktikan keseluruhan perilaku fungsi atau konfigurasi deployment.

## Temuan Advisors

- Security melaporkan 157 tabel tanpa policy. Katalog menunjukkan akses SELECT langsung tertutup bagi kedua peran tersebut. Uji API, hak fungsi, akses antar-tenant, dan role tetap diperlukan.
- Empat peringatan fungsi SECURITY DEFINER merujuk pada fungsi di atas. Tinjau kebutuhan akses melalui Data API sebelum mengubah grant.
- Trigger `erp4_ppdb_update_updated_at_column()` adalah SECURITY INVOKER dengan search_path belum ditetapkan. [Migrasi penguatan](../../../supabase/migrations/20270209000000_harden_ppdb_trigger_search_path.sql) tersedia di sumber dan masih tertunda di PTSAS.
- Proteksi sandi bocor dilaporkan belum aktif. Pertimbangkan pengaktifan sesuai paket dan kebijakan kata sandi setelah menilai dampak pengguna. Tidak ada konfigurasi Auth yang diubah.
- Performance melaporkan 269 temuan indeks FK belum tercakup, 2 peringatan evaluasi RLS, dan 89 indeks tidak terpakai. Angka berdasarkan katalog dan statistik saat itu. Ukur kueri dan beban sebelum menambah atau menghapus indeks.
- Advisor menemukan dua indeks unik dokumen yang berulang. Keduanya valid, unik, tanpa predikat, tidak mendukung constraint, dan memakai kunci aktual yang sama, yaitu tenant_id dan lower(btrim(document_number)). [Migrasi penghapusan indeks lama](../../../supabase/migrations/20270227000000_remove_redundant_document_number_index.sql) masih tertunda. Verifikasi definisi aktual dan dependensi sebelum penerapan.

## Batas dan tindak lanjut

SQL tidak mengubah sistem. Jalankan pada target yang sudah dikonfirmasi dalam transaksi baca-saja dengan batas waktu singkat. Temuan ini tidak memberikan izin migrasi atau membuktikan pemulihan data. Tinjau bersama [rencana pemulihan](PTSAS_BACKUP_RESTORE_REHEARSAL_2026-12-15.md) dan [inventaris risiko](PTSAS_MIGRATION_RISK_INVENTORY_2026-12-15.md).
