# Bukti penerimaan V2 per area

Baseline kode `50b8f1a` mencakup PR #533–#544. Acuan ruang lingkup tetap [Goal V2](GOAL_V2_COMPETITIVE_ADVANCEMENT.md) dan [PRD V2](../02_PRODUCT/PRD_V2_COMPETITIVE_GAP.md). Tabel merujuk bukti sumber dan pengujian sintetis. Penerimaan lembaga pilot, konfigurasi lingkungan, dan peluncuran masih memerlukan bukti tersendiri.

| Area | Bukti pengembangan atau pengujian | Pemeriksaan penerimaan yang masih terbuka |
|---|---|---|
| 1. Dashboard | `scripts/test-dashboard-data-quality.ts`, `scripts/test-dashboard-finance-trend.mjs` | Tetapkan kebutuhan widget dan laporan terjadwal pilot. |
| 2. Data Induk | `scripts/test-master-data-user-access-uat-http.mjs` | Verifikasi pemetaan dan duplikat pada data migrasi pilot. |
| 3. Accounting | `scripts/test-accounting-report-export.ts`, `scripts/test-financial-report-freshness-browser.mjs`, `src/components/FinancialReportVisuals.tsx` | Akuntan menyetujui COA, pemetaan, dan hasil cetak. |
| 4. Tagihan dan pembayaran | `scripts/test-finance-uat-http.mjs`, `scripts/test-finance-bill-email.ts`, `scripts/test-bill-reminder-history-browser.mjs` | Verifikasi kanal dan persetujuan penerima pada penyedia yang dipilih. |
| 5. Pajak | `src/components/PayrollPph21Assistant.tsx`, `supabase/migrations/20270513000000_accounting_tax_register.sql` | Petugas memvalidasi tarif, periode, dan keluaran resmi. |
| 6. ZISWAF | `scripts/test-accounting-donation-plan.ts`, `scripts/test-fund-period-report.ts` | Tinjau laporan penyaluran dan donatur bersama amil. |
| 7. PPDB | `scripts/test-ppdb-board-browser.mjs`, `src/server/supabasePpdb.ts` | Uji kuota dan jalur pada kebijakan pilot. |
| 8. Akademik dan Diniyah | `src/components/AcademicReportCardPreview.tsx`, `src/server/supabaseAcademic.ts` | Validasi templat dan penerbitan rapor dengan lembaga. |
| 9. LMS | `scripts/test-lms-uat-http.mjs`, `src/components/LmsClassEnrollment.tsx`, `supabase/migrations/20270711000000_lms_class_enrollment_rules.sql` | Layanan pendaftaran kelas memiliki pengaturan dan pratinjau. Konfirmasi kebijakan penggunaan pada lembaga pilot. |
| 10. CBT | `scripts/test-cbt-uat-http.mjs`, `scripts/test-cbt-cards-browser.mjs` | Uji beban serentak sesuai target pilot dan perangkat ujian. |
| 11. Tahfidz dan Tahsin | `scripts/test-tahsin-uat-http.mjs`, `src/server/supabaseTahfidz.ts` | Periksa katalog dan kebijakan penilaian lembaga. |
| 12. Asrama | `scripts/test-boarding-uat-http.mjs`, `scripts/test-boarding-occupancy-report.ts`, `supabase/migrations/20270801000000_boarding_visit_space_capacity.sql` | Tetapkan kapasitas ruang dan aturan persetujuan pilot. |
| 13. Perpustakaan | `scripts/test-library-finance-uat-http.mjs` | Tinjau aturan peminjaman dan akses koleksi digital. |
| 14. SDM dan penggajian | `scripts/test-payroll-settlement-uat-http.mjs`, `scripts/test-hris-boarding-workflows-uat-http.mjs` | Validasi kebijakan penggajian dan kebutuhan rekrutmen/KPI. |
| 15. Pengadaan | `scripts/test-ga-procurement-uat-http.mjs` | Tinjau pemisahan pemeriksa dan aturan penerimaan pilot. |
| 16. Dapur dan Katering | `scripts/test-ga-kitchen-uat-http.mjs`, `scripts/test-kitchen-material-requirements.ts`, `scripts/test-kitchen-requirements-browser.mjs`, `src/components/GaKitchenWorkspace.tsx` | Tinjau resep, alergen, pemakaian dan rekap kebutuhan bahan bersama pengelola. |
| 17. Aset dan armada | `scripts/test-unit-budget-assets-crm-uat-http.mjs`, `src/server/supabaseGeneralAffairs.ts`, `supabase/migrations/20270730000000_accounting_fixed_asset_reconciliation.sql` | Cocokkan nilai aset dan mutasi dengan Accounting. Fleet berada di Facilities. Peralatan dapur tetap di Facilities, bahan habis pakai Kitchen memiliki kategori tersendiri. |
| 18. E-Office | `src/components/DocumentLetterDialog.tsx`, `src/components/LetterPrintPreview.tsx` | Sahkan format surat dan kewenangan penandatangan. |
| 19. E-Document | `scripts/test-document-center-http.mjs`, `scripts/test-finance-storage-http.mjs` | Putuskan retensi dan kebutuhan OCR bersama pemilik data. |
| 20. Alumni | `scripts/test-academic-alumni-communication-uat-http.mjs` | Tinjau persetujuan publikasi dan kontak alumni. |
| 21. Marketplace | `scripts/test-inventory-marketplace-uat-http.mjs` | Tetapkan model penjual dan komisi bila diperlukan. |
| 22. Tabungan dan kantin | `src/components/StudentSavingsWorkspace.tsx`, `src/server/supabaseCooperative.ts` | Validasi batas belanja, saldo dan penyelesaian kasir. |
| 23. Kedisiplinan dan konseling | `src/server/supabaseBoardingDiscipline.ts`, `scripts/test-education-health-boarding-uat-http.mjs` | Tetapkan kerahasiaan dan alur konseling bersama pengasuh. |
| 24. Kesehatan | `scripts/test-healthcare-uat-http.mjs` | Tinjau akses dan retensi data kesehatan. |
| 25. Presensi dan gate | `src/server/supabaseBoardingAttendance.ts`, `scripts/test-hris-boarding-workflows-uat-http.mjs` | Uji perangkat gerbang jika dipilih oleh pilot. |
| 26. Komunikasi dan portal wali | `scripts/test-academic-alumni-communication-uat-http.mjs`, `scripts/test-communication-email.ts` | Pilih kanal resmi, persetujuan dan pengujian pengiriman eksternal. |
| 27. Integrasi | `scripts/test-payment-gateway.ts`, `scripts/test-payment-gateway-browser.mjs` | Kontrak penyedia dan uji sandbox memerlukan persetujuan. |
| 28. Analitik dan AI | `scripts/test-intelligence-rbac-uat-http.mjs`, `scripts/test-dashboard-finance-trend.mjs` | Evaluasi akurasi dan sumber data bersama pilot. |
| 29. Helpdesk, audit dan kepatuhan | `src/server/communicationOps.ts`, `docs/active/00_PRODUCT/COMMERCIAL_READINESS.md` | Tetapkan retensi, penanggung jawab dan proses hak subjek data. |

