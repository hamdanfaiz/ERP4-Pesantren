# Register penerimaan Goal V2

Acuan [Goal V2](GOAL_V2_COMPETITIVE_ADVANCEMENT.md), [PRD V2](../02_PRODUCT/PRD_V2_COMPETITIVE_GAP.md) dan [bukti pengembangan](V2_ACCEPTANCE_EVIDENCE_2026-12-22.md). Register ini menetapkan skenario minimum untuk 29 area. Referensi kode dan tes menunjukkan tempat pemeriksaan. Keberadaan berkas belum membuktikan seluruh skenario lulus.

Tinjauan CI terbaru, termasuk hasil lokal 25 Desember dan batas bukti browser, tersedia di [Tinjauan bukti CI](V2_ACCEPTANCE_CI_REVIEW_2026-12-24.md). Pemeriksaan setelah merge PR #624, termasuk rekonsiliasi migrasi VQE secara baca-saja, tersedia di [Pembaruan bukti 24 Desember](V2_ACCEPTANCE_UPDATE_2026-12-24.md). PR #628 sudah merged dan menghubungkan PO yang diterima ke rancangan utang Accounting; UAT akuntan dan penerimaan lingkungan tujuan tetap terbuka.

## Cara mencatat

Untuk setiap area, catat terpisah hasil pengujian pengembangan dan penerimaan lembaga. Status penerimaan awal terbuka sampai tersedia bukti. Bukti memuat commit, lingkungan, tanggal, peran, skenario, hasil, dan temuan. Gunakan data sintetis tanpa identitas nyata.

Pengembangan dinyatakan lulus per area setelah skenario yang berlaku, akses negatif, simpan–baca dan regresi terkait terbukti. Penerimaan dinyatakan lulus setelah pemilik proses menyetujui hasil pada lingkungan uji. Pilihan yang tidak berlaku atau ditunda memerlukan keputusan pemilik produk beserta alasannya. Pengujian penyedia, perangkat dan kebijakan mengikuti keputusan terkait.

Persentase pengembangan dihitung dari area yang lulus pengembangan dibagi area yang berlaku. Persentase penerimaan dihitung terpisah dari area yang diterima dibagi area yang berlaku. Catat perubahan cakupan dan penyebut sebelum menghitung ulang. Gerbang lintas area di bawah diperiksa tersendiri sebelum penutupan V2.

## Skenario minimum

