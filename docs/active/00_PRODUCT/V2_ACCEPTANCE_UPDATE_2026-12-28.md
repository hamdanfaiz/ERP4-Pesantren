# Pembaruan bukti Goal V2 — 28 Desember 2026

## Cakupan pemeriksaan

Pemeriksaan ini mencatat CI terbaru untuk source PR #623 pada commit aplikasi `4486b32a4a67f5603aeb39933ae961aa128b0e5d`, ditambah pembacaan ledger migrasi VQE yang hanya membaca metadata. PR #623 masih terbuka sebagai draft dan belum merged. Dokumen ini tidak menyatakan environment Hostinger atau Production siap.

## CI pada source head

[Supabase database tests — run 52144924360](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52144924360) selesai sukses dengan tiga job:

- `Migrations, API auth, and pgTAP`: 92 langkah selesai sukses.
- `Verify NPM installation for customer environments`: 7 langkah selesai sukses.
- `Frontend build and Firebase bundle guard`: 147 langkah selesai sukses.

[PTSAS migration replay diagnostic — run 52144924409](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52144924409) juga berstatus sukses, dengan catatan penting di bawah.

## Gerbang pengembangan Accounting

CI pada Supabase lokal terisolasi menjalankan `npm run test:accounting:integration`, pgTAP, HTTP UAT pengadaan, tes refresh laporan, dan UAT browser. Data yang digunakan sintetis, dibuat dalam tenant uji dan dibersihkan oleh harness.

Bukti yang lulus mencakup:

- Posting jurnal seimbang, percobaan posting oleh pembuat ditolak sebelum persetujuan pemeriksa, retry idempoten, penolakan akses tenant lain, ledger, saldo, dan jurnal pembalik.
- Rekonsiliasi bank, pencocokan kelompok, penutupan periode, konsolidasi dua entitas, persetujuan laporan, dan simpan-baca snapshot laporan.
- Tab Neraca Saldo, Buku Besar dan Laporan Keuangan dapat dibuka; keluaran laporan memuat posisi keuangan, perubahan aset neto dan arus kas langsung. Perbandingan periode dan unduhan PDF/Excel lolos pemeriksaan format berkas.
- Pembaruan laporan setelah perubahan data, filter unit, penyegaran ledger, serta rancangan utang dari PO yang diterima tanpa posting jurnal otomatis.
- Suite database dan lintas modul pada workflow yang sama selesai sukses.

Karena skenario minimum Area 3, kontrol akses negatif, simpan-baca, pembalikan, ekspor dan integrasi rancangan utang kini memiliki bukti CI pada source head ini, status **pengembangan Area 3 Accounting berubah menjadi Lulus**. Status ini terbatas pada gerbang pengembangan otomatis. **Penerimaan lembaga tetap terbuka**: angka, konfigurasi, dan migrasi VQE/Hostinger belum dibuktikan pada environment tujuan, serta akuntan belum memberikan penerimaan.

## Catatan replay migrasi

Kesimpulan job replay perlu dibaca dengan batas berikut:

- Jalur replay tanpa jembatan sintetis berhenti pada `20270412000000_align_superadmin_operational_module_guards.sql`, dengan pesan bahwa fragmen RBAC yang diharapkan pada `public.manage_ga_inventory_item(uuid,uuid,jsonb)` ditemukan `0` kali.
- Eksperimen jembatan lokal untuk fungsi General Affairs dan Marketplace melanjutkan replay sintetis; pemeriksaan urutan ketat dan suite tes database sesudahnya lulus.
- Maka status workflow `success` **tidak membuktikan replay source tanpa jembatan berhasil**. Rehearsal masih memiliki ketergantungan pada jembatan lokal yang tercatat. Ketidakcocokan ini perlu ditinjau sebelum menjadikan urutan migrasi sebagai bukti kesiapan cutover.
- Job ini bukan restore Production dan tidak menulis ke VQE atau PTSAS. Hasil backup/restore di dalamnya memakai database lokal dan tenant sintetis.

## Ledger VQE, pembacaan baca-saja

Pembacaan terbaru melalui Supabase MCP ke staging VQE `vqemuyzveuirlkvdggjd`, dibandingkan dengan file migrasi pada source head PR #623:

| Sumber | Entri | Versi terakhir |
|---|---:|---|
| Ledger VQE | 283 | `20270730000000` |
| Source PR #623 | 334 | `20270918000000` |

Seluruh 283 versi ledger VQE ditemukan dengan nama yang cocok di source. Tidak ditemukan versi VQE tambahan atau nama yang berbeda. **51 versi source belum ada di ledger VQE**, mulai `20270731000000` sampai `20270918000000`. Pemeriksaan hanya membaca ledger; tidak ada migrasi diterapkan, flag diubah, atau data aplikasi dibaca.

## Status penerimaan yang dihitung

- Pengadaan dan Dapur kini juga memenuhi gerbang pengembangan pada CI source head yang lulus; source setelahnya pada commit `a9f1446` hanya mengubah dokumentasi.
- Pengembangan: **5 dari 29 area (17,2%)** lulus gerbang pengembangan; 24/29 masih parsial.
- Penerimaan lembaga: **0 dari 29 area (0%)** diterima.
- Ini bukan persentase semua baris kode dan bukan persentase kesiapan deploy. Gerbang lintas area, environment tujuan, replay migrasi, dan UAT pemilik proses tetap perlu ditutup sebelum Goal V2 selesai.

## Gerbang pengembangan Pengadaan dan Dapur

Run [Supabase database tests](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52144924360) pada source head `4486b32` berstatus sukses. Commit `a9f1446` sesudahnya hanya berisi perubahan dokumentasi, sehingga source aplikasi yang diperiksa tidak berubah.

- Pengadaan: CI menguji pemisahan requester/reviewer, izin, isolasi tenant, retry idempoten, persetujuan, penerbitan pesanan, penerimaan parsial dan akhir, pembaruan stok, serta PO diterima yang muncul sebagai rancangan utang Accounting tanpa posting otomatis.
- Dapur: CI menguji referensi kategori Kitchen, stok Kitchen tidak tampil atau memengaruhi mutasi Facilities, transfer bahan dengan audit/idempotensi, peralatan tetap di Facilities, resep/menu, kebutuhan bahan, produksi terencana/aktual, penolakan lintas tenant/role, tinjauan alergen, serta cetak laporan pada lebar desktop dan mobile.
- Kedua status hanya lulus pada gerbang pengembangan. Migrasi serta referensi Kitchen yang belum tercatat di VQE berarti runtime staging belum tervalidasi; tidak ada perubahan live dilakukan.

Perubahan file register pada commit dokumentasi setelah source head tersebut belum tercakup dalam run CI di atas. Semua job setelah commit dokumentasi perlu dilihat ulang jika branch diperbarui.
