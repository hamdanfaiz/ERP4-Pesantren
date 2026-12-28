# Serah terima pengembangan keuangan dan akuntansi

## Cakupan dan bukti

| Kebutuhan | Implementasi dan bukti | Batas penggunaan |
| --- | --- | --- |
| Buku besar, saldo awal, periode, persetujuan dan koreksi | `supabase/migrations/20270417000000_accounting_foundation.sql`, `src/server/supabaseAccounting.ts`, `supabase/tests/accounting_foundation.test.sql` | Buku operasional `finance_ledger` dipertahankan. Jurnal terposting dikoreksi melalui pembalikan. |
| SPP, pengeluaran dan integrasi sumber | `src/components/AccountingWorkspace.tsx`, `supabase/migrations/20270726000000_accounting_spp_settlement_automation.sql`, `src/server/supabaseFinance.ts` | Aturan dan atribusi disetujui terlebih dahulu. Rancangan otomatis memerlukan persetujuan posting. |
| Aset tetap dan rekonsiliasi | `supabase/migrations/20270729000000_accounting_fixed_asset_rollforward.sql`, `supabase/migrations/20270730000000_accounting_fixed_asset_reconciliation.sql` | Pencocokan mencakup akun yang dipetakan pada register. Selisih memerlukan peninjauan. |
| Laporan nonlaba, PSAK 118 dan profil pesantren | `src/utils/accountingNonprofitReports.ts`, `src/utils/accountingNonprofitCategories.ts`, `docs/active/10_MODULES/ACCOUNTING_REPORTS_AND_TAX.md` | Kerangka, pemetaan, pengungkapan dan kebijakan ditinjau akuntan. Pemilihan templat tidak menetapkan kepatuhan hukum. |
| Dana terikat, anggaran, konsolidasi, pajak dan penggajian | `docs/active/10_MODULES/ACCOUNTING_REPORTS_AND_TAX.md`, `src/server/supabaseAccounting.ts` | Pelaporan pajak resmi, kebijakan tarif dan eliminasi memerlukan penanggung jawab. |
| Ekspor PDF dan Excel | `src/utils/accountingReportExport.ts`, `scripts/test-accounting-report-export.ts` | Ikuti izin ekspor dan cakupan laporan. |
| Perbandingan fitur Akademu | `docs/active/00_PRODUCT/AKADEMU_CAPABILITY_AUDIT_2026-12-17.md` | Penelusuran mencakup halaman publik. Perilaku internal dan halaman yang tidak dapat diakses memerlukan demonstrasi. |
| Ketahanan luring | `src/lib/offlineOutbox.ts`, `docs/active/05_ARCHITECTURE/OFFLINE_RESILIENCE.md` | Operasi yang didukung memakai antrean terikat akun dan pemeriksaan izin saat sinkronisasi. Posting keuangan tetap memerlukan koneksi. |
| Analitik | `src/utils/dashboardFinanceTrend.ts`, `src/utils/dashboardDataQuality.ts`, `supabase/migrations/20270709000000_tahfidz_cohort_analytics.sql` | Proyeksi membutuhkan riwayat cukup dan mengikuti cakupan izin. |
| Gateway Virtual Account | `src/server/midtransVirtualAccount.ts`, `src/components/FinancePaymentGateway.tsx`, `docs/active/10_MODULES/PAYMENT_GATEWAY_VIRTUAL_ACCOUNT.md` | Provider dan simulator dikeluarkan dari rilis awal; alur Finance manual tetap berlaku. Uji merchant sandbox hanya dilakukan bila integrasi provider disetujui sebagai tahap terpisah. |

Panduan petugas tersedia di [Keuangan dan Akuntansi](../10_MODULES/FINANCE_ACCOUNTING_USER_GUIDE.md).
Ruang lingkup produk dicatat dalam [PRD](../02_PRODUCT/PRD.md).

## Hasil verifikasi dan penerapan

- PR [#474](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/474) digabung ke `main` dengan commit `9ce987e3cd2fd0b8589679506cbf7100b3c118ec`. Pemeriksaan build, basis data, dan diagnostik pemulihan GitHub lulus.
- Salinan pemulihan lokal menjalankan 105 migrasi yang belum diterapkan pada snapshot dan pengujian siklus akuntansi. Pemeriksaan pemulihan mencatat perbedaan urutan kolom fisik, tanpa perbedaan definisi kolom, relasi, kebijakan, fungsi, peran atau hash data pada pemeriksaan tersebut.
- VQE menerima migrasi `20270730000000` setelah pemeriksaan awal. Uji API sintetis lulus dan pemeriksaan setelah penerapan tidak menemukan migrasi tertunda di VQE.
- PTSAS tidak diubah. Pembacaan ulang melalui konektor yang memiliki izin menemukan 178 versi ledger, seluruhnya cocok dengan nama dan versi source. Dari 283 migrasi source, 105 belum tercatat pada PTSAS. Periksa kembali ledger tepat sebelum penerapan.
- Sidik katalog `public` PTSAS cocok dengan salinan pemulihan lokal untuk 2.161 kolom, 1.789 constraint, 302 fungsi, 736 indeks, 6 kebijakan, 195 relasi dan 99 trigger. Jalur pencarian disamakan ke `public, extensions`. Prosedur baca-saja tersedia di `docs/active/06_DATABASE/PTSAS_PUBLIC_CATALOG_FINGERPRINT.sql`. Sidik ini tidak mencakup hak akses, definisi view, isi data, atau schema Auth dan Storage. Pemeriksaan pemulihan dan izin tetap diperlukan.
- Penggabungan GitHub menyediakan source untuk pengelola hosting. Status deployment dan kesesuaian konfigurasi Production perlu diverifikasi oleh pengelola lingkungan tersebut.

## Tindak lanjut pengelola

1. Cocokkan ledger dan DDL Production dengan source, periksa cadangan serta hasil pemulihan, lalu tinjau rencana migrasi sebelum menjalankan perubahan.
2. Tinjau kebijakan pelaporan, pajak, pemetaan akun, saldo awal dan transaksi sumber bersama akuntan serta petugas pajak.
3. Jangan aktifkan provider pembayaran untuk rilis awal. Jika pemilik produk menyetujui tahap integrasi terpisah, uji notifikasi, rekonsiliasi dan kasus gagal dengan merchant sandbox yang sah sebelum aktivasi produksi.
4. Verifikasi konfigurasi hosting, izin, pemulihan, dan alur pengguna pada lingkungan tujuan sebelum menyatakan siap digunakan untuk transaksi riil.