| Area | Skenario penerimaan | Lokasi bukti awal | Penerimaan lembaga |
|---|---|---|---|
| 1. Dashboard | Atur visibilitas, urutan dan ukuran widget, simpan, buka ulang, lalu periksa pemisahan akun dan tenant serta ekspor sesuai izin. | `scripts/test-dashboard-data-quality.ts`<br>`scripts/test-dashboard-finance-trend.mjs`<br>`scripts/test-intelligence-rbac-uat-http.mjs` | Terbuka |
| 2. Data Induk | Impor templat dengan referensi valid dan duplikat, tinjau hasil, lalu baca kembali relasi entitas. | `scripts/test-master-data-user-access-uat-http.mjs` | Terbuka |
| 3. Accounting | Posting jurnal seimbang, periksa neraca saldo, buku besar, posisi keuangan, kinerja dan arus kas pada cakupan yang sama, lalu uji pembalikan, ekspor, dan rancangan utang yang tertaut ke penerimaan PO. | `scripts/test-accounting-report-export.ts`<br>`scripts/test-financial-report-freshness-browser.mjs`<br>`scripts/test-ga-procurement-uat-http.mjs`<br>`supabase/tests/accounting_foundation.test.sql`<br>`supabase/migrations/20270907000000_accounting_payable_procurement_link.sql`<br>[PR #628](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/628), CI [database](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51682056358) dan [replay](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51682056385) lulus | Terbuka; penerimaan akuntan, hasil cetak, dan migrasi lingkungan tujuan masih perlu diverifikasi |
| 4. Tagihan dan pembayaran | Catat pembayaran dan pembebasan, cocokkan mutasi serta umur tagihan, lalu uji kuitansi dan riwayat pengingat. | `scripts/test-finance-uat-http.mjs`<br>`scripts/test-finance-bill-email.ts`<br>`scripts/test-bill-reminder-history-browser.mjs` | Terbuka |
| 5. Pajak | Simulasikan register pajak dan periksa periode serta keluaran bersama petugas pajak. | `src/components/PayrollPph21Assistant.tsx`<br>`supabase/migrations/20270513000000_accounting_tax_register.sql` | Terbuka |
| 6. ZISWAF | Catat dana dan penyaluran, cocokkan jurnal serta laporan donatur dengan izin yang sesuai. | `scripts/test-accounting-donation-plan.ts`<br>`scripts/test-fund-period-report.ts` | Terbuka |
| 7. PPDB | Daftarkan calon, periksa berkas, seleksi dan onboarding, lalu cetak formulir dengan kop lembaga. | `scripts/test-ppdb-board-browser.mjs`<br>`src/server/supabasePpdb.ts` | Terbuka |
| 8. Akademik dan Diniyah | Validasi nilai dan komentar, terbitkan rapor, periksa cetak serta akses santri dan wali. | `src/components/AcademicReportCardPreview.tsx`<br>`src/server/supabaseAcademic.ts` | Terbuka |
| 9. LMS | Daftarkan peserta kelas, periksa jadwal dan akses materi serta tugas sesuai kebijakan lembaga. | `scripts/test-lms-uat-http.mjs`<br>`src/components/LmsClassEnrollment.tsx`<br>`supabase/migrations/20270711000000_lms_class_enrollment_rules.sql` | Terbuka |
| 10. CBT | Mulai ujian sintetis, simpan jawaban, pulihkan sesi dan kumpulkan dengan batas waktu yang benar. | `scripts/test-cbt-uat-http.mjs`<br>`scripts/test-cbt-cards-browser.mjs` | Terbuka |
| 11. Tahfidz dan Tahsin | Catat setoran berdasarkan katalog ayat, periksa target, peringkat dan hasil cetak sesuai izin. | `scripts/test-tahsin-uat-http.mjs`<br>`src/server/supabaseTahfidz.ts` | Terbuka |
| 12. Asrama | Tempatkan santri di kamar, periksa kapasitas, izin dan reservasi kunjungan sesuai aturan pilot. | `scripts/test-boarding-uat-http.mjs`<br>`scripts/test-boarding-occupancy-report.ts`<br>`supabase/migrations/20270801000000_boarding_visit_space_capacity.sql` | Terbuka |
| 13. Perpustakaan | Pinjam dan kembalikan koleksi, periksa denda dan akses berkas digital sesuai izin. | `scripts/test-library-finance-uat-http.mjs` | Terbuka |
| 14. SDM dan penggajian | Catat presensi dan cuti, tinjau register penggajian serta cocokkan penyelesaian pembayaran. | `scripts/test-payroll-settlement-uat-http.mjs`<br>`scripts/test-hris-boarding-workflows-uat-http.mjs` | Terbuka |
| 15. Pengadaan | Telusuri permintaan, persetujuan, pesanan dan penerimaan beserta pemisahan peran pemeriksa; buat rancangan tagihan pemasok dari PO yang diterima tanpa memposting jurnal otomatis. | `scripts/test-ga-procurement-uat-http.mjs`<br>`src/components/AccountingWorkspace.tsx`<br>`src/server/supabaseAccounting.ts`<br>`supabase/migrations/20270907000000_accounting_payable_procurement_link.sql` | Terbuka |
| 16. Dapur dan Katering | Susun menu, hitung kebutuhan bahan dan kekurangan stok, lalu cetak rekap dengan status peninjauan alergen. Verifikasi bahan/consumable memiliki kategori dan saldo Kitchen tersendiri, tidak muncul atau mengubah mutasi Facilities, sementara peralatan dapur tetap menjadi aset Facilities. | `scripts/test-ga-kitchen-uat-http.mjs`<br>`scripts/test-kitchen-material-requirements.ts`<br>`scripts/test-kitchen-requirements-browser.mjs`<br>`supabase/tests/ga_kitchen_planning.test.sql`<br>`supabase/migrations/20270817000000_kitchen_inventory_categories.sql`<br>`src/components/GaKitchenWorkspace.tsx` | Terbuka |
| 17. Aset dan armada | Catat aset dan pemeliharaan serta mutasi armada, cocokkan nilai buku dan periksa kategori persediaan. | `scripts/test-unit-budget-assets-crm-uat-http.mjs`<br>`src/server/supabaseGeneralAffairs.ts`<br>`supabase/migrations/20270730000000_accounting_fixed_asset_reconciliation.sql` | Terbuka |
| 18. E-Office | Susun surat dengan kop berwenang, setujui, lalu cetak ulang menggunakan identitas saat penerbitan. | `src/components/DocumentLetterDialog.tsx`<br>`src/components/LetterPrintPreview.tsx` | Terbuka |
| 19. E-Document | Unggah berkas privat, tinjau dan unduh sesuai izin, lalu periksa kebijakan retensi yang disepakati. | `scripts/test-document-center-http.mjs`<br>`scripts/test-finance-storage-http.mjs` | Terbuka |
| 20. Alumni | Tinjau direktori dan kegiatan alumni, periksa persetujuan publikasi serta akses kontak. | `scripts/test-academic-alumni-communication-uat-http.mjs` | Terbuka |
| 21. Marketplace | Kelola katalog dan stok, buat pesanan, lalu periksa status serta batas akses penjual. | `scripts/test-inventory-marketplace-uat-http.mjs` | Terbuka |
| 22. Tabungan dan kantin | Uji saldo titipan, pembelian kantin dan penyelesaian kasir tanpa transaksi ganda. | `src/components/StudentSavingsWorkspace.tsx`<br>`src/server/supabaseCooperative.ts` | Terbuka |
| 23. Kedisiplinan dan konseling | Catat dan tinjau kasus dengan cakupan terbatas atau daftar konselor yang dipilih satu per satu; verifikasi izin, pencabutan, audit dan isolasi tenant. | `src/server/supabaseBoardingDiscipline.ts`<br>`src/server/supabaseBoardingCounseling.ts`<br>`src/services/boardingCounselingApi.ts`<br>`src/pages/SupabaseBoardingCounselingManager.tsx`<br>`server.ts`<br>`src/rbac.ts`<br>`supabase/migrations/20270909000000_boarding_counseling_confidential_sessions.sql`<br>`supabase/migrations/20270910000000_boarding_counseling_case_access_scope.sql`<br>`supabase/migrations/20270911000000_boarding_counseling_explicit_case_counselors.sql`<br>`supabase/tests/boarding_counseling_privacy.test.sql` | Penugasan konselor per kasus, izin kelola terpisah, UI pilih/cabut penerima, dan tes pgTAP/RBAC sudah ada. Lint/build/RBAC/API privat lulus lokal; pgTAP konseling, tes izin role/tab/field di Chrome terisolasi, dan replay migrasi sintetis lulus di CI pada head PR `263a36e93180037166d553e80a09d1446316109b` ([database](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51756105872), [replay](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51756105881)). Runtime tetap nonaktif. Pemberitahuan/persetujuan Santri/Wali dan ringkasan pilihan konselor tanpa catatan mentah belum dibangun; aturan pihak yang wajib menyetujui sesi masih menunggu keputusan. Durasi/proses retensi, pemulihan kunci, koreksi, lampiran/cetak/ekspor/luring, dan UAT konseling khusus masih terbuka. |
| 24. Kesehatan | Catat kunjungan UKS dan tindak lanjut, lalu pastikan data kesehatan hanya tersedia bagi peran berizin. | `scripts/test-healthcare-uat-http.mjs` | Terbuka |
| 25. Presensi dan gate | Catat presensi per domain dan verifikasi perbedaan catatan perangkat bila perangkat dipilih. | `src/server/supabaseBoardingAttendance.ts`<br>`scripts/test-hris-boarding-workflows-uat-http.mjs` | Terbuka |
| 26. Komunikasi dan portal wali | Terbitkan pengumuman, tinjau status pengiriman dan akses wali ke santri terkait sesuai persetujuan. | `scripts/test-academic-alumni-communication-uat-http.mjs`<br>`scripts/test-communication-email.ts` | Terbuka |
| 27. Integrasi | Uji notifikasi penyedia di sandbox dengan tanda tangan valid, pengulangan dan rekonsiliasi pembayaran. | `scripts/test-payment-gateway.ts`<br>`scripts/test-payment-gateway-browser.mjs` | Terbuka |
| 28. Analitik dan AI | Periksa sumber dan cakupan ringkasan, bandingkan proyeksi dengan data uji, lalu uji penolakan akses. | `scripts/test-intelligence-rbac-uat-http.mjs`<br>`scripts/test-dashboard-finance-trend.mjs` | Terbuka |
| 29. Helpdesk, audit dan kepatuhan | Kelola tiket, telusuri audit dan uji proses permintaan hak subjek sesuai kebijakan retensi. | `src/server/communicationOps.ts`<br>`supabase/tests/communication_privacy_requests.test.sql`<br>`docs/active/00_PRODUCT/COMMERCIAL_READINESS.md` | Terbuka |

## Gerbang lintas area

1. Laporan keuangan cocok dengan jurnal terposting, pembalikan, periode dan cakupan. Akuntan meninjau COA, pemetaan dan templat.
2. Rapor, surat dan kartu menggunakan identitas serta versi yang benar. Verifikasi desain kartu unggahan dan posisi field, cetak kelompok, ukuran fisik, foto kosong dan pengulangan.
3. Navigasi desktop dan seluler dapat digunakan. Verifikasi label dan posisi Finance/Accounting, Kitchen, Fleet & Logistics, serta Facilities; kelompokkan tab utama dan submodul, dan pastikan tab panjang tetap dapat dicapai di viewport mobile. Periksa pembatasan modul, tab, tindakan, field dan isolasi tenant pada UI serta server.
4. Jalankan regresi, migrasi dan pemulihan di lingkungan terisolasi. Catat versi dan konfigurasi tanpa mengubah Production.
5. Selesaikan keputusan kanal, penyedia, perangkat dan kebijakan yang berlaku. Catat persetujuan penundaan serta semua temuan kritis sebelum penutupan.

## Bukti terakhir

E-Rapor menyediakan pratinjau rapor terbit per kelas dengan navigasi antar santri. Cetak dan PDF kelompok memakai salinan data berizin yang sama dengan pratinjau, termasuk identitas dan templat penerbitan. Uji tampilan dan batas kelas tersedia di `scripts/test-report-ui.tsx` dan pengujian browser terkait. Pemeriksaan cetak fisik lembaga tetap terbuka.

Beranda publik dapat memakai konten program yang disunting SuperAdmin dan dipublikasikan dari Profil Institusi. Proyeksi publik membatasi data identitas serta kontak sesuai pilihan publikasi. Pengujian validasi, simpan–baca, isolasi, dan tampilan tersedia pada `scripts/test-public-portal.ts`, `scripts/test-settings-uat.mjs`, dan `scripts/test-public-portal-browser.mjs`. Konfigurasi tenant publik dan penerimaan lembaga tetap memerlukan verifikasi di lingkungan tujuan.

Ruang e-rapor menampilkan jumlah status per kelas dan menyediakan filter kelas serta status dari daftar santri yang telah dibatasi oleh server. Status yang belum dikenali ditampilkan terpisah. Uji perhitungan dan filter tersedia di `scripts/test-report-ui.tsx`.

Rekap rapor kelas menyediakan pratinjau dan ringkasan rata-rata penilaian per mata pelajaran dan kategori. Jumlah santri dan penilaian ditampilkan terpisah. Rata-rata memakai bobot sama dan tidak menggantikan nilai akhir resmi. Ringkasan disembunyikan jika salah satu templat terbit menonaktifkannya. Uji tersedia di `scripts/test-report-ui.tsx` dan `scripts/test-accounting-report-export.ts`.

Rapor menampilkan ringkasan rata-rata penilaian per mata pelajaran dan kategori formatif atau sumatif, dengan jumlah penilaian serta skala visual 0–100. Ringkasan memakai bobot sama dan tidak menetapkan nilai akhir resmi. Pratinjau, cetak, PDF dan Excel menggunakan nilai dari rincian rapor yang sama.

Templat surat keluar mendukung pengisian nomor, tanggal, perihal, pengirim dan penerima dari metadata surat. Kolom yang belum tersedia harus dilengkapi sebelum penyimpanan. Uji pengisian, kolom tidak dikenal dan nilai kosong tersedia di `scripts/test-document-letter-template-fields.ts`.

Ekspor Excel menambahkan grafik batang posisi keuangan, kinerja periode dan arus kas per aktivitas ketika rincian yang sah tersedia. Grafik merujuk sel nilai sumber pada lembar yang sama. Nilai di luar ketelitian Excel dipertahankan sebagai teks dengan pemberitahuan. Pengujian mencakup buku kerja satu dan beberapa lembar serta pembacaan independen dengan openpyxl.

Ekspor Excel laporan keuangan menampilkan grafik garis penghasilan dan beban dari rincian bulanan yang cocok dengan total laporan. Grafik menggunakan sel sumber yang dapat diedit. Jika angka melampaui ketelitian numerik Excel, rincian tetap disimpan sebagai teks dan grafik tidak dibuat. Uji mencakup buku kerja satu dan beberapa lembar serta batas ketelitian pada `scripts/test-accounting-report-export.ts`.

Fleet & Logistics menggunakan register aset yang sama untuk pendaftaran, perubahan detail, dan pemeriksaan kondisi. Tindakan memiliki izin terpisah dari Facilities. RPC membatasi kategori ke Kendaraan dan Logistik pada tenant aktif, mempertahankan nilai perolehan dan penanggung jawab, serta menolak pengulangan dengan isi berbeda. Bukti otomatis tersedia pada `supabase/tests/ga_fleet_scoped_assets.test.sql` dan `scripts/test-unit-budget-assets-crm-uat-http.mjs`. Penerapan migrasi dan penerimaan lembaga tetap memerlukan verifikasi terpisah.

Riwayat perjalanan armada mencatat keberangkatan dan kepulangan dengan referensi aset dan pegawai aktif, odometer, serta pemeriksaan izin khusus. Satu kendaraan hanya dapat memiliki satu perjalanan terbuka. Pengujian relasi, pengulangan, dan isolasi tersedia pada `supabase/tests/ga_fleet_trip_register.test.sql` dan `scripts/test-unit-budget-assets-crm-uat-http.mjs`. Penerimaan pengguna tetap perlu dikonfirmasi.

Fleet & Logistics mempunyai izin tab tersendiri pada menu Operations. API hanya mengembalikan aset kategori Kendaraan dan Logistik milik tenant aktif, dengan izin terpisah untuk penanggung jawab. Uji RBAC dan UAT sintetis mencakup pemisahan izin dari Facilities serta isolasi tenant. Pengelolaan aset tetap melalui alur Facilities yang sudah ada.

Pusat Komunikasi menyediakan pencatatan permintaan hak data dengan referensi internal, jenis permintaan dan riwayat status. Akses dibatasi ke Admin berizin pada tenant aktif. Verifikasi identitas, pemenuhan permintaan dan retensi mengikuti kebijakan lembaga. Pencatatan status tidak menjalankan penghapusan data secara otomatis. Penerimaan lembaga tetap terbuka.

[PR #562](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/562) menambah pengaturan widget per akun dan tenant. CI [database](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51186449259) dan [replay](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51186449260) lulus. Penerimaan pada lembaga pilot tetap perlu dicatat.

## Bukti otomatis dan kesiapan staging

[CI PR #563](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51190560505) lulus untuk build, migrasi, API dan pgTAP. Langkah UAT sintetis mencakup Data Induk, Akademik, Alumni, Komunikasi, UKS, Asrama, SDM, Keuangan, unit, aset, relasi, inventaris, Marketplace, pengadaan, Kitchen, Analitik, Laundry, LMS dan Tahsin. Pemeriksaan browser mencakup navigasi, laporan keuangan serta izin role, tab dan field. Langkah ini membuktikan skenario yang dijalankan CI, sementara penerimaan lembaga dan skenario lain tetap terbuka.

Perbandingan versi dan nama ledger VQE dengan nama berkas migrasi pada baseline `11558ea` menemukan 283 entri cocok dari 305 berkas. Ada 22 versi berkas yang belum tercatat, dari `20270731000000` hingga `20270821000000`. Tidak ditemukan versi ledger di luar daftar berkas pada perbandingan ini. Kecocokan nama belum membuktikan kesamaan DDL atau kelayakan penerapan berurutan.

Pemeriksaan katalog VQE `vqemuyzveuirlkvdggjd` secara baca-saja menemukan kolom `profiles.dashboard_layout` belum ada dan versi migrasi `20270821000000` belum tercatat. Pengaturan widget dari PR #562 belum siap diuji simpan–baca pada VQE saat pemeriksaan. Tidak ada perubahan database yang dilakukan.

Sebelum UAT widget pada staging, cocokkan commit aplikasi dan ledger migrasi, jalankan preflight serta rehearsal terisolasi, dan tinjau rencana penerapan ke VQE. Setelah penerapan yang disetujui, uji simpan–baca, pembatasan akun dan tenant, serta pemulihan pengaturan. Catat commit dan hasil aktual. Production memerlukan rencana penerapan tersendiri.

Templat rapor akademik mendukung pilihan ringkasan nilai dan kolom tanda tangan wali kelas, orang tua/wali, serta kepala pesantren. Pilihan disimpan sebagai revisi dan dibekukan saat penerbitan. Pratinjau, cetak, PDF dan Excel memakai pilihan yang sama. Uji mencakup validasi izin dan peran tanda tangan, pengulangan permintaan, serta riwayat penerbitan. Migrasi tambahan memerlukan penerapan dan verifikasi terpisah pada lingkungan yang disetujui.

Riwayat pengingat tagihan dapat menampilkan hasil pengiriman Resend melalui webhook bertanda tangan. Pencatatan dibatasi ke tenant yang dikonfigurasi dan tahan terhadap pengulangan serta urutan peristiwa yang terbalik. Uji sintetis mencakup tanda tangan, izin, isolasi tenant dan riwayat. Konfigurasi penyedia dan pengiriman nyata masih memerlukan verifikasi terpisah.

Ekspor Excel memberi batang nilai berskala tetap sesuai skala rapor pada ringkasan yang tersedia. Batang memakai sel nilai sumber dan tetap tersedia pada buku kerja satu atau beberapa lembar. Nilai tidak valid tidak diberi batang. Uji XML dan pembacaan independen tercakup dalam `scripts/test-accounting-report-export.ts` serta `scripts/test-accounting-workbook-charts.py`.

Dialog kartu santri, alumni dan dompet menyediakan pengaturan A4 atau Letter, margin serta jarak kartu. Pratinjau dan cetak ulang memakai pembagian lembar berdasarkan ukuran kartu 85,6 × 54 mm. Uji Chrome menghasilkan PDF sintetis sembilan kartu dan memeriksa jumlah halaman serta ukuran elemen pada kedua konfigurasi melalui `scripts/test-card-print-sheet-browser.mjs`. Uji cetak fisik dengan printer lembaga tetap terbuka.

Rapor terbit dan rekap kelas menggunakan NIS pada identitas saat penerbitan jika NIS data induk masih tersedia. Jika NIS dikosongkan, keluaran tidak menampilkan NIS lama. Uji dengan identitas sintetis tersedia di `scripts/test-report-ui.tsx` dan `scripts/test-accounting-report-export.ts`. Rapor lama tanpa identitas penerbitan tetap memakai data saat ini.

Pratinjau Accounting mencoba kembali setelah kegagalan awal, membatasi percobaan berikutnya hingga lima menit dan menyebarkan jadwal pembaruan antarperamban. Notifikasi perubahan lokal digabungkan selama satu detik. Uji kebijakan jadwal dan pemulihan tersedia di `scripts/test-accounting-report-refresh.ts` serta `scripts/fixtures/financial-report-freshness.tsx`. Uji distribusi jadwal sintetis tidak menggantikan pengukuran beban server pada profil lembaga.

Menu Accounting membuka ruang Akuntansi secara langsung ketika izin dan runtime tersedia. Anggaran tetap dapat dipilih sebagai ruang terpisah dan mengingat bagian terakhir selama halaman terbuka. Uji navigasi browser memeriksa pilihan awal serta perpindahan kedua ruang melalui `scripts/test-module-navigation-browser-uat.mjs`.

Riwayat mutasi Facilities mengambil 20 catatan terbaru dari barang yang saat ini berada di Facilities. Jumlah seluruh mutasi pada cakupan tersebut dihitung terpisah dari batas tampilan. Mutasi Kitchen tidak menggeser riwayat Facilities dan akun tanpa izin riwayat tidak menerima jumlahnya. Uji HTTP sintetis tersedia di `scripts/test-ga-kitchen-uat-http.mjs`.

Servis aset dan armada memakai riwayat peristiwa aset yang sama. Pemeliharaan berkala dan perbaikan dicatat dengan tanggal, kondisi dan hasil. Catatan historis tidak mengubah kondisi saat ini. Armada dengan perjalanan terbuka tidak dapat dilepas atau dipindahkan kategori. Pengujian tersedia pada `supabase/tests/ga_asset_maintenance_register.test.sql`, `supabase/tests/ga_fleet_trip_register.test.sql` dan UAT HTTP aset. Penerimaan lembaga tetap terbuka.

