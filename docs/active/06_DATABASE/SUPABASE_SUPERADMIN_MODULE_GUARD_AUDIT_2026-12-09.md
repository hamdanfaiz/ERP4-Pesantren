# Audit konsistensi override modul SuperAdmin — 9 Desember 2026

## Ruang lingkup dan batas

Audit ini membandingkan baseline RBAC aplikasi dan fungsi PostgreSQL yang aktif di Supabase VQE staging (`vqemuyzveuirlkvdggjd`). Semua pembacaan database pada audit ini hanya membaca katalog fungsi dan metadata ledger. Tidak ada data aplikasi yang dibaca atau diubah; tidak ada perubahan staging maupun Production.

PTSAS Production (`ptsasgdvgrbdtgyqieie`) tidak diperiksa dalam audit ini dan tetap tidak disentuh.

## Acuan perilaku

- `src/rbac.ts`: `ROLE_MODULES.SuperAdmin` mencakup seluruh modul; `isModuleAccessible()` langsung mengizinkan SuperAdmin sebelum memeriksa override akun; `isRolePermissionAllowed()` juga mengembalikan akses SuperAdmin setelah role/tab induk tervalidasi.
- `supabase/migrations/20270410000000_pegawai_operational_rbac.sql`: `private.has_module_access()` memberi SuperAdmin akses modul setelah pemeriksaan akun aktif dan tenant aktif, sebelum memeriksa override per pengguna.
- Karena itu, fungsi RPC yang menerima `admin` dan `super_admin` tidak seharusnya menolak SuperAdmin hanya karena `module_permissions` tenant bernilai false/null, kecuali ada batas khusus yang terdokumentasi untuk fungsi tersebut.

## Temuan terkonfirmasi di VQE

Ledger VQE saat dibaca berisi **172 migrasi**, versi terbaru `20270410000000`. Pembacaan read-only terbaru pada 9 Desember mengonfirmasi angka itu belum berubah. Repo lokal kini memiliki dua migrasi tambahan yang belum tercatat di VQE: `20270411000000_align_operational_admin_module_guards.sql` dan `20270412000000_align_superadmin_operational_module_guards.sql`.

Definisi fungsi aktif di VQE menunjukkan pola akses modul yang tidak konsisten dengan baseline SuperAdmin:

| Modul | Fungsi aktif yang perlu ditangani | Bukti sumber fungsi awal/terakhir yang relevan |
| --- | --- | --- |
| Laundry dan pemesanan fasilitas | `assert_tenant_laundry_admin`, `assert_facility_booking_admin` | VQE menunjukkan `assert_tenant_laundry_admin` tanpa bypass SuperAdmin dan `assert_facility_booking_admin` memeriksa override `ga`/`boarding` tanpa cabang SuperAdmin. Source awal: `20270410000000_pegawai_operational_rbac.sql`; perbaikan lokal untuk kedua guard sudah ada di `20270411000000_align_operational_admin_module_guards.sql`. |
| Kesehatan/UKS | `manage_healthcare_record`, `create_healthcare_visit`, `create_healthcare_medicine`, `adjust_healthcare_stock`, `import_legacy_healthcare` | Fungsi aktif VQE membatasi `role IN ('admin','super_admin')` lalu menguji override `healthcare` langsung; ekspresi itu tidak memiliki pengecualian SuperAdmin. Source: `20261123000000_healthcare_runtime.sql`, diperbarui oleh `20261220000000_inventory_adjustment_payload_guard.sql` dan `20261221000000_healthcare_request_idempotency_guard.sql`. |
| Sarana & inventaris umum | `manage_ga_facility`, `manage_ga_inventory_item`, `manage_ga_inventory_item_with_legacy_code`, `adjust_ga_inventory_stock`, `import_legacy_ga_assets` | Fungsi aktif VQE membatasi `role IN ('admin','super_admin')` lalu menguji override `ga` langsung, tanpa bypass SuperAdmin. Source: `20261124000000_general_affairs_assets_runtime.sql`, `20261220000000_inventory_adjustment_payload_guard.sql`, `20261222000000_ga_inventory_event_payload_guard.sql`, dan wrapper penomoran pada `20270222000000_extend_naming_series_business_identifiers.sql`. |
| Marketplace | `assert_marketplace_writer` dan empat worker `*_pre_payload_guard` untuk produk, stok, pesanan, serta transisi pesanan | Guard dan worker VQE menguji override `marketplace` setelah whitelist admin/SuperAdmin tanpa cabang SuperAdmin. Source: `20261125000000_marketplace_runtime.sql` dan `20261213000000_marketplace_mutation_payload_guard.sql`. |

Temuan di atas menunjukkan risiko **penolakan akses SuperAdmin** (availability/RBAC consistency), bukan bukti akses lintas-tenant. Tenant aktif dan pasangan tenant/pengguna tetap diperiksa pada fungsi-fungsi tersebut.

