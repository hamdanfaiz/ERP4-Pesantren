# Audit Paritas Fitur Sarana & Prasarana — 30 November 2026

## Cakupan dan batas audit

Audit ini membaca source lokal pada branch `codex/rbac-user-feature-hierarchy-20261129`. Tidak ada perubahan kode, migrasi, data staging/Production, feature flag, commit, push, atau deployment. Ini adalah audit source, bukan UAT browser atau bukti bahwa runtime staging/Production berhasil.

Tujuan audit adalah memisahkan kemampuan Supabase yang benar-benar tersedia dari nama tab dan contoh lama. File legacy memuat data contoh serta state lokal; keberadaan tombol atau contoh record di sana tidak membuktikan backend persisten.

## Pemetaan tab aktif

| Tab | Source dan integrasi saat ini | Status yang dapat dibuktikan | Gap atau perhatian |
|---|---|---|---|
| Master Data | `src/pages/SupabaseGeneralAffairManager.tsx` menghubungkan katalog `facility_resource`, `ga_asset_category`, `ga_inventory_category`, dan `ga_inventory_unit` ke `SupabaseModuleReferenceSettings`. | Referensi tenant dapat dikelola menurut izin aset/inventaris. | Katalog ini bukan pengelolaan vendor/pemasok, daftar menu, rute kendaraan, atau tugas kebersihan. |
| Tiket & Pemeliharaan | Tab memuat `SupabaseBoardingFacilityOpsManager`, yang memanggil layanan Asrama melalui `src/services/boardingFacilityOpsApi` dan endpoint `/api/boarding/facility-ops*` di `server.ts`. | Catatan audit kebersihan dan tiket fasilitas memiliki alur Supabase, termasuk buat/selesaikan tiket. | Data dan izin menggunakan konteks fasilitas Asrama (`boarding.*`), bukan izin tindakan General Affairs yang mandiri. Asrama juga memiliki tab Fasilitas; tetapkan kepemilikan dan hindari dua pintu yang membingungkan. |
| Aset & Inventaris | `src/pages/SupabaseGeneralAffairsAssets.tsx`, `src/server/supabaseGeneralAffairs.ts`, endpoint `/api/ga/assets*` di `server.ts`, serta migration `supabase/migrations/20261124000000_general_affairs_assets_runtime.sql`. | Register aset, referensi kategori/unit, opname, disposisi, saldo dan mutasi inventaris, arsip, serta impor legacy memiliki jalur backend. Akses nilai, penanggung jawab, biaya, dan mutasi difilter terpisah. | Belum membuktikan penyusutan akuntansi atau siklus procurement. Data legacy harus diperlakukan sebagai sumber migrasi, bukan kebenaran tanpa rekonsiliasi. |
| Pemesanan Fasilitas | Tab memuat `FacilityBooking` dan memakai endpoint fasilitas yang digerbang oleh `SUPABASE_FACILITY_BOOKINGS_RUNTIME_ENABLED`. | Ada runtime pemesanan fasilitas tersendiri yang tenant-scoped menurut route/source audit sebelumnya. | Pemeriksaan ini tidak menguji konflik pemesanan, persetujuan, pembatalan, atau operasi staging. |
| Procurement | `GaLinkedPanel` menampilkan item pada/di bawah stok minimum dan menambah stok melalui `/api/ga/stock-adjustments`. | Peringatan restock dan mutasi stok operasional tersedia. | Ini bukan proses pengadaan: belum membuktikan permintaan, persetujuan, vendor, purchase order, penerimaan, invoice, atau pencocokan pembayaran. |
| Fleet & Logistik | `GaLinkedPanel` membaca register aset umum dan secara eksplisit menyatakan modul trip/logistik armada belum tersedia. | Aset dapat ditampilkan sebagai aset operasional. | Tidak ada bukti registrasi kendaraan/driver, jadwal, perjalanan, odometer, BBM, biaya, atau pemeliharaan armada khusus. |
| Housekeeping | Tab menggunakan `SupabaseBoardingFacilityOpsManager` yang sama dengan Tiket & Pemeliharaan. | Audit kebersihan fasilitas/kamar dapat dicatat melalui jalur operasi fasilitas Asrama. | Belum membuktikan penjadwalan tugas kebersihan, area dan checklist, petugas, inspeksi berulang, tindak lanjut, atau laporan kerja housekeeping. |
| Kitchen & Catering | `GaLinkedPanel` mengambil inventaris lalu memilih item dengan pencocokan teks kategori/nama/lokasi; penambahan stok dicatat sebagai mutasi inventaris. | Persediaan yang diasumsikan berkaitan dengan konsumsi dan restock dapat ditampilkan. | Filter berbasis nama tidak membentuk relasi kategori dapur yang kuat. Menu, resep, bahan baku per menu, jumlah porsi, jadwal makan, biaya per porsi, alergi, dan inspeksi keamanan pangan belum terbukti. |