## Navigasi dan batas penerimaan

- [PR #532](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/532) memperbaiki navigasi dan aksesibilitas. [PR #533](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/533) menempatkan Dapur & Katering pada Operasional dan Fleet pada Sarana & Prasarana.
- [PR #534](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/534) memeriksa izin ekspor Accounting. [PR #535](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/535) menyelaraskan identitas ekspor dan perbandingan laporan.
- [PR #536](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/536) menambah riwayat pengingat bertahap dengan filter status. [CI database](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/50938617314) dan [replay sintetis](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/50938617295) lulus pada commit PR.
- Uji navigasi desktop dan seluler tersedia di `scripts/test-hierarchical-navigation-browser.mjs` dan `scripts/test-module-navigation-browser-uat.mjs`. Penilaian perangkat nyata masih terbuka.
- [PR #538](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/538) memisahkan bahan Kitchen dan mendukung unggah desain kartu. [PR #540](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/540) membatasi pemindahan bahan menurut klasifikasi. [PR #541](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/541) menambah rekap kebutuhan menurut tanggal. [PR #542](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/542) memperbaiki grafik dan cetakan keuangan. [PR #543](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/543) memisahkan kategori bahan Kitchen dan Facilities melalui migrasi tambahan.
- [PR #544](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/544) menambah ekspor PDF, Excel dan cetak rekap kebutuhan Kitchen, termasuk kekurangan stok. [CI PR](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/50976859677) lulus untuk build, paket, migrasi, API, pgTAP dan pengujian browser sintetis. Penerapan migrasi pada lingkungan pelanggan serta UAT lembaga belum dibuktikan oleh CI tersebut.
- Persentase akhir menunggu pembekuan kriteria pilot. Penggabungan kode tidak membuktikan penerapan migrasi, konfigurasi penyedia, atau penerimaan Production.