## Kandidat yang perlu ditinjau sebelum perubahan

Katalog VQE juga menunjukkan pemeriksaan `module_permissions` tanpa cabang SuperAdmin yang tampak jelas di fungsi berikut. Sebelum mengubahnya, cocokkan kontrak role, `p_expected_role`, aturan role-specific, pemanggil API, dan fungsi dasar yang didelegasikan:

- CBT: `create_cbt_exam`, `upsert_cbt_question`, `save_cbt_tenant_settings`, `import_legacy_cbt_questions`, `import_legacy_cbt_settings`.
- LMS: `grade_lms_submission`, `manage_lms_catalog`, `import_legacy_lms_catalog`.
- Akademik: `save_academic_record`, `import_legacy_academic_records`.
- PPDB: `update_ppdb_candidate_guarded`, `update_ppdb_candidate_guarded_base`.
- Alumni: `upsert_alumni_tracer_response`.

Daftar ini bukan keputusan untuk menambah akses: semua fungsi tersebut harus ditinjau bersama validasi role dan API caller sebelum dianggap sebagai bug.

## Rencana tindak lanjut aman

1. Pertahankan migrasi `20270411000000` sebagai perubahan lokal yang belum dipromosikan; uji pgTAP/CI dan cocokkan semua isi SQL terhadap VQE sebelum rehearsal.
2. Untuk temuan terkonfirmasi, buat perubahan versioned kecil yang mempertahankan pemeriksaan tenant, role, validasi payload, idempotency, dan hak eksekusi service-role; hanya semantik override SuperAdmin yang diselaraskan dengan helper kanonis.
3. Tambahkan pgTAP untuk role Admin (tanpa override, deny eksplisit, nilai malformed) serta SuperAdmin (override deny/null), dan pastikan role lain tetap ditolak.
4. Jalankan CI lengkap sebelum menerapkan perubahan ke VQE. Setelah staging teruji, rekonsiliasi DDL/ledger dan backup-restore Production secara terpisah sebelum menyiapkan rilis Production.

## Bukti dan status

- VQE dibaca melalui konektor Supabase `Primary`, project ref `vqemuyzveuirlkvdggjd`.
- Ledger VQE: 172 versi, terakhir `20270410000000`.
- Tidak ada query baris data aplikasi, tidak ada perubahan schema/ledger, tidak ada flag yang diaktifkan, dan tidak ada deployment.
- Production tidak disentuh.

## Pembaruan setelah peninjauan kontrak fungsi — 9 Desember 2026

Peninjauan fungsi aktif di VQE mengonfirmasi kandidat sebelumnya juga perlu diselaraskan dengan baseline SuperAdmin. Pembatasan role khusus dipertahankan; perubahan hanya melewati override modul untuk `super_admin`.

| Area | Fungsi | Perilaku yang dipertahankan |
| --- | --- | --- |
| Kesehatan/UKS | `manage_healthcare_record`, `create_healthcare_visit`, `create_healthcare_medicine`, `adjust_healthcare_stock`, `import_legacy_healthcare` | Role, tenant aktif, validasi data, idempotensi dan batas record tetap diperiksa. |
| Sarana/inventaris umum | `manage_ga_facility`, `manage_ga_inventory_item`, `manage_ga_inventory_item_with_legacy_code`, `adjust_ga_inventory_stock`, `import_legacy_ga_assets` | Pembatasan Admin/SuperAdmin dan validasi inventaris tetap berlaku; bypass hanya pada override `ga`. |
| Marketplace | `assert_marketplace_writer` dan empat fungsi `*_pre_payload_guard` untuk produk, stok, pesanan, dan transisi | Daftar role serta tenant tetap diperiksa; bypass hanya pada override `marketplace`. |
| CBT | `create_cbt_exam`, `upsert_cbt_question`, `save_cbt_tenant_settings`, `import_legacy_cbt_questions`, `import_legacy_cbt_settings` | Seluruh fungsi tetap Admin/SuperAdmin; peserta dan role lain tidak mendapat hak tulis tambahan. |
| LMS | `grade_lms_submission`, `manage_lms_catalog`, `import_legacy_lms_catalog` | Hak Ustadz pada penilaian/katalog dan daftar tindakan yang diizinkan tetap sama; yang mendapat bypass hanya SuperAdmin. |
| Akademik | `save_academic_record`, `import_legacy_academic_records` | Hak Ustadz dan batas unit tetap dipertahankan. Nilai override bukan boolean ditolak secara aman, bukan dipaksa cast. |
| PPDB | `update_ppdb_candidate_guarded`, `update_ppdb_candidate_guarded_base` | Role Admin/SuperAdmin dan batas tenant tetap; nilai override bukan boolean gagal tertutup. |
| Alumni | `upsert_alumni_tracer_response` | Pencocokan `p_expected_role` tetap wajib; hanya penolakan override Alumni untuk SuperAdmin yang dilewati. |

