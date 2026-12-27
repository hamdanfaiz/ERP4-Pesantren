# Tinjauan Advisor VQE — 27 Desember 2026

## Cakupan

Pemeriksaan baca-saja pada proyek staging VQE `vqemuyzveuirlkvdggjd` dilakukan pada 27 Desember 2026 sekitar 01:46 UTC. Status proyek `ACTIVE_HEALTHY`; pemeriksaan kategori security, performance, dan health tersedia. Tidak ada SQL tulis, migrasi, perubahan data, perubahan konfigurasi Auth, aktivasi flag, atau akses Production.

## Peringatan advisor

| Temuan | Bukti staging | Penilaian dan tindak lanjut |
|---|---|---|
| Leaked Password Protection Disabled | Supabase Auth melaporkan pemeriksaan terhadap sandi yang pernah bocor belum aktif. | Ini pengaturan Auth, bukan perubahan source. Belum diubah. Pengaktifan pada VQE perlu dilakukan melalui pengaturan Auth yang berwenang lalu diuji pada alur login dan reset. |
| Auth RLS Initialization Plan | Advisor menandai policy `tahfidz_student_ayah_progress_owner_all`. | Pembacaan `pg_policies` menunjukkan `qual` dan `with_check` sama-sama membungkus `current_setting('app.tahfidz_progress_tenant_id', true)` dengan subkueri SELECT. Pembacaan ulang boolean RLS juga menghasilkan RLS aktif, FORCE RLS aktif, dan bentuk policy statement-scoped bernilai benar. Ini konsisten dengan migrasi source `20270404000000_tahfidz_unique_ayah_projection_indexes.sql`. Peringatan advisor tidak cukup untuk membenarkan DDL tambahan; verifikasi ulang setelah advisor diperbarui dan migrasi source diterapkan berurutan. |
| Duplicate Index | VQE masih memiliki dua indeks unik identik pada `public.finance_expenses(tenant_id, id)`: `accounting_finance_expenses_tenant_id_idx` dan `finance_expenses_tenant_id_id_key`. | Source sudah menyediakan migrasi guard `20270906120000_accounting_expense_duplicate_index_cleanup.sql`, yang memvalidasi constraint kanonis lalu menghapus indeks redundant saja. Tes `supabase/tests/accounting_source_tenant_keys.test.sql` memeriksa indeks redundant hilang dan constraint/foreign key tetap ada. Migrasi tersebut termasuk antrean source yang belum tercatat di VQE; jangan menerapkannya sendiri di luar urutan migrasi. |

## Dampak terhadap rilis

Hitungan baca-saja terdahulu menunjukkan 51 versi source belum tercatat di ledger VQE. Karena itu, keberadaan migration fix dan hasil tes CI belum berarti fix sudah diterapkan pada staging. UAT yang bergantung pada skema source setelah versi terakhir VQE belum boleh dinyatakan selesai.

Peringatan RLS perlu ditinjau ulang setelah katalog advisor diperbarui. Jika masih muncul sementara ekspresi policy live tetap statement-scoped, simpan bukti query dan catat sebagai perbedaan advisor; jangan mengganti policy yang sudah benar hanya untuk menghilangkan peringatan.

Pengaturan perlindungan sandi yang bocor tetap menjadi keputusan konfigurasi Auth staging. Pengaktifan belum dilakukan.

## Batas bukti

Pemeriksaan ini hanya membaca status proyek, advisory, ekspresi policy, dan definisi indeks. Tidak membuktikan kesamaan seluruh DDL VQE dengan source, urutan penerapan aman bagi semua migrasi, hasil backup/restore, keberhasilan runtime seluruh modul, atau penerimaan UAT lembaga. Tidak ada perubahan Production.
