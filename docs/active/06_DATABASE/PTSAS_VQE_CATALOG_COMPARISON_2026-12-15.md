# Perbandingan katalog VQE dan PTSAS

## Hasil 15 Desember 2026

Pemeriksaan baca-saja memakai [SQL katalog](PTSAS_VQE_CATALOG_FINGERPRINT_READ_ONLY.sql). Daftar objek yang berbeda dan hash kedua lingkungan disimpan di [hasil perbandingan](PTSAS_VQE_CATALOG_DIFF_2026-12-15.json). Source pembanding adalah `260ca5f1ca3e482b19e85050c17502c0d73ef2b7`. Kedua database melaporkan PostgreSQL 17.11 dan `search_path` yang sama.

| Objek | VQE saja | PTSAS saja | Nama sama, hash berbeda |
| --- | ---: | ---: | ---: |
| Kolom | 265 | 0 | 1 |
| Constraint | 237 | 2 | 5 |
| Fungsi | 69 | 7 | 87 |
| Indeks | 129 | 4 | 0 |
| Policy | 1 | 0 | 5 |
| Relasi | 31 | 0 | 0 |
| Izin relasi efektif | 29 | 0 | 1 |
| Schema | 1 | 0 | 0 |
| Sequence | 2 | 0 | 0 |
| Trigger | 16 | 0 | 1 |

Ada 191 tabel di VQE dan 162 di PTSAS. Dari 31 relasi tambahan VQE, 29 adalah tabel dan dua adalah sequence. Dari 265 kolom tambahan, 255 berada pada relasi baru dan 10 pada tabel yang sudah ada. Contohnya `candidates.public_submission_fingerprint`, `tahfidz_records.surah_number`, dan empat kolom asal data pada `hris_employees`. Kedua lingkungan memakai RLS dan FORCE RLS pada semua tabel public yang diperiksa.

Perbandingan mencakup objek non-extension di schema `public` dan `private`. Hash mencakup definisi kolom, constraint, indeks, trigger, policy, fungsi dan izin efektif yang disebut dalam SQL. Hash fungsi dan policy peka terhadap perubahan teks serta kualifikasi schema. Perbedaan hash perlu ditinjau sebelum menyimpulkan perubahan perilaku. Katalog tidak membuktikan kecocokan data, konfigurasi Auth/Storage, hak role database lain, maupun keberhasilan restore.

## Temuan yang perlu ditangani dalam rehearsal

- Ledger VQE cocok 177 dari 177 versi dan nama source. PTSAS memiliki 100 versi yang dikenal source dan 77 belum tercatat. Sebanyak 49 versi berada sebelum atau pada versi tertinggi PTSAS `20270316000000`, dan 28 sesudahnya. Tiga versi tanpa nama adalah `20261205000000`, `20261206000000`, dan `20270118000000`.
- Lima policy PTSAS masih merujuk helper di `public`. VQE memakai helper `private` dan subquery untuk konteks akses. Lihat `supabase/migrations/20270210000000_internalize_tenant_rls_helpers.sql` dan `20270211000000_optimize_profile_rls_initplans.sql`. Uji izin efektif dan perilaku RLS setelah perpindahan helper.
- Constraint role di `profiles` dan `user_profiles` PTSAS belum menerima Pegawai. VQE menerima role tersebut. Lihat `supabase/migrations/20270410000000_pegawai_operational_rbac.sql`. Migrasi ini juga memperbarui fungsi guard. Urutan dan definisi fungsi prasyarat perlu diuji pada salinan PTSAS.
- Pada `cooperative_sale_items`, PTSAS mewajibkan `cost_price` dan belum memiliki `cost_snapshot_known`. VQE mengizinkan nilai biaya yang tidak diketahui dengan constraint pendamping. Constraint ledger koperasi VQE juga menerima `opening_balance`. Lihat `supabase/migrations/20261230000000_cooperative_financial_legacy_import.sql`.
- Constraint riwayat kamar di VQE menerima `baseline_snapshot` dan `migration_baseline`. Lihat `supabase/migrations/20270109000000_boarding_room_history_baseline.sql`. Trigger `finance_expenses_link_category` masih ada di PTSAS dan tidak ada di VQE. Periksa `20270215000000_harden_reference_relationship_contract.sql` sebelum mengubahnya.
- Empat fungsi helper berpindah dari public ke private. Tiga signature RPC LMS lama masih ada di PTSAS dan tidak ada di VQE. Periksa consumer versi lama sebelum penghapusan. Sebanyak 87 fungsi dengan signature yang sama memiliki definisi berbeda. Salah satunya, `assert_donation_admin(uuid, uuid)`, juga memiliki perbedaan hak EXECUTE untuk `service_role`. Hash yang berbeda belum membuktikan penyebab masing-masing.
- Hak SELECT `service_role` pada `ppdb_onboarding_events` ada di VQE dan belum ada di PTSAS. Lihat `supabase/migrations/20270225000000_restore_idempotency_for_generated_identifiers.sql`.

