# Tinjauan keamanan Supabase 15 Desember 2026

Pemeriksaan baca-saja menggunakan Security Advisor dan katalog PostgreSQL. Tidak ada data aplikasi yang dibaca atau konfigurasi Production yang diubah.

## PTSAS Production

- Security Advisor melaporkan proteksi kata sandi bocor belum aktif. Tinjau pengaturan Auth dan ketersediaan fitur pada paket yang digunakan. [Panduan Supabase](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
- Empat fungsi `public.current_app_role()`, `public.current_tenant_id()`, `public.has_module_access(text)`, dan `public.is_tenant_admin()` dapat dieksekusi oleh `authenticated` melalui Data API dengan `SECURITY DEFINER`. Fungsi membatasi pemeriksaan pada identitas aktif, tetapi implementasi `has_module_access` lama menerima override modul sebelum pembatasan peran. Kebijakan SELECT pada kandidat dan dokumennya juga mensyaratkan admin tenant. Dampak efektif perlu diuji dengan peran dan tenant pada salinan. [Panduan Supabase](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable).
- `public.erp4_ppdb_update_updated_at_column()` belum menetapkan search_path. Source sudah memiliki [pengerasan trigger](../../../supabase/migrations/20270209000000_harden_ppdb_trigger_search_path.sql).
- Source sudah memiliki [pemindahan helper ke private](../../../supabase/migrations/20270210000000_internalize_tenant_rls_helpers.sql) dan [pembatasan modul berdasarkan peran](../../../supabase/migrations/20270409000000_rbac_role_module_ceiling.sql). Penerapannya memerlukan rekonsiliasi urutan migrasi serta pemeriksaan konsumen RPC dan kebijakan pada salinan. Pastikan schema private tidak diekspos oleh Data API.

## VQE staging

Security Advisor melaporkan proteksi kata sandi bocor belum aktif. Empat helper berada di schema private dan trigger memiliki search_path eksplisit berdasarkan katalog yang dibaca. Hasil ini belum membuktikan seluruh konfigurasi Auth dan perilaku akses.

## Validasi sebelum promosi

Pada salinan terisolasi, uji akun setiap peran, override modul dan fungsi, isolasi tenant, kebijakan SELECT, akses RPC langsung, serta penolakan akses lintas tenant. Periksa kembali Security Advisor dan konfigurasi Auth sesudah migrasi yang telah direkonsiliasi. Aktivasi proteksi kata sandi merupakan keputusan konfigurasi tersendiri.

## Tinjauan performa

Advisor PTSAS melaporkan evaluasi ulang konteks Auth pada kebijakan profiles dan user_profiles serta dua indeks unik dokumen yang identik. Katalog mengonfirmasi kedua indeks valid, berisi kunci dan ekspresi yang sama, dan tidak mendukung constraint. Source sudah memiliki [optimasi kebijakan](../../../supabase/migrations/20270211000000_optimize_profile_rls_initplans.sql) dan [penghapusan indeks redundan](../../../supabase/migrations/20270227000000_remove_redundant_document_number_index.sql). Tinjau pada salinan sebelum penerapan.

Advisor VQE melaporkan kebijakan proyeksi Tahfidz. Katalog menunjukkan current_setting sudah berada dalam subquery. Periksa rencana eksekusi dengan data representatif sebelum menyimpulkan dampaknya. Hasil Advisor dapat mencakup pola yang sudah dibungkus.
