# Snapshot Ledger Migrasi Production — 6 Desember 2026

## Tujuan dan batas pemeriksaan

Snapshot ini memperbarui **metadata versi dan nama migrasi** untuk membantu handoff kepada tim backend. Pemeriksaan hanya memakai daftar migrasi source dan operasi Supabase baca-saja, termasuk query SELECT pada supabase_migrations.schema_migrations; tidak membaca DDL atau baris data aplikasi dan tidak mengubah migrasi, database, feature flag, Auth, Storage, atau deployment.

## Hasil perbandingan

Source adalah 171 file `supabase/migrations/*.sql` pada head PR #320 `b0479dfdd8913569866f8916c487ad3114f92572`.

| Lingkungan | Project ref | Status proyek | Entri ledger | Pasangan versi/nama cocok source | Source belum tercatat | Nama ledger kosong |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| VQE staging | `vqemuyzveuirlkvdggjd` | `ACTIVE_HEALTHY` | 171 | 171/171 | 0 | 0 |
| PTSAS Production | `ptsasgdvgrbdtgyqieie` | `ACTIVE_HEALTHY` | 100 | 97/100 | 71 | 3 |

Tiga versi PTSAS yang tidak memiliki nama adalah `20261205000000`, `20261206000000`, dan `20270118000000`. Ketiganya memiliki file source dengan nama; keberadaan versi saja tidak membuktikan SQL pada file terkait sudah diterapkan.

Tidak ditemukan versi Production di luar 171 versi source. Rincian 71 versi yang tidak tercatat serta penanda triase SQL-nya ada pada [inventaris triase statis 30 November](PTSAS_PRODUCTION_PENDING_MIGRATION_STATIC_TRIAGE_2026-11-30.md). Inventaris itu berisi daftar untuk investigasi, **bukan** daftar perintah migrasi.

Revalidasi baca-saja pada 6 Desember 2026 membandingkan seluruh versi/nama dari ledger PTSAS dengan 171 nama file migrasi pada source PR #320. Hasilnya tetap sama: 97 pasangan cocok, tiga baris pada versi yang sama tidak memiliki nama di ledger, 71 versi source belum tercatat, dan tidak ada versi ledger di luar source.

## Inventaris RLS dan grant tabel

Katalog PostgreSQL dibaca pada 6 Desember 2026. Semua relasi tabel publik yang dihitung mengaktifkan RLS dan FORCE RLS. Pemeriksaan grant langsung menemukan lima grant SELECT untuk authenticated di masing-masing proyek dan tidak menemukan grant tabel kepada PUBLIC atau anon.

| Lingkungan | Tabel/partisi publik | RLS nonaktif | FORCE RLS nonaktif | Policy | Grant langsung authenticated | Grant anon/PUBLIC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| VQE staging | 188 | 0 | 0 | 6 (5 authenticated, 1 postgres internal) | 5 SELECT | 0 |
| PTSAS Production | 162 | 0 | 0 | 5 (authenticated SELECT) | 5 SELECT | 0 |

Terdapat 26 lebih sedikit tabel/partisi publik di PTSAS daripada VQE. Perbedaan ini menguatkan kebutuhan rekonsiliasi DDL sebelum promosi; jumlah tabel saja tidak menunjukkan migrasi mana yang menyebabkan selisih. Sebanyak 157 relasi PTSAS dan 182 relasi VQE tidak memiliki policy. Karena tidak ada grant langsung browser role pada relasi tersebut, akses tabel langsung oleh anon/authenticated tertutup; layanan server istimewa tetap harus ditinjau per route dan fungsi.

Inventaris katalog ini bukan audit lengkap terhadap definisi view, hak EXECUTE fungsi, jalur server istimewa, atau Storage. RLS aktif sendiri tidak membuktikan setiap alur aplikasi tenant-safe.

## Arti hasil dan tindak lanjut

- VQE cocok dengan source pada metadata ledger saat diperiksa. Ini tidak membuktikan checksum, kesetaraan DDL, seluruh alur API, atau UAT setiap modul.
- PTSAS belum cocok dengan metadata source. Tiga nama kosong dan 71 versi source yang belum tercatat perlu ditinjau oleh pemilik database.
- Ledger tidak membuktikan apakah efek migrasi yang tidak tercatat sudah diterapkan manual. Sebelum menetapkan urutan promosi, tim backend perlu membandingkan DDL aktual dengan source, memetakan dependensi dan efek tiap migrasi, serta menunjukkan bukti backup dan restore yang berhasil.
- CI PR #320 menjalankan rehearsal pada database Supabase lokal terisolasi; hasil itu bukan backup/restore Production dan bukan izin untuk menerapkan migrasi ke PTSAS.
- Jangan menjalankan `db push`, memperbaiki ledger, atau menerapkan migrasi Production berdasarkan snapshot ini saja.

## Bukti source

- Head PR #320: [`b0479df`](https://github.com/hamdanfaiz/ERP4-Pesantren/commit/b0479dfdd8913569866f8916c487ad3114f92572).
- Daftar versi/nama pada VQE dan PTSAS dibaca melalui konektor Supabase dengan operasi `list_migrations` pada 6 Desember 2026.
- Katalog database, DDL, dan record aplikasi tidak dibaca.

