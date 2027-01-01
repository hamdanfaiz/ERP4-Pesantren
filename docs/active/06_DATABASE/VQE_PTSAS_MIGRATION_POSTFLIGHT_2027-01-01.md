# Postflight migrasi VQE dan PTSAS — 1 Januari 2027

## Ringkasan

Seluruh migrasi source yang tersedia pada branch `main` sudah diterapkan pada kedua proyek. Pemeriksaan ledger setelah penerapan tidak menemukan versi source yang tertunda.

| Proyek | Ledger sebelum penerapan | Migrasi diterapkan | Ledger sesudah penerapan | Status |
|---|---:|---:|---:|---|
| VQE staging `vqemuyzveuirlkvdggjd` | 283 | 58 | 341 | 0 pending |
| PTSAS `ptsasgdvgrbdtgyqieie` | 178 | 163 | 341 | 0 pending |

Versi terbaru pada kedua proyek adalah `20270925000000_communication_ticket_assignment`. Penerapan memakai Supabase CLI 3.8.0. Tidak ada seed tambahan atau perubahan role yang dijalankan.

## Gerbang Production dan pemulihan

- Sebelum migrasi PTSAS, dibuat snapshot terenkripsi yang mencakup schema aplikasi, Auth, Storage, dan ledger migrasi. Snapshot dipulihkan pada PostgreSQL lokal terisolasi sebelum perubahan Production.
- Pemeriksaan pemulihan menemukan 229 tabel baseline. Tidak ada tabel baseline yang hilang; definisi kolom tetap cocok; fingerprint baris lama `finance_ledger` cocok dengan snapshot.
- Setelah migrasi, audit PTSAS menemukan sembilan tabel dengan penambahan kolom saja dan empat tabel dengan perubahan baris yang diharapkan: `tenant_naming_series`, `tenant_reference_items`, `storage.buckets`, serta `supabase_migrations.schema_migrations`. Tidak ditemukan tabel lain yang berubah di luar ekspektasi.
- VQE mempertahankan dua objek Storage yang sudah ada. PTSAS tidak memiliki objek Storage sebelum maupun sesudah migrasi.

## Pemeriksaan setelah penerapan

| Pemeriksaan | VQE | PTSAS |
|---|---:|---:|
| Versi ledger source | 341 | 341 |
| Migrasi pending | 0 | 0 |
| Tabel `public` | 314 | 314 |
| Tabel `public` tanpa RLS dan FORCE RLS | 0 | 0 |
| Indeks invalid | 0 | 0 |
| Tabel Accounting utama | Ada | Ada |

Tabel Accounting utama yang diperiksa meliputi `finance_ledger`, `accounting_accounts`, `accounting_journals`, dan `accounting_journal_lines`.

PTSAS memiliki tiga versi ledger lama yang nama historisnya kosong. Versi-versi tersebut terdapat di source; nama tidak diubah karena bukan penghalang migrasi. Masing-masing proyek juga memiliki tiga constraint Finance Budget berstatus `NOT VALID`; pemeriksaan menemukan nol baris pelanggar pada constraint tersebut. Satu constraint internal Realtime terpisah adalah milik platform Supabase.

## Batas hasil

Penerapan database ini tidak mengubah source aplikasi, feature flag runtime, maupun deployment Hostinger. Source V2 dan navigasi saat ini berada pada `main`; pemeriksaan tampilan langsung dan penerimaan operator tetap dicatat terpisah dari hasil migrasi database. Data dummy tidak ditambahkan ke PTSAS.

Rekonsiliasi sebelum migrasi tetap tersedia pada [VQE_STAGING_RECONCILIATION_2027-01-01.md](VQE_STAGING_RECONCILIATION_2027-01-01.md); dokumen itu adalah baseline pra-migrasi dan angka pending di sana telah digantikan oleh postflight ini.
