# Checkpoint implementasi akuntansi

## Status

Fondasi akuntansi dan pengembangan lanjut PR #324–#329 telah digabung ke `main`. Migrasi tambahan diterapkan berurutan ke VQE staging setelah dry-run. PTSAS Production tidak diubah. Flag akuntansi tetap nonaktif secara bawaan dan diaktifkan pada hosting staging. Gerbang promosi Production masih memerlukan pemeriksaan dan bukti pemulihan yang dijelaskan di bawah.

Panduan revisi 1.1 dipakai sebagai spesifikasi kemampuan adaptif. `finance_ledger`, transaksi operasional, dan konsumennya dipertahankan. Jurnal historis tidak dibuat atau diposting otomatis.

## Peta kemampuan dan bukti

| Kemampuan | Status dan bukti |
| --- | --- |
| Badan hukum, unit, bagan akun, dana, periode, jurnal berpasangan, persetujuan terpisah, pembalikan dan buku besar | Tersedia dalam increment ini, `supabase/migrations/20270417000000_accounting_foundation.sql` |
| Pemetaan dan pratinjau SPP dengan rujukan sumber | Tersedia untuk skenario terpilih, `20270418000000_accounting_spp_posting_rules.sql` |
| Penerapan uang muka pada tagihan dan rekonsiliasi per tanggal | Tersedia untuk satu tagihan dengan aturan yang disetujui, `20270430000000_accounting_spp_advance_application.sql` dan `20270501000000_accounting_spp_reconciliation_advances.sql` |
| Posisi keuangan, perubahan aset neto, arus kas langsung, catatan dan ekspor CSV profil Pesantren 2024 | Tersedia sebagai templat yang perlu dipetakan dan disetujui, `20270419000000_accounting_financial_reports.sql` dan `src/components/AccountingWorkspace.tsx` |
| Perbandingan laporan antarperiode | Membandingkan laporan tersimpan yang disetujui dengan templat, unit dan dana yang sama, `src/utils/accountingReportComparison.ts` |
| Rekonsiliasi SPP, pemeriksaan sumber saat posting | Tersedia, `20270420000000_accounting_reconciliation_guards.sql` dan `20270423000000_accounting_source_post_guards.sql` |
| Pencocokan rekening koran satu-ke-satu | Tersedia, `20270421000000_accounting_bank_reconciliation.sql` |
| Donasi dengan aturan per kampanye dan metode | Tersedia sebagai rancangan jurnal yang memerlukan persetujuan, `20270422000000_accounting_donation_posting.sql` |
| Utang pemasok, pembayaran, umur utang, pembalikan | Tersedia dengan rujukan jurnal, `20270424000000_accounting_payables.sql` |
| Aset tetap, penyusutan garis lurus, pelepasan dan pembalikan | Terhubung ke aset sarana yang ada dan jurnal perolehan, `20270425000000_accounting_fixed_assets.sql` |
| RKAT dibanding buku besar | Terhubung ke rencana dan rincian RKAT yang disetujui, `20270426000000_accounting_budget_comparison.sql` |
| Batas penggunaan dana menurut akun dan periode | Tersedia untuk aturan yang disetujui, `20270427000000_accounting_fund_controls.sql` |
| Pengeluaran operasional yang disetujui | Pemetaan versi per unit dan kategori menghasilkan rancangan dari `finance_ledger`, dengan pemeriksaan ulang sumber, `20270428000000_accounting_expense_posting.sql` |
| Koperasi | Pemetaan dan jurnal isi saldo serta penjualan dengan nilai biaya sumber, `20270429000000_accounting_cooperative_posting.sql` |
| Persediaan sarana | Penilaian manual berbukti atas mutasi penerimaan dan pemakaian, rancangan dengan persetujuan terpisah dan pemeriksaan sumber, `20270502000000_accounting_inventory_valuation.sql`. Referensi jurnal tidak memuat biaya satuan atau bukti terbatas, `20270503000000_accounting_inventory_journal_reference.sql` |
| Indeks dan identitas pemetaan laporan | Indeks kunci asing dan kunci utama pemetaan, `20270504000000_accounting_catalog_indexes.sql` |
| Antarmuka, API dan izin | `src/components/AccountingWorkspace.tsx`, `src/server/supabaseAccounting.ts`, `server.ts`, `src/rbac.ts`, `src/pages/SupabaseFinanceBudgetManager.tsx` |

