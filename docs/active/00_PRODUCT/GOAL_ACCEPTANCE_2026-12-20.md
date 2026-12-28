# Penelusuran penerimaan pengembangan

Dokumen ini merangkum bukti implementasi dan batas verifikasi tujuan pengembangan.
Penggabungan ke `main` tidak membuktikan penerapan ke basis data Production.
Gunakan hasil uji dan persetujuan kebijakan lembaga sebelum penggunaan riil.

## Keuangan dan akuntansi

| Kebutuhan | Bukti implementasi | Batas penerimaan |
| --- | --- | --- |
| Tagihan, cicilan, loket, kuitansi dan umur piutang | `src/server/supabaseFinance.ts`, `src/components/FinanceCashier.tsx`, `src/lib/financeReceivableAging.ts` | Loket melunasi sisa tagihan. Posisi historis memerlukan catatan penerimaan yang cocok. |
| Buku besar berpasangan dan integrasi sumber | `supabase/migrations/20270417000000_accounting_foundation.sql`, `src/components/AccountingWorkspace.tsx` | `finance_ledger` tetap digunakan. Pemetaan sumber dan persetujuan diperlukan sebelum posting. |
| ISAK 335 / Pedoman Pesantren dan PSAK 118 | `src/utils/accountingNonprofitReports.ts`, `src/utils/accountingNonprofitCategories.ts`, `docs/active/10_MODULES/ACCOUNTING_REPORTS_AND_TAX.md` | Laporan dan pengungkapan memerlukan kebijakan serta penelaahan akuntan. Penamaan standar tidak membuktikan kepatuhan setiap lembaga. |
| Pajak dan penggajian | `src/components/AccountingWorkspace.tsx`, `docs/active/10_MODULES/ACCOUNTING_REPORTS_AND_TAX.md` | Register dan simulasi memerlukan validasi objek, tarif, bukti serta pelaporan resmi oleh petugas pajak. |
| PDF dan Excel | `src/utils/accountingReportExport.ts`, `scripts/test-accounting-report-export.ts` | Jalankan pengujian ekspor dan cocokkan angka dengan laporan yang disetujui. |
| Gateway VA | `src/server/midtransVirtualAccount.ts`, `src/components/FinancePaymentGateway.tsx` | Simulator dan adaptor tersedia. Verifikasi merchant, bank, notifikasi dan penyelesaian kasus khusus memerlukan sandbox sah. |

## Perbandingan kemampuan

Rujukan publik [Keuangan](https://www.akademu.id/keuangan),
[Akademik](https://www.akademu.id/akademik),
[Boarding dan Diniyah](https://www.akademu.id/boarding),
[Tahfidz](https://www.akademu.id/tahfidz),
[Pengumuman](https://www.akademu.id/pengumuman),
[Kehadiran](https://www.akademu.id/kehadiran) dan
[daftar add-on](https://www.akademu.id/#add-ons) ditelusuri dalam
[audit kemampuan](AKADEMU_CAPABILITY_AUDIT_2026-12-17.md). Halaman yang tidak
dapat dibaca langsung memerlukan demonstrasi tambahan. Rincian internal produk
lain tidak tersedia dari halaman pemasaran.

| Area | Bukti ERP4 | Perhatian |
| --- | --- | --- |
| Akademik dan Diniyah | `src/server/supabaseAcademic.ts`, `src/components/DiniyahRuleSettings.tsx` | Tinjau aturan bobot dan penerbitan rapor. |
| Tahfidz | `src/server/supabaseTahfidz.ts`, `src/pages/SupabaseTahfidzSessions.tsx` | Peringkat mengikuti hafalan yang tercatat dan cakupan izin. |
| Komunikasi dan kehadiran staf | `src/server/communicationAnnouncements.ts`, `src/components/StaffAttendanceRecap.tsx` | Pengiriman email bergantung pada penyedia yang dikonfigurasi. |
| Asrama | `src/pages/SupabaseBoardingVisitsManager.tsx`, `src/server/supabaseBoardingPermits.ts` | Kapasitas ruang kunjungan masih memerlukan kebijakan reservasi. |
| LMS | `src/server/supabaseLms.ts`, `supabase/migrations/20270720000000_lms_schedule_instructor_sync.sql` | Pendaftaran santri otomatis dapat diaktifkan. Pengajar dapat disinkronkan dari satu jadwal akademik yang dipilih secara eksplisit. |
| ZISWAF | `src/server/supabaseDonation.ts`, `src/lib/zakatMalEstimate.ts` | Penilaian zakat dan pengungkapan ditinjau amil serta akuntan. |
| CBT dan PPDB | `src/server/supabaseCbt.ts`, `src/server/supabasePpdb.ts` | Pengunci perangkat dan kebijakan penerimaan memerlukan pengujian lingkungan terkait. |

## Luring dan analitik

Antrean terenkripsi, pemeriksaan ulang izin, idempotensi dan penanganan konflik
dicatat dalam [ketahanan luring](../05_ARCHITECTURE/OFFLINE_RESILIENCE.md).
Operasi yang didukung tercantum di `src/lib/offlineOutbox.ts`. Uji browser
tersedia di `scripts/test-offline-outbox-browser.mjs`. Transaksi keuangan
sensitif tetap memerlukan koneksi dan pemeriksaan server.

Pusat Data Analitik memisahkan tren dan proyeksi kas, kualitas data, serta
perbandingan capaian halaqah dari ringkasan utama. Lihat
`src/utils/dashboardFinanceTrend.ts`, `src/utils/dashboardDataQuality.ts` dan
`supabase/migrations/20270709000000_tahfidz_cohort_analytics.sql`.
Proyeksi memerlukan data historis yang cukup dan memiliki batas metode.

## Gerbang penerimaan

1. Jalankan pengujian lokal dan CI untuk kode serta migrasi yang tepat.
2. Uji migrasi dengan transaksi sintetis dan dry-run di VQE sebelum penerapan
   yang disetujui. Pertahankan data dan jurnal lama.
3. Tinjau kebijakan akuntansi, pajak, dan pemetaan sumber bersama pihak berwenang.
4. Provider pembayaran nyata dikeluarkan dari rilis awal. Jangan jalankan atau
   aktifkan koneksi merchant untuk rilis tersebut. Jika integrasi provider
   disetujui pada tahap terpisah, uji sandbox yang sah, notifikasi, dan
   rekonsiliasi sebelum aktivasi produksi.
5. Tim pengelola Production meninjau rekonsiliasi migrasi, pemulihan cadangan,
   serta penerapan hosting. Penggabungan GitHub saja belum membuktikan langkah ini.

Panduan petugas tersedia di
[Keuangan dan Akuntansi](../10_MODULES/FINANCE_ACCOUNTING_USER_GUIDE.md).

## Serah terima terbaru

Lihat [cakupan dan hasil verifikasi](FINANCE_ACCOUNTING_GOAL_HANDOFF.md) untuk bukti migrasi, laporan aset, dan batas penerapan.
