# Audit navigasi dan operasi V2 — 1 Januari 2027

Audit terhadap source `main` `7cd65581ce344727e98a707e19130b2199aa81a9` untuk permintaan penamaan sidebar, hierarki bagian, persediaan Kitchen, kartu, dan posisi Fleet.

## Hasil audit

| Permintaan | Status source | Bukti |
|---|---|---|
| Finance & Budget ditampilkan sebagai Accounting | Sudah sesuai | `src/components/Sidebar.tsx` memakai label Accounting untuk `erp`; `src/App.tsx` juga menampilkan label modul Accounting. |
| Finance & Billing ditampilkan sebagai Finance | Sudah sesuai | `src/components/Sidebar.tsx` memakai label Finance untuk `finance`. |
| Accounting berada di Operations tepat di bawah Finance | Sudah sesuai | Urutan `MENU_GROUPS` di `src/components/Sidebar.tsx`: Finance, Accounting, Communications, Clinic, Canteen, Laundry, Kitchen, Fleet & Logistics. |
| Kitchen sejajar dengan Laundry, Canteen, dan Clinic | Sudah sesuai | Semua berada di grup Operations pada `src/components/Sidebar.tsx`. |
| Facilities tetap terpisah dari operasi konsumsi dapur | Sudah sesuai | Facilities berada di grup Resource Management. |
| Finance tidak menampilkan daftar bagian tagihan yang panjang sebagai satu deret tab | Sudah sesuai | `src/lib/financeNavigation.ts` mengelompokkan Tagihan, Pembayaran, Pengeluaran, Buku & Rekonsiliasi, Laporan, dan Pengaturan. `src/pages/SupabaseFinanceManager.tsx` memakai `ERPSectionNavigation`. |
| Accounting memakai navigasi bertingkat yang responsif | Sudah sesuai | `src/components/AccountingWorkspace.tsx` menggunakan `ERPSectionNavigation`; `src/components/ERPHierarchicalNavigation.tsx` menyediakan kategori samping di layar lebar serta pemilih bagian/kategori pada layar sempit. |
| Persediaan bahan makanan dan bahan habis pakai Kitchen tidak bercampur dengan persediaan Facilities | Sudah sesuai di source dan migrasi | `src/components/GaKitchenWorkspace.tsx`, `src/server/supabaseGeneralAffairs.ts`, migration `20270815000000_separate_kitchen_consumables.sql`, dan `20270817000000_kitchen_inventory_categories.sql`. Peralatan dapur tetap berada pada Facilities; transfer stok memakai referensi barang yang sama dan proses terkontrol. |
| Kartu memakai desain yang disiapkan di luar sistem | Sudah tersedia | `src/components/PrintableCardsDialog.tsx` menerima dan menyimpan artwork, mengatur posisi field identitas, memilih desain tersimpan, lalu mencetaknya. Penyimpanan desain didukung migrations `20270816000000_printable_card_custom_artwork.sql`, `20270819000000_printable_card_design_library.sql`, dan `20270820000000_wallet_card_designs.sql`. |
| Fleet & Logistics dan Kitchen menjadi pintu masuk kerja yang terpisah | Sudah sesuai | Sidebar menempatkan keduanya di Operations; `src/pages/GaFleetPage.tsx` dan `src/pages/GaKitchenPage.tsx` membuka workspace masing-masing. Fasilitas dan peralatan tetap menggunakan sumber aset existing. |

Navigasi bertingkat yang sama juga digunakan pada akademik, asrama, CBT, Tahfidz, SDM, perpustakaan, PPDB, komunikasi, koperasi, alumni, donasi, pengadaan, dan pengaturan. Komponen mempertahankan filter izin saat membentuk opsi yang dapat dipilih.

## Pemeriksaan kompetitor dan keputusan posisi menu

- ePesantren menampilkan eAsset, eLaundry, eToko dan laporan keuangan sebagai kapabilitas tersendiri. Ini mendukung pemisahan area kerja yang jelas tanpa menggandakan sumber inventaris.
- Klasstra menawarkan transportasi/armada sebagai area kerja dengan rute, kendaraan, pengemudi, dan perawatan, serta menghubungkannya ke Inventory & Asset Management.
- Scool360 juga menampilkan Transportation dan Inventory sebagai kemampuan operasional terpisah.

Rekomendasi yang sudah tercermin dalam source: Finance, Accounting, Kitchen, dan Fleet & Logistics menjadi pintu masuk di Operations; Facilities tetap menjadi tempat aset fisik dan pemeliharaan. Stok bahan dapur tetap menjadi lingkup Kitchen dan tidak dipindah ke Facilities. Pembanding ini dipakai untuk keputusan navigasi dan pemisahan tugas, bukan untuk menyalin arsitektur kompetitor.