Nama migrasi pendek pada tabel berada di `supabase/migrations/`. Aturan posting memerlukan pemetaan dan persetujuan eksplisit. Nominal rupiah yang didukung oleh jurnal adalah bilangan bulat.

## Bukti pengujian

- TypeScript dan build produksi lokal lulus. Build memberi peringatan ukuran beberapa berkas JavaScript.
- Perbandingan laporan lulus uji satuan untuk selisih, nilai besar, akun yang tidak muncul di salah satu periode, dan penolakan cakupan berbeda. UAT browser dengan dua laporan sintetis yang disetujui di VQE juga lulus.
- Pemeriksaan RBAC, cakupan API, filter unit, teks antarmuka, skema privat, runtime tanpa Firebase, dan cakupan CI lulus.
- Siklus SQL sintetis lulus pada PostgreSQL 17 terisolasi. Uji SQL tersedia di `supabase/tests/accounting_foundation.test.sql`.
- UAT API dan browser lokal terhadap VQE lulus, termasuk tab akuntansi serta pengulangan pembuatan dan posting jurnal secara bersamaan dengan identitas permintaan yang sama. Browser juga lulus pada [preview Hostinger PR #324](https://treasured-lemonchiffon-kingfisher-07.hostingersite.com/) untuk commit `65e700a`, dengan sumber aplikasi, konfigurasi dan migrasi yang cocok. Sidik lockfile hosting berbeda karena instalasi hosting dapat menulis ulang metadata. Instalasi lockfile sumber diperiksa terpisah melalui CI. Skrip berada di `scripts/uat-accounting-vqe.mjs` dan `scripts/accounting-browser-uat.mjs`.
- Fixture sintetis VQE dinonaktifkan dan akun uji diblokir setelah pengujian. Catatan audit sintetis tetap tersimpan.
- CI menemukan lima kunci asing tautan sumber yang belum mengikat tenant. Migrasi `20270505000000_accounting_source_tenant_keys.sql` menambahkan dan memvalidasi kunci gabungan sebelum melepas kunci lama. Migrasi ini lulus dry-run dan diterapkan pada VQE. UAT lokal dan hosting diulang setelah migrasi tersebut.
- Ledger migrasi PTSAS dibaca tanpa perubahan. Sebanyak 178 versi dan nama cocok dengan baseline repo, dengan 18 migrasi baru belum diterapkan. Sidik struktur kolom dan batasan pada 15 tabel terkait cocok dengan VQE. Pemeriksaan ini belum mencakup seluruh indeks, pemicu, fungsi, dan kebijakan akses.
- Pemeriksaan katalog VQE menemukan 31 tabel akuntansi dengan RLS paksa, tanpa izin tabel langsung atau eksekusi fungsi untuk `anon` dan `authenticated`. Pemeriksaan performa setelah penambahan indeks tidak lagi melaporkan kunci asing akuntansi tanpa indeks. Peringatan perlindungan kata sandi bocor dan evaluasi RLS lain berlaku pada konfigurasi proyek yang sudah ada.
- Manifest diagnostik PTSAS versi 17 Desember revisi 2 mencakup 19 migrasi tambahan. Pengujian memastikan 78 migrasi tertunda sebelumnya, urutan bridge, dan baseline tetap sama. Bukti historis disimpan pada fixture sebelumnya.

## Risiko dan cakupan yang belum selesai

- Integrasi penggajian, penilaian persediaan otomatis, hibah bersyarat, wakaf dan BOS/BOSP masih memerlukan pemetaan sumber serta kebijakan yang disetujui. Penilaian persediaan sarana memerlukan unit, akun, biaya dan bukti yang dipilih petugas. Belum ada pemindahan saldo awal atau posting ulang sejarah.
- Alokasi uang muka lintas tagihan, potongan, beasiswa, pengembalian, pelepasan pembatasan dana, dan pembatalan donasi memerlukan kebijakan dan skenario lanjutan. Rekonsiliasi bank telah mencakup pencocokan banyak-ke-satu. Perlakuan transaksi dalam perjalanan masih memerlukan kebijakan.
- Profil ISAK 335 dan PSAK 118 sesuai kelayakan entitas, cakupan laporan komparatif dan ekspor yang lebih luas, dimensi proyek dan pihak lawan, serta konsolidasi belum lengkap. Penetapan standar dan penilaian kepatuhan memerlukan akuntan berwenang.
- Uji beban dan konkurensi lintas transaksi berbeda, uji regresi seluruh alur terdampak, serta UAT akuntan masih perlu diselesaikan. Hasil sintetis tidak membuktikan saldo nyata.
- Sebelum Production, lengkapi pemeriksaan DDL aktual terhadap sumber, verifikasi pencadangan serta pemulihan terisolasi, dan siapkan rencana pemulihan rilis. Bukti pemulihan data PTSAS aktual belum tersedia. Jangan menjalankan migrasi atau mengaktifkan flag sebelum gerbang tersebut terpenuhi.

## Urutan berikutnya

1. Tetapkan kebijakan pengakuan, badan hukum, dana, saldo awal, pembatalan dan perlakuan transaksi khusus bersama akuntan.
2. Lengkapi integrasi yang disetujui secara bertahap, dengan referensi sumber, idempotensi, persetujuan dan rekonsiliasi.
3. Jalankan pengujian konkurensi, regresi, dan UAT pada build hosting staging. Tinjau hasil bersama akuntan.
4. Setelah gerbang rilis lulus, tinjau urutan migrasi PTSAS dan rencana pemulihan sebelum promosi. Aktifkan fitur hanya pada target yang terverifikasi.

## Keputusan yang masih diperlukan

| Keputusan | Dampak dan pendekatan aman |
| --- | --- |
| Pengakuan SPP, uang muka, potongan, beasiswa dan pengembalian | Tentukan waktu pengakuan, akun lawan, serta cara koreksi bersama akuntan. Pertahankan tagihan dan pembayaran existing sampai aturan disetujui. |
| Dana terikat, zakat, wakaf, hibah bersyarat dan BOS/BOSP | Konfirmasi peran lembaga, batas penggunaan, pelepasan pembatasan dan penyajian. Jangan menyalin seluruh penerimaan sebagai pendapatan. |
| Penggajian, persediaan, konsolidasi dan saldo awal | Tetapkan sumber yang berwenang, metode penilaian, entitas dan tanggal awal. Impor saldo hanya setelah rekonsiliasi dan persetujuan. |
| Profil pelaporan | Akuntan menentukan standar yang berlaku bagi tiap badan hukum, termasuk kebutuhan pengungkapan dan laporan komparatif. Hasil saat ini belum merupakan opini kepatuhan. |

## Arus kas tidak langsung

Migrasi `20270617000000_accounting_indirect_cashflow.sql` menyediakan rekonsiliasi dari surplus operasi berdasarkan kebijakan penyajian yang disetujui. Penyesuaian nonkas, modal kerja, dan reklasifikasi memerlukan uraian serta referensi bukti. Periode harus tertutup dan templat nonlaba harus disetujui. Sistem memeriksa kelengkapan pemetaan, klasifikasi kas, dan kecocokan dengan arus kas operasi tercatat sebelum persetujuan terpisah. Perubahan sumber mengharuskan rancangan baru.

Ekspor PDF dan Excel memakai hasil yang disetujui. Penyesuaian ditelaah penyusun laporan dan tidak membuat jurnal. Uji sintetis mencakup piutang, penolakan persetujuan sendiri, pengulangan permintaan, dan akses langsung. Dasar rujukan [amendemen ISAK 335 dari IAI](https://web.iaiglobal.or.id/Berita-IAI/detail/pengesahan_amendemen_isak_335). Kesesuaian penyajian dan pengungkapan akhir tetap memerlukan penilaian akuntan.

## Prosedur promosi setelah disetujui

1. Tinjau perubahan sumber dan hasil uji lokal serta VQE. Jalankan ulang pemeriksaan CI dan UAT hosting dengan peran terkait.
2. Cocokkan ledger migrasi, struktur tabel, fungsi, pemicu, indeks dan kebijakan akses PTSAS dengan sumber. Hentikan bila ada perbedaan yang belum dijelaskan.
3. Buat cadangan terenkripsi sesuai cakupan yang disetujui. Buktikan pemulihan data aplikasi, Auth dan Storage pada lingkungan terisolasi. Catat waktu pemulihan serta hasil verifikasi tanpa menyimpan kredensial di Git.
4. Tinjau seluruh urutan migrasi akuntansi terhadap manifest terbaru, jalankan pratinjau perubahan terhadap target yang telah diverifikasi dan siapkan prosedur pemulihan. Jangan melakukan pemostingan ulang transaksi historis.
5. Setelah persetujuan rilis, terapkan migrasi tambahan secara berurutan, verifikasi ledger dan akses, lalu aktifkan fitur sesuai cakupan yang disetujui. Jika pemeriksaan gagal, hentikan promosi dan gunakan prosedur pemulihan yang telah diuji.

## Pembaruan setelah penggabungan

PR #324 telah digabung ke `main` pada `46eaa651aeedb3b3c9b398d61a78189f8b0e5b4e`. CI dan pengujian staging yang dicatat dalam PR lulus. Migrasi hanya diterapkan di VQE. PTSAS tetap memerlukan pemeriksaan dan bukti pemulihan sebelum aktivasi.

Ekspor laporan Excel dan PDF ditambahkan pada perubahan lanjutan ini. Ekspor memuat periode, cakupan unit dan dana, rincian akun, ringkasan, arus kas langsung per aktivitas, serta catatan laporan arsip. Perpindahan kas internal dikecualikan dari aktivitas arus kas. Font Amiri berlisensi OFL disertakan untuk teks Arab dan Latin. Ekspor tidak mengubah jurnal atau saldo. Pengujian buku kerja dan unduhan tersedia di `scripts/test-accounting-report-export.ts` dan `scripts/accounting-browser-uat.mjs`.

PR #325 telah digabung pada `0f37fcbb305203da7d121783c566610917a11ec2` setelah UAT Hostinger/VQE dan CI lulus. Perubahan berikutnya memisahkan posisi keuangan dan perubahan aset neto berdasarkan klasifikasi templat yang disetujui, menggunakan nominal rupiah presisi integer dari snapshot. Ringkasan ini mengikuti pemetaan yang tersedia dan tetap memerlukan peninjauan akuntan.

PR #326 telah digabung pada `18c2b7fc48bd0e752356c11cf61c83f88c1f21e8` setelah UAT Hostinger/VQE dan CI lulus. Migrasi `20270506000000_accounting_receivables_aging.sql` menambah ringkasan umur piutang SPP pada rekonsiliasi yang sama. Umur dihitung sejak tanggal tagihan karena sumber tidak memiliki tanggal jatuh tempo. Saldo kredit disajikan terpisah. Migrasi hanya diterapkan ke VQE setelah pratinjau perubahan. Manifest diagnostik PTSAS revisi 3 mencakup migrasi ini.

PR #327 lulus UAT lokal dan preview Hostinger terhadap VQE. Pencocokan sumber preview memverifikasi aplikasi, konfigurasi dan migrasi. Metadata lockfile pada hosting berbeda dan instalasi lockfile sumber diperiksa melalui CI.

Ekspor perbandingan dua laporan disetujui tersedia dalam Excel dan PDF melalui `src/utils/accountingReportExport.ts` dan `src/components/AccountingWorkspace.tsx`. Ekspor memakai hasil perbandingan yang sama dengan tampilan, mencantumkan periode dan cakupan, serta mempertahankan nominal besar secara presisi pada Excel. Uji tersedia di `scripts/test-accounting-report-export.ts` dan `scripts/accounting-browser-uat.mjs`.

PR #328 telah digabung ke `main` setelah CI dan UAT lokal serta Hostinger/VQE lulus. Ekspor perbandingan menggunakan snapshot laporan yang disetujui.

Pencocokan beberapa baris buku besar ke satu mutasi bank menggunakan tautan tambahan yang terikat pada tenant dan badan hukum. Jumlah harus sama, tanda nominal harus searah, dan setiap baris buku besar hanya dapat dipakai sekali. Pencocokan lama tetap didukung. Persetujuan tetap memerlukan periode tertutup dan pengguna berbeda. Migrasi `20270507000000_accounting_bank_group_matching.sql` diterapkan hanya pada VQE setelah dry-run. Manifest diagnostik PTSAS revisi 4 mencakup migrasi ini.

PR #329 digabung ke `main` pada `1f232b9fd209e9b45925edf3a5048fb47f988dec` setelah CI dan UAT lokal serta Hostinger/VQE lulus. Pengujian lanjutan memeriksa dua permintaan berbeda yang bersaing untuk memosting jurnal dan mencocokkan mutasi yang sama. Tepat satu permintaan berhasil pada setiap kasus.

PR #330 menambahkan pengujian konkurensi tersebut dan digabung pada `2717e8b420cd1e7dc905a5508b243d98b672da59`. Migrasi `20270508000000_accounting_period_serialization.sql` menyerialkan perubahan periode dan jurnal per badan hukum. Pemeriksaan tambahan mencegah periode tumpang tindih dan penutupan ketika jurnal rancangan masih ada. Migrasi diterapkan hanya pada VQE setelah dry-run. UAT API VQE untuk permintaan bersaing dan pemeriksaan manifest revisi 5 lulus. Production belum diubah.

## Register penggajian

Migrasi `20270526000000_payroll_register_journal.sql` diterapkan di VQE setelah dry-run menunjukkan satu migrasi tertunda. Ledger VQE memuat 218 versi dan dry-run berikutnya kosong. Uji SQL sintetis mencakup validasi nominal, isolasi tenant, pengajuan berulang, persetujuan terpisah, dan jurnal seimbang. Data uji dibatalkan dalam transaksi. PTSAS tidak diubah.

Register terhubung dengan pegawai SDM dan menghasilkan jurnal rancangan setelah persetujuan. Migrasi `20270527000000` menambahkan total iuran pemberi kerja ke jurnal tanpa mengurangi gaji bersih. Uji rollback dan verifikasi ledger VQE lulus pada 219 versi. Penetapan tarif, potongan dan pembayaran bank tetap memerlukan proses terpisah. Ekspor register dan slip tunduk pada izin nominal dan ekspor. Manifest diagnostik PTSAS revisi 17 mencakup kedua migrasi.

## Jatuh tempo SPP

PR lanjutan menambahkan tanggal jatuh tempo opsional pada penerbitan tagihan dan klasifikasi eksplisit SPP. Unit diwarisi dari data santri. Tagihan SPP baru memerlukan unit santri yang sudah ditetapkan. Laporan umur piutang menghitung hari setelah jatuh tempo dan memisahkan tagihan yang belum memiliki tanggal. Data historis tidak diisi otomatis. Migrasi `20270509000000_finance_bill_due_dates.sql` diterapkan hanya ke VQE setelah pratinjau. UAT API VQE dan pengujian lokal lolos. Pengujian CI dan preview hosting masih menjadi gerbang penggabungan.


## Checkpoint progres 19 Desember 2026

Estimasi rekayasa untuk cakupan inti sekitar 85%. Ini penilaian cakupan, bukan persentase seluruh fitur kompetitor atau sertifikasi. Dari 13 kelompok di bawah, 9 memiliki implementasi inti yang dapat ditelusuri dan 4 masih memiliki batas penting. Estimasi memberi bobot setara pada kelompok dan menilai kelompok terbatas sebagai setengah selesai (11 dari 13). Pengelompokan ini bersifat perkiraan dan tidak mengukur kesiapan produksi.

| Kelompok | Status cakupan inti | Bukti dan batas |
| --- | --- | --- |
| Buku besar | Tersedia | `supabase/migrations/20270417000000_accounting_foundation.sql`, `src/server/supabaseAccounting.ts`. Jurnal berpasangan, persetujuan dan periode. |
| Tagihan | Tersedia | `src/server/supabaseFinance.ts`, `src/components/FinanceBillReceipt.tsx`, `src/components/FinanceCashier.tsx`. Tagihan, pembayaran, kuitansi, potongan dan loket multi-tagihan. Loket melunasi seluruh sisa. |
| Pelaporan | Tersedia | `src/utils/accountingNonprofitReports.ts`, `src/utils/accountingPrivateEntityReports.ts`, `src/utils/accountingReportNoteAmounts.ts`. Profil laporan, ekspor, catatan angka, konsolidasi dan perbandingan. Pemilihan standar dan pengungkapan tetap perlu peninjauan. |
| Akademik | Tersedia | `src/server/supabaseAcademic.ts`, jadwal, jurnal, penilaian dan rapor. |
| Diniyah | Tersedia | `src/components/DiniyahRuleSettings.tsx`, `src/lib/diniyahScoring.ts`, aturan penilaian berversi. |
| Tahfidz | Tersedia | `src/server/supabaseTahfidz.ts`, setoran, peringkat dan sertifikat. |
| Komunikasi | Tersedia | `src/server/communicationAnnouncements.ts`, jadwal, audiens dan konfirmasi baca. |
| Kehadiran staf | Tersedia | `src/server/supabaseHris.ts`, `src/components/StaffAttendanceRecap.tsx`. |
| Analitik | Tersedia | `src/utils/dashboardDataQuality.ts`, `src/utils/dashboardFinanceTrend.ts`. Kualitas data dan tren terpisah dari ringkasan. |
| Add-on | Sebagian | Matriks di `docs/active/00_PRODUCT/AKADEMU_CAPABILITY_AUDIT_2026-12-17.md`. Fungsi inti Asrama, LMS, ZISWAF, CBT dan PPDB tersedia, sebagian perilaku kompetitor tidak dipublikasikan. |
| Offline | Sebagian | `docs/active/05_ARCHITECTURE/OFFLINE_RESILIENCE.md`, `src/lib/offlineOutbox.ts`. Antrean dan konflik mencakup sembilan jenis operasi, termasuk catatan kedisiplinan Asrama. Modul lain memerlukan perluasan bila dibutuhkan. |
| Gateway | Sebagian | `docs/active/10_MODULES/PAYMENT_GATEWAY_VIRTUAL_ACCOUNT.md`, `src/server/midtransVirtualAccount.ts`. Simulator dan adaptor dengan konfigurasi per tenant tersedia. Uji penyedia dengan kredensial merchant sah belum dilakukan. |
| Pajak dan kepatuhan | Sebagian | `docs/active/10_MODULES/ACCOUNTING_REPORTS_AND_TAX.md`. Register dan simulasi tersedia. Penetapan kebijakan, penelaahan profesional dan pelaporan resmi memerlukan pemeriksaan tersendiri. |

PR #410 menambah konsolidasi, #411 perbandingan periode, #412 kualitas data analitik, dan #413 rincian angka CaLK. Migrasi konsolidasi diuji dan diterapkan hanya di VQE. Pemeriksaan CI PR #413 lulus sebelum penggabungan ke `main`. Tidak ada perubahan langsung ke PTSAS dalam rangkaian ini.

PR #426–#428 menambahkan pengungkapan pelepasan dana terikat, alokasi sebagian
dan pembalikan pada snapshot laporan nonlaba. PR #429 menambahkan loket
multi-tagihan dengan kembalian. Migrasi dan pengujian dilakukan di VQE.
PR #429 digabung ke `main` pada `43889e2aedc99151ba5c8f50f3ba3c3170039360`.

### Gerbang yang masih terbuka

- Tinjau kebijakan pengakuan, kelayakan profil ISAK 335/PSAK 118, pengungkapan dan pajak bersama akuntan yang berwenang.
- Verifikasi layanan Midtrans dengan merchant sandbox yang disetujui sebelum penggunaan nyata.
- Verifikasi versi hosting yang benar-benar melayani build terbaru dan jalankan UAT terkait bila akses tersedia.
- Audit fitur kompetitor yang tidak dipublikasikan memerlukan demonstrasi atau dokumentasi tambahan.
- Rekonsiliasi migrasi dan bukti pemulihan PTSAS tetap menjadi tanggung jawab proses rilis yang disetujui. Penggabungan GitHub tidak membuktikan deployment atau migrasi PTSAS.

### Pengungkapan beban menurut sifat

Migrasi `20270713000000` menambahkan pengungkapan berbasis jurnal terposting,
pemetaan akun dan pusat biaya, bukti kapitalisasi, serta persetujuan terpisah.
Pengujian sintetis di VQE mencakup perbandingan, pemetaan, sumber berubah,
idempotensi dan akses. Migrasi diterapkan hanya di VQE. Produksi memerlukan
proses rekonsiliasi dan pemulihan yang disetujui sebelum migrasi.