## Langkah promosi

1. Ambil backup PTSAS melalui prosedur yang disetujui dan buktikan restore pada lingkungan terisolasi. Backup CI memakai database sintetis dan belum membuktikan pemulihan PTSAS.
2. Pada salinan tersebut, evaluasi 77 versi berdasarkan dependency, termasuk 49 versi sebelum batas ledger. Tinjau backfill, lock, perubahan RPC, dan kemungkinan data lama melanggar constraint. Lihat [triase migrasi](PTSAS_PRODUCTION_PENDING_MIGRATION_TRIAGE_2026-12-14.md).
3. Jalankan rehearsal sesuai urutan yang telah ditinjau, bandingkan katalog hasilnya dengan VQE, dan jalankan uji API, RBAC, serta isolasi tenant. Siapkan rollback dan rekonsiliasi ledger berdasarkan hasil aktual.
4. Promosikan hanya setelah pengujian lokal dan VQE serta bukti pemulihan selesai. Tidak ada perubahan pada PTSAS atau VQE dalam pemeriksaan ini.

Run [CI 49179651543](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49179651543) pada head tersebut lulus 3 dari 3 job. Rehearsal CI memakai baseline historis sintetis, sehingga hasilnya belum menggantikan rehearsal pada salinan PTSAS saat ini.

## Pemeriksaan kontrak RPC dan katalog Tahfidz di VQE

- [SQL kontrak RPC](SUPABASE_RPC_CONTRACTS_READ_ONLY.sql) membaca nama, argumen, dan izin EXECUTE efektif dari katalog public. `scripts/audit-supabase-rpc-contracts.mjs` membandingkannya dengan panggilan statis pada `server.ts` dan `src/server`.
- Pada source tersebut ditemukan 173 nama RPC dan 180 bentuk panggilan dengan argumen yang dapat diperiksa. Semua nama ditemukan di VQE, memiliki EXECUTE untuk `service_role`, dan memiliki signature dengan nama argumen yang sesuai. Empat lokasi adalah helper penerus dengan nama dinamis. Panggilan literal dan percabangan nama yang dapat ditelusuri sudah diperiksa.
- Pemeriksaan negatif dengan katalog sintetis yang menghapus satu fungsi dan menambah satu argumen wajib menghasilkan dua temuan serta exit code 1. Pemeriksaan ini belum membuktikan tipe nilai, perilaku fungsi, pemilihan overload oleh PostgREST, atau izin pengguna akhir.
- Seluruh 114 entri Surah VQE sama dengan seed source untuk nomor, nama, dan jumlah ayat. Totalnya 6.236 ayat. Seluruh 191 tabel public VQE mengaktifkan RLS dan FORCE RLS.
- Untuk mengulang audit RPC, simpan nilai JSON `contracts` dari hasil SQL sebagai berkas lokal, lalu jalankan `node scripts/audit-supabase-rpc-contracts.mjs <contracts.json>` dari root repository. Berkas tersebut hanya memerlukan metadata katalog.

## Verifikasi langsung tambahan

Pada 15 Desember, hasil katalog dibandingkan ulang melalui transaksi PostgreSQL `READ ONLY` dengan TLS dan verifikasi CA. Semua kategori dan sidik yang tercatat dalam laporan ini cocok dengan hasil pembacaan ulang. Ledger langsung menunjukkan 100 versi PTSAS, 77 belum tercatat, tiga nama kosong, dan tidak ada versi atau nama nonkosong yang bertentangan dengan source. VQE tetap cocok 177/177.

Pemeriksaan metadata `pg_proc`, `pg_namespace`, dan `has_function_privilege` menemukan empat helper `SECURITY DEFINER` dengan akses efektif `authenticated` dan `USAGE` schema di masing-masing lingkungan. Tidak ada akses `anon` dalam hasil ini.

- PTSAS memakai `public.current_app_role()`, `public.current_tenant_id()`, `public.has_module_access(text)`, dan `public.is_tenant_admin()`.
- VQE memakai keempat helper yang sama pada schema `private`.
- Seluruhnya melaporkan `search_path=pg_catalog, public`. Akses EXECUTE saja belum membuktikan suatu fungsi aman atau terbuka melalui Data API. Uji konteks tenant dan kebijakan RLS tetap diperlukan.

SQL yang dapat dijalankan ulang tersedia di [pemeriksaan akses fungsi](SECURITY_DEFINER_EXECUTE_READ_ONLY.sql). Tidak ada fungsi aplikasi yang dieksekusi dan tidak ada baris aplikasi yang dibaca dalam pemeriksaan ini.