Referensi: [ePesantren — semua keunggulan](https://epesantren.co.id/semua-keunggulan/), [Klasstra — Transport & GPS Fleet Management](https://www.klasstra.com/product/features/transport-management), [Scool360 — Features](https://scool360.com/features).

## Pemeriksaan runtime staging dan lokal

Pemeriksaan baca-saja terbaru pada 1 Januari 2027 memastikan Hostinger staging `lightgreen-jay-425688.hostingersite.com` menunjuk ke VQE melalui `runtime-config.json` dan halaman publik dapat dimuat. `/build-info.json` yang diminta ulang dengan query cache-busting menghasilkan sidik sumber `85ad2d5fb8ec17821e14125cffda20b7835b92015e871b18822a8af579a428c9`, sama dengan build lokal dari `main`; sidik bagian aplikasi `fa0ea51d5e6875e03c6cb3002ba37b9d048cfded2790b2e3f6ff7574cf5a6602`, migrasi `3ae782290f315d271b417f5ba2370372a3ce0de9711642b50e83e29d08f68574`, dan konfigurasi `cced40f5f3f3fcf2b0fcd450c755a253fb77c249469e713ad01899660a47655` juga cocok dengan checkout `main`. Pembacaan tab fingerprint lama sebelumnya menampilkan nilai lain; verifikasi akhir memakai respons baru. Bagian lockfile masih berbeda (Hostinger `84956f87…`, lokal `ffc75d1e…`), sehingga paket yang dipakai builder hosting belum dipastikan identik.

Setelah ruang disk tersedia, `npm ci --ignore-scripts --no-audit --no-fund` berhasil memasang 662 paket. Build production lokal berhasil, dan `node scripts/build-source-fingerprint.mjs --check` memastikan sidik build cocok dengan source checkout. Preview lokal production build kini dimuat di `http://127.0.0.1:3007/` dan halaman publik terbuka di browser. Proses memakai nilai konfigurasi VQE yang diizinkan dari `.env` lokal hanya dalam environment proses; file maupun nilai rahasia tidak dimasukkan ke source atau ditampilkan. Login Admin lokal belum diuji.

Validasi di checkout ini lulus: build Vite/esbuild, TypeScript (`npm run lint`), pemeriksaan sidik build, coverage daftar tes CI, inventaris migrasi, migration preflight, skema API privat, laporan/perbandingan/ekspor Accounting, akrual, filter unit dan potongan Finance, tren arus kas dashboard, desain kartu cetak, field templat surat, tampilan laporan, kebutuhan bahan Kitchen, impor CSV Master Data, RBAC, konfigurasi runtime, serta pemeriksaan teks UI. Build mengeluarkan peringatan nonfatal Rollup tentang anotasi komentar dependency dan satu chunk PDF sekitar 1,46 MB; build tetap sukses.

Halaman publik dan fingerprint source aplikasi Hostinger kini terverifikasi cocok dengan `main`; sesi Admin UAT aktif di VQE. Sidebar menampilkan Finance dan Accounting di Operations, Kitchen dan Fleet & Logistics di Operations, serta Facilities di Resource Management. Dashboard, Finance, dan Accounting dapat dibuka. Percobaan pertama membuka Finance menampilkan banner pemulihan versi/koneksi; setelah Muat ulang aplikasi, Finance terbuka normal. Pada Accounting, COA, badan hukum dan periode tersedia, tetapi ringkasan menyatakan belum ada jurnal terposting. Tab Laporan menampilkan pesan belum ada templat disetujui; tombol Tampilkan laporan nonaktif dan rancangan `UAT V2 - Laporan Dasar 2026` masih berstatus Rancangan. Ini menunjukkan prasyarat data dan persetujuan laporan belum terpenuhi, bukan bukti bahwa komponen laporan hilang. Tidak ada data atau pengaturan yang diubah. Admin UAT belum menyelesaikan transaksi jurnal dan pratinjau/ekspor laporan; fingerprint lockfile masih berbeda dan perlu dijelaskan.

## Batas verifikasi

Ini audit source dan migrations, bukan klaim bahwa setiap akun/tenant sudah melalui UAT manual. CI untuk navigasi dan area-area tersebut tercatat dalam [register penerimaan V2](V2_ACCEPTANCE_REGISTER.md); hasil pada perangkat nyata dan pengalaman pengguna tetap perlu dinilai bila ada umpan balik baru. Uji operasional database terhadap VQE/PTSAS setelah seluruh migrations tercatat ada pada [postflight migrasi](../06_DATABASE/VQE_PTSAS_MIGRATION_POSTFLIGHT_2027-01-01.md).