### Perubahan lokal dan bukti

- Migration lokal `20270412000000_align_superadmin_operational_module_guards.sql` menargetkan 28 fungsi. Ia membaca definisi dengan `pg_get_functiondef`, mengganti satu fragmen yang telah ditentukan, menjalankan definisi hasilnya, lalu memastikan fragmen baru muncul tepat sekali. Migration berhenti dengan SQLSTATE `55000` jika fungsi/fragmen tidak cocok. Seluruh patch berada dalam satu transaksi sehingga drift membatalkan batch.
- Pemeriksaan `SELECT` baca-saja terhadap VQE menemukan seluruh 28 fungsi dan tepat satu fragmen lama pada setiap fungsi. Pemeriksaan ini hanya mencocokkan katalog fungsi; migration belum dijalankan dan tidak membuktikan SQL hasil transformasi telah dikompilasi PostgreSQL.
- Migration tidak mengubah RLS, tenant, payload, alur transaksi, tabel, maupun hak `EXECUTE`. Untuk Akademik dan PPDB, JSON override non-boolean kini ditolak eksplisit agar selaras dengan helper kanonis.
- `supabase/tests/pegawai_operational_rbac.test.sql` kini merencanakan 53 assertion. Tambahan pgTAP membuktikan Admin yang menolak modul tetap ditolak; SuperAdmin melewati override dan mencapai validasi bisnis berikutnya; Pegawai tidak memperoleh hak Marketplace.
- `scripts/test-migration-preflight.mjs` kini mengharapkan 174 migration lokal dan 127 migration pending pada simulasi snapshot Production lama; target/fail-closed check untuk seluruh 28 fungsi ditambahkan.
- Lulus lokal setelah perubahan: `npm run test:migration-preflight`, `npm run test:rbac-permissions`, `npm run test:supabase-runtime-no-firebase`, dan `git diff --check`.
- PostgreSQL lokal belum tersedia (Docker, `psql`, `pg_prove` tidak ditemukan). Karena itu, 53 pgTAP assertion belum dieksekusi dan validitas kompilasi PL/pgSQL hasil migration belum terkonfirmasi. CLI Supabase tersedia; hanya dokumentasi `db lint --help` yang dibaca, bukan lint atau koneksi database.
- Konektor MCP staging tetap read-only. Tidak ada migration, ledger, data aplikasi, flag, Auth, Storage, atau deployment staging yang diubah. PTSAS Production tidak dibaca atau diubah.

### Status dan langkah berikutnya

- Audit kandidat CBT, LMS, Akademik, PPDB, dan Alumni kini mengonfirmasi ketidakselarasan baseline SuperAdmin pada fungsi yang disebutkan di atas. Ini bukan bukti akses lintas-tenant atau pengujian semua pemanggil API.
- Jangan menerapkan migration ke VQE sampai pgTAP/CI dapat menjalankan SQL terhadap PostgreSQL terisolasi dan definisi fungsi hasil transformasi tervalidasi.
- Setelah lulus, lakukan preflight staging dan uji simpan/baca serta penolakan role di preview. Production tetap memerlukan rekonsiliasi DDL/ledger, urutan migration, dan bukti backup-restore sebelum rilis.
- Estimasi keseluruhan tetap **sekitar 82% source/runtime** dan **sekitar 55% UAT/handoff/cutover**; migration lokal yang belum dijalankan tidak menaikkan persentase.

## Pembaruan setelah CI — 9 Desember 2026

- Migration `20270411000000` dan `20270412000000`, perubahan pgTAP, serta preflight dipush ke PR #320 pada commit `d553405051dfa37133726c0b03192b654428c84d`.
- CI GitHub Actions run `48221793118` lulus 3/3 job. Replay baseline Production sintetis berhasil; job database menjalankan migration pada Supabase lokal terisolasi dan meluluskan tes pgTAP, API/isolasi tenant, Storage, serta rehearsal backup/restore lokal. Build frontend/Firebase guard dan instalasi NPM pelanggan juga lulus.
- Ini menutup gap “belum diuji terhadap PostgreSQL” untuk replay lokal sintetis. Itu tidak membuktikan DDL PTSAS, restore Production, atau UAT UI pada preview PR.
- VQE tetap read-only dan ledger terakhir tetap pada `20270410000000`; dua migration baru belum diterapkan di staging. PTSAS Production tidak dibaca atau diubah.
- PR #320 tetap open/draft sampai preview head baru dan UAT role/API yang relevan tersedia. Progress keseluruhan sekarang **sekitar 86% source/runtime** dan **sekitar 60% UAT/handoff/cutover**.
