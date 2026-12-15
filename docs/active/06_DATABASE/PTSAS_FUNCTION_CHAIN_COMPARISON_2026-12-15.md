# Perbandingan rantai fungsi PTSAS — 15 Desember 2026

## Hasil

Pembacaan katalog PTSAS dibandingkan dengan replay sumber bersih pada [workflow 49463336439](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49463336439), commit `ff8267ab34c6771ad4f55b8b860ef18d3ca4c8fe`. Pemeriksaan mencakup 13 signature fungsi terkait urutan migrasi. Dua definisi cocok, tujuh berbeda, dan empat belum ada di PTSAS. Hak EXECUTE untuk fungsi yang ada sesuai dengan sumber pada tiga role yang diperiksa. Seluruh fungsi yang ada menolak EXECUTE untuk `anon` dan `authenticated`.

| Fungsi | Definisi PTSAS terhadap sumber |
| --- | --- |
| `manage_cooperative_supplier_pre_payload_guard` | Berbeda |
| `manage_cooperative_supplier` | Berbeda |
| `manage_ga_inventory_item_with_legacy_code` | Berbeda |
| `manage_ga_inventory_item` | Berbeda |
| `manage_marketplace_product_pre_payload_guard` | Belum ada |
| `manage_marketplace_product_with_legacy_sku` | Berbeda |
| `manage_marketplace_product` | Cocok |
| `manage_waqf_asset_pre_payload_guard` | Belum ada |
| `manage_waqf_asset_with_legacy_code` | Berbeda |
| `manage_waqf_asset` | Cocok |
| `record_donation_pre_payload_guard` | Belum ada |
| `record_donation_with_naming_series` | Belum ada |
| `record_donation` | Berbeda |

## Cara membaca

Sidik MD5 dihitung dari `pg_get_functiondef` untuk mendeteksi perbedaan teks definisi. Perbedaan dapat berasal dari perubahan perilaku atau perbedaan teks. Tinjau definisi dan dependensi pada salinan sebelum menyusun perbaikan. Fungsi utama yang cocok tetap dapat memanggil fungsi internal yang berbeda.

[SQL baca-saja](../../../scripts/fixtures/operational-function-chain-fingerprints.sql) menghasilkan JSON berisi nama, keberadaan, sidik definisi, dan hak EXECUTE. Query tidak membaca baris aplikasi atau mengembalikan isi fungsi. Simpan array JSON hasilnya secara privat. Artefak `source-function-fingerprints.json` dari workflow berisi hasil replay bersih. Bandingkan dengan:

```text
node scripts/compare-operational-function-fingerprints.mjs source-function-fingerprints.json ptsas-function-fingerprints.json
```

Kode keluar 2 menandakan perbedaan. Pastikan kedua hasil berasal dari versi source dan target yang ditinjau. Pemeriksaan ini belum membuktikan kesetaraan perilaku, data, maupun pemulihan cadangan.

## Implikasi migrasi

Simulasi ledger menunjukkan migrasi lama dapat menimpa pembungkus yang lebih baru. Rantai yang perlu ditinjau mencakup inventaris GA, Marketplace, pemasok Koperasi, aset Wakaf, dan Donasi. Lihat [rencana pemulihan](PTSAS_BACKUP_RESTORE_REHEARSAL_2026-12-15.md). Jangan menerapkan bridge eksperimen ke PTSAS tanpa backup, restore, dan pengujian pada salinan aktual. Tidak ada perubahan Production dalam pemeriksaan ini.

