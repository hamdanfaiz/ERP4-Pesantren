# Checkpoint penerimaan V2 — 21 Desember 2026

## Baseline

Kode `main` pada `cbcb5c67e3da58548c1c8d460fb37a100bae8d4b` mencakup PR #512 dan #513. Acuan ruang lingkup tetap [Goal V2](GOAL_V2_COMPETITIVE_ADVANCEMENT.md) dan [PRD V2](../02_PRODUCT/PRD_V2_COMPETITIVE_GAP.md). Penggabungan kode belum membuktikan penerapan migrasi atau peluncuran Production.

## Bukti pengembangan dan pengujian

| Area | Bukti | Batas penerimaan |
|---|---|---|
| Laporan keuangan | PR #480, `AccountingWorkspace.tsx`, `accountingReportExport.ts` | Pratinjau memakai data jurnal terposting, filter dan waktu baca. Cetak fisik serta pemetaan akun lembaga tetap perlu ditinjau. |
| Rapor dan kop | PR #481 dan #485, `src/server/supabaseAcademic.ts`, `src/utils/printReport.ts` | Alur cetak kelompok dan identitas tersedia dalam kode. Verifikasi format rapor, komentar dan publikasi pada lembaga pilot. |
| Surat | PR #482, `src/components/DocumentLetterDialog.tsx`, `src/server/supabaseDocuments.ts` | Periksa templat, kewenangan penandatangan dan hasil cetak resmi bersama pemilik proses. |
| Kartu | PR #483, `src/components/PrintableCardsDialog.tsx` | Pratinjau kartu santri, alumni dan dompet tersedia. Ukuran fisik dan foto berizin perlu UAT cetak. |
| Navigasi panjang | PR #484, #487, #488, #490, #491 dan #493, `src/components/ERPSectionNavigation.tsx`, `src/components/ERPHierarchicalNavigation.tsx` | CI memeriksa perpindahan bagian dan navigasi desktop/seluler. Pengaturan memakai pemilih pada layar kecil. Uji perangkat nyata dan aksesibilitas dengan pengguna tetap diperlukan. |
| Pengingat dan kunjungan | PR #486 dan #489, `src/server/communicationOps.ts`, `src/server/boardingGuardianVisits.ts` | Status pengingat dan kapasitas reservasi diperluas. Pengiriman eksternal memerlukan kanal dan persetujuan yang disepakati. |
| Pengadaan | PR #492 dan #494, `src/components/GaProcurementWorkspace.tsx`, `supabase/migrations/20270802000000_ga_procurement_workflow.sql`, `scripts/test-ga-procurement-uat-http.mjs` | CI lulus untuk permintaan, pemeriksaan terpisah, penerbitan, penerimaan sebagian, stok, pengulangan dan isolasi tenant. Tagihan pemasok dan jurnal tetap mengikuti proses akuntansi yang ada. |
| Navigasi panjang lanjutan | PR #496 dan #498, `src/components/ERPHierarchicalNavigation.tsx`, `src/components/ERPSectionNavigation.tsx` | Accounting dan Finance & Billing memakai kelompok bagian yang ringkas. Navigasi menyesuaikan lebar layar dan izin. Kenyamanan perangkat nyata tetap perlu UAT. |
| Kop dan templat surat | [PR #499](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/499), `src/utils/reportLogo.ts`, `src/components/LetterTemplateManager.tsx`, `supabase/migrations/20270804000000_tenant_letter_templates.sql` | Uji Chrome, pgTAP, dan replay migrasi CI lulus. Logo jarak jauh memerlukan CORS. Cetak fisik dan penerapan migrasi di lingkungan tujuan belum dibuktikan. |
| Atribusi persetujuan | [PR #500](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/500), `supabase/migrations/20270805000000_document_letter_approval_imprints.sql` | CI memeriksa versi, riwayat nama dan isolasi. Atribusi menunjukkan akun pemberi persetujuan. Kebijakan penandatangan yang didelegasikan dan sertifikasi elektronik masih memerlukan keputusan. |
| Pratinjau surat | [PR #501](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/501), `src/components/LetterPrintPreview.tsx` | Uji browser dan CI lulus untuk pratinjau kop serta isi surat dan templat. Pratinjau mengikuti formulir saat ini. |

| Kop per unit | [PR #503](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/503), `supabase/migrations/20270806000000_document_letter_unit_letterheads.sql`, `src/components/DocumentLetterDialog.tsx` | Pilihan unit dibatasi kewenangan akun. Versi surat menyimpan salinan kop. CI meliputi pgTAP dan browser sintetis. Hasil cetak fisik dan kebijakan penandatangan tetap perlu ditinjau. |
| Kesegaran laporan | [PR #504](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/504), `src/components/AccountingWorkspace.tsx`, `scripts/test-financial-report-freshness-browser.mjs` | Ketika pembaruan gagal, waktu baca terakhir ditampilkan dan keluaran pratinjau dinonaktifkan sampai pembacaan berhasil. Laporan tersimpan tetap tersedia. CI Chrome dan pengujian database lulus. |
| Persiapan laporan | [PR #505](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/505), `FinancialReports` dalam `src/components/AccountingWorkspace.tsx` | Kondisi tanpa periode atau templat disetujui memberi petunjuk. Uji browser sintetis mencakup kondisi kosong dan pemulihan. |
| Navigasi lintas modul | `src/components/ERPHierarchicalNavigation.tsx`, `scripts/test-module-navigation-browser-uat.mjs`, `scripts/test-hierarchical-navigation-browser.mjs` | CI memeriksa navigasi modul dan tab dengan akun sintetis serta tampilan desktop dan seluler. Accounting dan Finance & Billing memakai kelompok dan kategori. Modul dengan sedikit bagian tetap memakai tab ringkas. Uji perangkat nyata dan penilaian kemudahan penggunaan masih terbuka. |
| Navigasi adaptif | [PR #507](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/507), [PR #509](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/509), [PR #512](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/512), `src/components/ERPHierarchicalNavigation.tsx` | Kelompok dan kategori menyesuaikan lebar ruang. Kategori memakai pemilih pada ruang sempit dan daftar samping saat cukup lebar. CI memeriksa navigasi dan pembatasan izin dengan Chrome. |
| Sumber laporan keuangan | [PR #508](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/508), `supabase/migrations/20270807000000_accounting_report_source_ledger.sql`, `src/components/AccountingWorkspace.tsx` | Laporan menelusuri akun sumber buku besar. Pengujian basis data sintetis mencakup batas akses dan sumber laporan. Pemetaan akun lembaga tetap perlu disetujui. |
| Kartu dan riwayat cetak | [PR #510](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/510), [PR #511](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/511), `supabase/migrations/20270808000000_printable_card_history.sql` | Foto opsional dan permintaan cetak tercatat sesuai izin dan tenant. CI memeriksa migrasi dan riwayat. Hasil printer fisik masih perlu UAT. |
| Pratinjau rapor | [PR #513](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/513), `src/components/AcademicReportCardPreview.tsx`, `src/server/supabaseAcademic.ts` | Draf membaca nilai sesuai cakupan wali kelas. Rapor terbit memakai rincian tersimpan. CI memeriksa pratinjau, batas akses dan alur publikasi sintetis. |

CI PR #492 mencakup pengujian database, migrasi dan browser serta simulasi pemulihan sintetis. CI PR #493 memeriksa enam bagian Pengaturan pada lebar 390 piksel. CI PR #494 menjalankan UAT API pengadaan pada Supabase lokal terisolasi. Tidak ada perubahan data Production dalam pengujian tersebut.

## Gerbang yang masih terbuka

1. Pemilik proses meninjau templat cetak, kebijakan penandatangan, profil laporan dan pemetaan akun. Uji hasil cetak fisik, termasuk dokumen tanpa foto dan cetak kelompok.
2. Tetapkan pelanggan pilot, target beban dan kebijakan kanal komunikasi. Uji pengiriman eksternal dan rekonsiliasi sesuai kontrak penyedia yang disetujui.
3. Putuskan cakupan portal publik, model marketplace, dapur, perangkat/luring dan integrasi pajak berdasarkan kebutuhan pilot. PRD memuat kandidat yang belum disetujui untuk implementasi.
4. Jalankan UAT lintas peran pada lingkungan staging yang disetujui, termasuk penolakan izin, data kosong dan data terisi. Catat hasil per commit dan pemilik pengujian.
5. Tinjau rencana migrasi, pemulihan dan konfigurasi sebelum rilis. Penerapan Production memerlukan proses rilis tersendiri.

Goal V2 tetap terbuka sampai kriteria penerimaan disetujui dan bukti UAT tersedia. Persentase akhir belum dihitung karena cakupan pilot dan keputusan pada butir 1–3 belum dibekukan.

## Identitas rapor saat penerbitan

Migrasi `20270810000000_academic_report_publication_identity.sql` menyimpan versi templat, identitas santri, kelas, semester, dan kop lembaga ketika rapor diterbitkan. Pratinjau dan cetakan memakai salinan tersebut. Hak melihat NIS tetap diperiksa pada API. Rapor lama tanpa salinan tetap dapat dicetak menggunakan identitas yang tersedia saat ini. Alamat logo disimpan sebagai referensi sehingga perubahan isi berkas logo masih memengaruhi hasil cetak.

Uji mencakup pembekuan identitas, perubahan profil setelah penerbitan, pembatasan NIS, dan pratinjau. Migrasi memerlukan penerapan melalui proses rilis yang disetujui. Cetak fisik dan persetujuan format lembaga pilot tetap terbuka.

## Pengaturan templat rapor

Admin yang memiliki izin pengelolaan rapor dapat menyimpan judul, teks penutup, dan pilihan kolom tindak lanjut. Setiap penyimpanan membuat versi baru dengan pemeriksaan konflik dan pengulangan permintaan. Draf memakai versi aktif saat pratinjau. Rapor terbit mempertahankan versi dan pengaturan saat penerbitan. Riwayat versi disimpan di `academic_report_templates` dan dikelola melalui API server.

Verifikasi meliputi akses, konflik versi, pengulangan, hasil pratinjau, dan penggunaan versi lama pada cetakan. Penerapan migrasi dan persetujuan format pilot tetap mengikuti proses rilis.

## Pencarian bagian modul

Navigasi dengan sedikitnya enam bagian menyediakan pencarian submodul dan kategori. Hasil berasal dari bagian yang sudah tersedia bagi akun. Pengguna dapat memilih dengan penunjuk, tombol panah dan Enter, atau menutup pencarian dengan Escape. Uji Chrome mencakup perpindahan kelompok, hasil kosong, fokus, dan pilihan pada lebar desktop serta seluler.