## Temuan implementasi yang memengaruhi izin

- Tab aset, inventaris, pemesanan, pengadaan, fleet, dan kitchen disaring melalui `ga.tab.facilities`/`ga.tab.inventory` di `src/pages/SupabaseGeneralAffairManager.tsx`.
- Tiket/audit dan housekeeping menggunakan `boarding.tab.facility-ops`, `boarding.action.*`, dan `boarding.field.*` yang didefinisikan di `src/rbac.ts`; ini membuat akses fasilitas GA bergantung pada izin Asrama.
- API aset/inventaris memeriksa role Admin/SuperAdmin dan izin granular melalui `getGeneralAffairsReadAccess`, `projectGeneralAffairsSnapshot`, serta `requireGeneralAffairsPermission` di `src/server/generalAffairsPermissions.ts` dan `server.ts`.
- Source legacy `src/pages/GeneralAffairManagerLegacy.tsx` mempunyai `MOCK_PROCUREMENT`, `MOCK_FLEET`, `MOCK_HOUSEKEEPING`, `MOCK_KITCHEN`, dan `KITCHEN_AUDIT`, serta mengubah daftar melalui state lokal. Fitur contoh itu tidak boleh dinyatakan sebagai penyimpanan backend atau dijadikan sumber migrasi tanpa pemeriksaan data.

## Prioritas rekomendasi

1. Tetapkan pemilik data dan navigasi: operasi kamar/kebersihan/tiket Asrama, register aset dan inventaris GA, serta booking fasilitas. Putuskan apakah tab lintas modul merupakan pintasan ke sumber yang sama atau harus dihapus dari navigasi—jangan menggandakan record.
2. Sesuaikan RBAC dengan kepemilikan tersebut. Bila tiket/audit tetap dapat dibuka dari GA, definisikan izin baca/tulis lintas modul yang eksplisit dan uji penolakan akses; jangan mengandalkan nama tab untuk keamanan.
3. Perlakukan Procurement, Fleet, dan Kitchen sebagai **parsial**. Sebelum memperluas, periksa kebutuhan pada referensi AI Studio serta consumer Finance, Cooperative, Asrama, dan katalog tenant yang sudah ada.
4. Baru setelah gap disepakati, rancang minimal integrasi/API/migration yang menjaga tenant, idempotensi, audit, dan konsumen `finance_ledger`. Tidak ada migrasi atau aktivasi flag yang direkomendasikan oleh audit source ini.
5. Lakukan UAT simpan-baca per role dan tenant pada staging, termasuk pemeriksaan error, relasi, dan dampak integrasi sebelum klaim kesiapan.

## Kesimpulan

Modul Sarana & Prasarana **belum memiliki paritas fitur penuh** dengan label seluruh tab legacy. Aset/inventaris, pemesanan fasilitas, serta audit/tiket fasilitas memiliki implementasi Supabase yang dapat ditelusuri; pengadaan, fleet, housekeeping, dan kitchen baru memiliki cakupan operasional terbatas atau memakai alur milik modul Asrama. Audit ini tidak mengotorisasi implementasi atau perubahan Production.
