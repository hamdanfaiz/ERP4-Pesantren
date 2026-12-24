# Pembaruan bukti Goal V2 — 24 Desember 2026

## Source dan CI

`main` berada pada commit `5a243da7644f86de282b3d70a8cc902cb175f0ec`, hasil merge PR #624. PR tersebut menambahkan migrasi forward-only `20270906120000_accounting_expense_duplicate_index_cleanup.sql` untuk menghapus indeks unik duplikat pada `finance_expenses` setelah constraint canonical tervalidasi.

Pada head PR sebelum merge (`6c5e4a54247dfacc792b528690028b1f48b01b56`), seluruh job berikut lulus:

- [Supabase database tests, run #4117](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51551101342), termasuk replay baseline, migrasi, pgTAP, API, UAT sintetis, dan build.
- [PTSAS synthetic migration replay, run #318](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51551101695).

Tes lokal pada branch juga lulus untuk manifest rehearsal, urutan strict rehearsal, inventaris migrasi, dan `git diff --check`. CI menjalankan preflight dan pgTAP dengan dependency lengkap; worktree lokal ini tidak memiliki `dotenv`, Supabase CLI atau Docker sehingga kedua jenis tes tersebut tidak dijalankan secara lokal.

## Pemeriksaan VQE secara baca-saja

Ledger VQE `vqemuyzveuirlkvdggjd` saat pemeriksaan memuat **283 migrasi** dan berakhir pada `20270730000000`. `main` pada commit di atas memuat **322 berkas migrasi**. Maka ada **39 versi source sesudah ledger VQE** yang belum tercatat, mulai `20270731000000` sampai `20270906120000`. Perhitungan ini membandingkan versi dan tidak membuktikan DDL pada seluruh objek telah sama atau aman diterapkan tanpa rehearsal.

Katalog PostgreSQL VQE mengonfirmasi dua indeks valid pada `finance_expenses`:

| Objek | Definisi | Constraint-backed |
|---|---|---|
| `accounting_finance_expenses_tenant_id_idx` | UNIQUE `(tenant_id, id)` | Tidak |
| `finance_expenses_tenant_id_id_key` | UNIQUE `(tenant_id, id)` | Ya, constraint unik canonical |

Keduanya memiliki key yang sama. Pemeriksaan sebelumnya menemukan foreign key tenant menggunakan constraint canonical. PR #624 mempertahankan constraint tersebut dan menolak penghapusan bila constraint tidak valid, indeks tambahan dimiliki constraint, atau bentuk indeks berbeda. Pemeriksaan baca-saja ini hanya membaca katalog, bukan baris transaksi.

**Migrasi PR #624 belum diterapkan ke VQE atau Production.** Karena itu indeks duplikat dan 39 migrasi yang belum tercatat tetap merupakan keadaan database VQE saat ini. Merge GitHub membuktikan source masuk `main`; itu bukan bukti deployment ataupun penerapan database.

## Dampak pada penerimaan V2

PR #624 memberi bukti pengembangan untuk satu optimasi Accounting dan guard migrasinya. Ini tidak menutup penerimaan Accounting secara keseluruhan: rekonsiliasi jurnal dan laporan, penerimaan akuntan, cetak fisik, deployment, dan penerimaan lembaga tetap perlu dicatat pada register. Area V2 lain juga tetap mengikuti skenario dan bukti masing-masing.

Inventaris risiko 38 migrasi pada tinjauan 23 Desember adalah snapshot source sebelum PR #624. Jangan memakai hitungan kategori lamanya untuk mengklaim tinjauan penuh atas 39 migrasi saat ini; migrasi cleanup baru hanya berisi pemeriksaan katalog dan penghapusan satu indeks non-constraint.
