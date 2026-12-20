# Audit kemampuan ERP4 Pesantren dan Akademu

Panduan alur petugas Keuangan dan Akuntansi tersedia di
[panduan pengguna](../10_MODULES/FINANCE_ACCOUNTING_USER_GUIDE.md).

## Kehadiran kelas

Peninjauan halaman [Kehadiran Akademu](https://www.akademu.id/kehadiran)
menunjukkan pencatatan per santri dan penguncian kelas harian. ERP4 menambahkan
Kehadiran Kelas pada Akademik Formal dengan status per santri, penugasan wali
kelas, koreksi beralasan, penguncian, dan pemeriksaan konflik. Jurnal KBM lama
tetap menyimpan ringkasan dan kehadiran asrama tetap terpisah. Lihat
[panduan](../10_MODULES/ACADEMIC_CLASS_ATTENDANCE.md). Rekap harian per kelas
dapat diunduh dalam PDF dan Excel sesuai izin. Tren lintas tanggal masih
memerlukan pengembangan.

## Tindak lanjut loket pembayaran

Alur loket yang ditampilkan pada halaman Keuangan Akademu kini tersedia melalui
`src/components/FinanceCashier.tsx`. Petugas berizin memilih beberapa tagihan
satu peserta, mencatat uang tunai dan melihat kembalian. Fungsi
`settle_tenant_finance_cashier` memakai jalur pelunasan yang ada dalam satu
transaksi, memeriksa ulang saldo, dan menangani pengulangan permintaan.
Pembayaran sebagian baru belum termasuk dalam loket. Uji SQL dan HTTP
tersedia pada `supabase/tests/finance_cashier_settlement.test.sql` dan
`scripts/test-finance-uat-http.mjs`.

Pada Tagihan, Admin dengan izin membaca dan mengekspor buku besar dapat mengunduh mutasi per santri atau calon santri. Laporan PDF dan Excel memperlihatkan saldo awal, penerbitan, penerimaan, pembebasan dan saldo akhir sesuai rentang serta unit. Penerimaan harus cocok dengan saldo tagihan saat ini. Data yang belum dapat direkonsiliasi menahan ekspor. Perhitungan ada di `src/lib/financeStudentStatement.ts`.

## Tujuan dan batas pemeriksaan

Audit ini membandingkan informasi publik Akademu dengan sumber ERP4 Pesantren. Penelusuran mencakup halaman utama, Tagihan, Akuntansi, Akademik, Diniyah, Tahfidz, Pengumuman, Kehadiran, dan lima add-on. Fitur internal Akademu, konfigurasi pelanggan, dan rincian yang tidak tersedia pada halaman publik belum dapat diverifikasi. Klaim kesetaraan penuh memerlukan demonstrasi dan pengujian tambahan.

Peninjauan 18 Desember 2026 membaca kembali halaman [Keuangan](https://www.akademu.id/keuangan), [Akademik](https://www.akademu.id/akademik), [Tahfidz](https://www.akademu.id/tahfidz), [Pengumuman](https://www.akademu.id/pengumuman), dan [PPDB](https://www.akademu.id/addon-ppdb). Halaman Kehadiran serta beberapa halaman add-on tidak berhasil dibuka pada peninjauan ini. Hasilnya tetap perlu diverifikasi melalui demonstrasi bila perilaku rinci diperlukan.

Halaman Keuangan menampilkan alur loket, kuitansi, dan jurnal yang saling terhubung. ERP4 mempertahankan pencatatan operasional serta menggunakan aturan akuntansi yang disetujui untuk membuat rancangan jurnal SPP. Petugas dapat memilih hingga 25 sumber per proses melalui `src/components/AccountingWorkspace.tsx` dan `src/lib/accountingDraftBatch.ts`. Posting tetap memerlukan persetujuan terpisah. Pengingat Wali dalam aplikasi tersedia untuk jatuh tempo tiga hari, hari ini dan tunggakan melalui `src/lib/financeCollectionFollowUp.ts`. Pengiriman terjadwal melalui kanal eksternal masih memerlukan pengembangan lanjutan. Pembebasan kebijakan dijelaskan pada bagian tindak lanjut.

Kuitansi pelunasan PDF dapat diunduh dari tagihan lunas dengan nomor kuitansi yang tersedia dan izin baca terkait. Kuitansi menampilkan total tagihan yang telah lunas serta tanggal pelunasan. Implementasi ada di `src/components/FinanceBillReceipt.tsx` dan `src/lib/financeBillReceipt.ts`.

Pengumuman terjadwal mendukung pengulangan harian, mingguan, dan bulanan yang dibatasi 11 penerbitan tambahan. Jadwal berikutnya dibuat dalam transaksi penerbitan melalui `supabase/migrations/20270601000000_communication_recurring_announcements.sql`. Hak penerbit dan audiens diperiksa kembali pada setiap penerbitan. Lampiran dan pengiriman email masih memerlukan integrasi tersendiri.

Sertifikat Tahfidz menggunakan `supabase/migrations/20270602000000_tahfidz_certificate_numbers.sql`. Nomor diterbitkan otomatis saat ujian baru diselesaikan dengan hasil lulus oleh petugas berizin. Penerbitan dapat diulang melalui daftar ujian jika layanan gagal. Nomor tetap saat dicetak ulang. Tanda tangan digital belum tersedia.

Referensi publik

- [Akademu](https://www.akademu.id/)
- [Tagihan](https://www.akademu.id/keuangan#tagihan) dan [Akuntansi](https://www.akademu.id/keuangan#akuntansi)
- [Akademik](https://www.akademu.id/akademik) dan [Diniyah](https://www.akademu.id/boarding#diniyah)
- [Tahfidz](https://www.akademu.id/tahfidz), [Pengumuman](https://www.akademu.id/pengumuman), [Kehadiran](https://www.akademu.id/kehadiran)
- [Asrama](https://www.akademu.id/addon-boarding), [LMS](https://www.akademu.id/addon-lms), [ZISWAF](https://www.akademu.id/addon-ziswaf), [CBT](https://www.akademu.id/addon-cbt), [PPDB](https://www.akademu.id/addon-ppdb)

Sebagian halaman hanya tersedia melalui indeks pencarian saat audit. Uraian halaman tersebut mengikuti informasi yang dapat dibaca dan perlu dikonfirmasi melalui demonstrasi produk. Pemeriksaan ERP4 menggunakan sumber, migrasi, pengujian otomatis, dan staging VQE sesuai bagian masing-masing. Database Production tidak diubah dalam audit ini.

Halaman publik yang dapat dibaca langsung mencakup [Boarding dan Diniyah](https://www.akademu.id/boarding), [PPDB](https://www.akademu.id/ppdb), [Tahfidz](https://www.akademu.id/tahfidz), [Pengumuman](https://www.akademu.id/pengumuman), dan [Kehadiran](https://www.akademu.id/kehadiran). Alamat add-on yang tidak dapat dibuka langsung memerlukan verifikasi lanjutan. Informasi pemasaran tidak membuktikan perilaku internal produk.

## Matriks kemampuan

| Area | Kemampuan ERP4 dan bukti | Hasil perbandingan |
| --- | --- | --- |
| Tagihan | `src/server/supabaseFinance.ts` menerbitkan tagihan dengan referensi jenis, periode, batas waktu, validasi tenant dan kunci permintaan. `src/pages/SupabaseFinanceManager.tsx` menangani bukti transfer, kasir dan penolakan. | Pemilihan banyak santri menurut kelas dan pencarian tersedia di `src/components/BulkBillStudents.tsx`. Penerbitan dibatasi 500 santri per permintaan. Pengingat dalam aplikasi tersedia. Pembebasan kebijakan tersedia. Pengiriman eksternal masih memerlukan pengembangan. |
| Akuntansi | `src/server/supabaseAccounting.ts`, laporan dan pajak pada `docs/active/10_MODULES/ACCOUNTING_REPORTS_AND_TAX.md`, migrasi buku besar serta laporan 20270510–20270516 dan tabungan 20270521. | Buku besar berpasangan, buku kas, anggaran, dana, rekonsiliasi, laporan ISAK 335, klasifikasi PSAK 118, dan register pajak telah diintegrasikan. Tabungan santri memakai akun liabilitas dan kas/bank dengan persetujuan terpisah. Pemetaan pajak dan kebijakan pelaporan tetap memerlukan penetapan pengelola keuangan sesuai kondisi lembaga. |
| Akademik | `src/server/supabaseAcademic.ts`, `src/pages/SupabaseAcademicManager.tsx`, `src/server/supabaseAcademicImport.ts`. | Jadwal, pemeriksaan bentrok, jurnal, penilaian, impor, penerbitan rapor dan portal tersedia. Uji kebijakan pelepasan rapor serta impor pada data lembaga sebelum penggunaan. |
| Diniyah | `src/components/DiniyahRuleSettings.tsx`, `src/lib/diniyahScoring.ts`, `supabase/migrations/20270518000000_diniyah_assessment_rules.sql`. | Kelompok mata pelajaran, kurikulum/jenjang, ambang dan bobot pengetahuan, praktik serta sikap dapat dikonfigurasi per pasangan referensi. Nilai akhir dihitung server dan versi aturan disimpan. Rapor memakai ambang versi yang dipakai saat nilai dicatat. |
| Tahfidz | `src/server/supabaseTahfidz.ts`, `src/server/tahfidzAutomaticCertificate.ts`, `src/pages/SupabaseTahfidzSessions.tsx`, `supabase/migrations/20270520000000_tahfidz_exam_rubrics.sql`. | Setoran, target, halaqah, peringkat hafalan unik, sesi dan penilaian antar-santri tersedia. Rubrik berversi menghitung nilai dan predikat dari tajwid, makhraj, dan kelancaran. Nomor sertifikat diterbitkan otomatis untuk hasil lulus oleh petugas berizin dan dapat diterbitkan ulang secara manual. |
| Komunikasi | `src/server/communicationAnnouncements.ts`, `src/pages/SupabaseCommunicationHub.tsx`, migrasi 20270517, 20270519 dan 20270601. | Templat, kelas dinamis, pratinjau penerima, konfirmasi baca wali, serta penerbitan terjadwal dan berulang tersedia. Server memeriksa izin penerbit serta penerima saat jadwal tiba. Lampiran pengumuman dan email masih memerlukan integrasi. |
| Absensi staf | `src/server/supabaseHris.ts`, `src/components/StaffAttendanceRecap.tsx`, `src/lib/staffAttendanceRecap.ts`. | Rekap rentang tanggal dan unit serta ekspor CSV tersedia dari catatan yang tersimpan. Hari tanpa catatan tidak otomatis dianggap alpa. Validasi kebijakan koreksi dan penutupan periode bersama pengelola SDM. |
| Asrama | `src/server/supabaseBoardingPermits.ts`, `supabaseBoardingDiscipline.ts`, `supabaseBoardingAttendance.ts`, `supabaseBoardingAssignments.ts`, `supabaseBoardingFacilityOps.ts`. | Penempatan, izin, disiplin, kehadiran, penugasan, dan fasilitas terhubung dengan data santri. Bandingkan alur persetujuan dan akses petugas terhadap kebijakan asrama setempat. |
| LMS | `src/server/supabaseLms.ts`, `src/server/supabaseLmsImport.ts`. | Katalog kursus, peserta, materi, progres, tugas dan penilaian tersedia. Penyedia streaming video dan pemutaran adaptif bergantung pada layanan media serta pengujian integrasi. |
| ZISWAF | `src/server/supabaseDonation.ts`, `src/server/supabaseAccounting.ts`, `src/lib/zakatMalEstimate.ts`. | Kampanye, donatur, aset wakaf, pencatatan dan pembatalan donasi terhubung ke pembukuan dana. Simulasi zakat mal emas, tabungan, dan perdagangan memakai harga emas masukan, nisab 85 gram, serta konfirmasi haul. Kebijakan objek zakat dan penilaian harta tetap ditetapkan amil. |
| CBT | `src/server/supabaseCbt.ts`, `src/server/supabaseCbtImport.ts`, `src/server/supabaseCbtSettingsImport.ts`. | Bank soal, paket, peserta, jadwal, penyimpanan jawaban, pengumpulan dan pemantauan tersedia. Integrasi aplikasi pengunci perangkat memerlukan verifikasi perangkat dan kebijakan ujian. |
| PPDB | `src/server/supabasePpdb.ts`, `src/server/supabasePublicPpdb.ts`, `src/server/supabasePpdbLegacyImport.ts`. | Pendaftaran, dokumen privat, jadwal wawancara, penilaian, onboarding dan penerbitan tagihan tersedia sesuai izin dan konfigurasi. Jalankan uji menyeluruh untuk setiap jalur penerimaan. |

## Panduan penggunaan perubahan

### Penyelesaian antrean offline

Antrean Tahfidz, kehadiran Asrama, jurnal Akademik, dan kehadiran SDM dikirim sesuai urutan per akun dan tenant. Jika server menolak suatu catatan, catatan berikutnya menunggu sampai petugas meninjau catatan tersebut. Pesan membedakan konflik, penolakan akses, data tidak valid, dan kegagalan membaca penyimpanan lokal. Periksa riwayat di modul terkait sebelum mencoba lagi atau menghapus catatan lokal. Pengiriman ulang mempertahankan identitas permintaan untuk pemeriksaan idempotensi di server.

Uji browser antrean mencakup pengiriman bersamaan, konflik yang menahan antrean, pemulihan urutan, dan isolasi akun melalui `scripts/offline-outbox-browser-fixture.ts`. Cakupan pencatatan offline tetap terbatas pada empat jenis catatan tersebut.

### Waktu kembali dan keterlambatan Asrama

Halaman [Boarding Akademu](https://www.akademu.id/boarding) dan [add-on Boarding](https://www.akademu.id/addon-boarding) menyebut pencatatan gerbang serta keterlambatan dalam menit. ERP4 memakai alur izin yang sudah ada. Permohonan baru mencatat jam kembali sesuai zona waktu pesantren, lalu waktu keluar dan kembali dicatat oleh server pada perubahan status. Keterlambatan dihitung setelah waktu kembali tersedia. Izin lama tanpa jam tidak dianggap tepat waktu. Migrasi `20270605000000_boarding_return_timing.sql` menjaga kontrak permohonan lama dan memeriksa pengulangan dengan waktu yang berbeda.

Kunjungan wali dengan reservasi dan daftar pengunjung serta permintaan revisi per jenjang masih memerlukan penilaian lanjutan. Rekap keterlambatan dan pembebasan kebijakan telah ditambahkan. Pengiriman pengumuman melalui email masih memerlukan pengembangan tersendiri. Sumber publik yang diperiksa mencakup [Keuangan](https://www.akademu.id/keuangan), [Pengumuman](https://www.akademu.id/pengumuman), [Kehadiran](https://www.akademu.id/kehadiran), [CBT](https://www.akademu.id/addon-cbt), dan [ZISWAF](https://www.akademu.id/addon-ziswaf). Perilaku internal produk kompetitor tetap memerlukan demonstrasi untuk diverifikasi.

### Pratinjau peringkat PPDB

Informasi publik [PPDB Akademu](https://www.akademu.id/ppdb) mencantumkan peringkat berbobot dan kuota per jalur. ERP4 menyediakan pratinjau per jenjang aktif melalui `src/components/PpdbSelectionPreview.tsx`, `src/lib/ppdbSelectionPreview.ts`, dan `previewPpdbSelection` di `src/server/supabasePpdb.ts`. Bobot ditentukan pengguna untuk setiap pratinjau dan harus berjumlah 100%. Kelompok yang diberi bobot memerlukan seluruh nilai komponennya. Wawancara 1–5 dinormalisasi ke skala 100.

Peringkat memakai nilai dua desimal. Nilai seri mendapat peringkat yang sama. Jika kelompok nilai seri melintasi batas kuota, seluruh kelompok ditandai untuk ditinjau panitia. Pendaftar ditolak dikeluarkan dari pratinjau. Jenjang dipilih melalui referensi aktif dan pencarian memakai ID relasi jenjang. Pendaftar lama yang belum memiliki relasi jenjang perlu dipetakan sebelum muncul. Jalur dan kuota dapat disimpan per jenjang melalui `src/components/PpdbSelectionTracks.tsx` dan migrasi `20270528000000_ppdb_selection_tracks.sql`. Pilih jalur untuk memakai kuotanya dalam pratinjau. Pratinjau tidak mengubah keputusan penerimaan. Keputusan per jalur dan cadangan tersedia melalui pengajuan dan persetujuan terpisah. Pemeriksaan dibatasi 5.000 pendaftar per jenjang dan memerlukan izin membaca identitas serta nilai.

Pengguna dengan izin ekspor calon dapat mengunduh pratinjau yang sedang ditampilkan sebagai PDF atau Excel. Laporan memuat jenjang, jalur, bobot, kuota, nilai dan status pratinjau. Hasil ini belum merupakan keputusan penerimaan.

### Simulasi pajak sewa

Akuntansi → Perpajakan menyediakan simulasi PPh final sewa tanah dan bangunan berdasarkan bruto yang dikonfirmasi pengguna. Perhitungan 10% mengikuti [PP 34/2017](https://pajak.go.id/id/peraturan/09lJ2gzlqL-34-tahun-2017). Simulasi tidak menyimpan atau memosting transaksi. Perlakuan khusus perlu diperiksa petugas pajak.

### Simulasi zakat fitrah

Pada Donasi & Wakaf → Ringkasan, masukkan jumlah jiwa dan nilai rupiah per jiwa yang ditetapkan amil untuk wilayah dan periode terkait. Konfirmasikan nilai, lalu pilih Hitung. Pengguna yang berizin mencatat transaksi dapat menyiapkan formulir penerimaan zakat dan memeriksanya sebelum menyimpan. Simulasi ini mencakup pembayaran uang. Penerimaan dalam bentuk makanan memerlukan prosedur pencatatan tersendiri.

Perhitungan berada di `src/lib/zakatFitrahEstimate.ts`. Tarif mengikuti penetapan setempat dan tidak diisi otomatis. [Panduan BAZNAS](https://www.baznas.go.id/zakatfitrah) menjelaskan pilihan pembayaran serta penetapan nilai menurut periode.

### Laporan penerimaan donasi

Pada Donasi & Wakaf → Transaksi, pilih rentang tanggal pada Laporan penerimaan donasi. Unduh PDF atau Excel untuk rekap bulanan menurut jenis dana. Hanya penerimaan terkonfirmasi yang dihitung. Laporan menggunakan zona waktu pesantren dan tidak menyertakan identitas donatur. Izin ekspor serta akses nominal diperlukan.

Perhitungan memakai nilai desimal dari catatan sumber melalui `src/lib/donationReceiptReport.ts`. Snapshot Donasi dibatasi 10.000 transaksi. Jika batas terlampaui, layanan meminta peninjauan kapasitas laporan sebelum data dapat dimuat.

E-Rapor Akademik yang sudah terbit dapat diunduh sebagai PDF atau Excel dari kartu santri. Ekspor memakai nilai dan catatan yang tersedia pada rapor terbit sesuai akses pengguna.

### Simulasi zakat mal

1. Buka Donasi & Wakaf → Ringkasan. Pilih jenis harta dan masukkan nilai harta yang diperhitungkan serta harga emas per gram pada tanggal penilaian.
2. Konfirmasikan haul bila telah terpenuhi, lalu pilih Hitung. Estimasi diberikan setelah nisab dan haul terpenuhi.
3. Pengguna berizin dapat memilih Siapkan pencatatan untuk mengisi formulir penerimaan zakat. Periksa data sebelum menyimpan. Simulasi tidak mencatat transaksi secara otomatis.

Dasar simulasi mengikuti [panduan zakat mal BAZNAS](https://baznas.go.id/artikel-show/Dari-Nisab-hingga-Perhitungan%2C-Panduan-Menunaikan-Zakat-Mal/2746). Kategori lain dan kebijakan penilaian khusus memerlukan penetapan tersendiri.

### Tabungan santri

Setoran sekaligus per kelas tersedia melalui `src/components/StudentSavingsBulkDeposits.tsx` dan migrasi `20270524000000_student_savings_bulk_deposits.sql`. Pengajuan memakai daftar kelas dan santri aktif, menyimpan seluruh baris dalam satu transaksi, dan memerlukan pemeriksa lain sebelum pembukuan. Pengulangan permintaan menggunakan identitas yang sama. Uji integrasi tersedia di `supabase/tests/student_savings_bulk_deposits.test.sql`.

1. Buka Keuangan dan Anggaran → Akuntansi → Tabungan Santri, lalu pilih badan hukum.
2. Buat program dengan akun kas/bank dan akun liabilitas tabungan yang aktif. Tentukan saldo minimum serta bulan penarikan jika diperlukan.
3. Minta Admin lain yang berizin menyetujui program. Konfigurasi yang telah dibuat tidak dapat diubah.
4. Cari santri aktif, pilih program dan jenis transaksi, lalu isi nominal serta referensi. Pemeriksa lain menyetujui atau menolak pengajuan.
5. Setoran dan penarikan yang disetujui menghasilkan jurnal berpasangan pada periode terbuka. Penarikan diperiksa terhadap saldo dan jadwal. Pengajuan tidak memindahkan dana secara otomatis.

Saldo awal historis dan koreksi jurnal lama memerlukan rekonsiliasi tersendiri. Jangan memasukkan setoran baru untuk kas yang sudah tercatat dalam buku besar tanpa rencana pembukaan yang disetujui.

### Tagihan banyak santri

1. Buka Keuangan dan Tagihan, lalu pilih Terbitkan tagihan.
2. Pilih Banyak santri, saring berdasarkan kelas atau nama, lalu pilih penerima.
3. Pilih jenis tagihan dari referensi aktif, isi periode, nominal dan tanggal jatuh tempo bila diperlukan.
4. Simpan dan periksa jumlah tagihan baru serta tagihan yang sudah ada. Ulangi untuk kelompok berikutnya jika melampaui 500 santri.

### Laporan umur piutang

Admin dengan izin ekspor keuangan dapat membuka Laporan umur piutang pada tab Tagihan. Laporan memakai saldo tagihan saat ini dan filter unit yang sedang dipilih. Saldo dipisahkan menurut umur keterlambatan 1–30, 31–60, 61–90, dan lebih dari 90 hari. Tagihan tanpa jatuh tempo tampil terpisah. Unduh PDF atau Excel untuk rincian per tagihan.

Perhitungan ada di `src/lib/financeReceivableAging.ts` dan tampilan di `src/components/FinanceReceivableAging.tsx`. Admin dengan akses buku besar dapat memilih tanggal posisi sebelumnya. Laporan historis memakai tanggal penerimaan yang tercatat di buku besar dan menolak ekspor jika jumlah penerimaan belum cocok dengan saldo dibayar pada tagihan. Riwayat lama tanpa bukti penerimaan lengkap perlu direkonsiliasi dahulu. Snapshot keuangan memiliki batas pemindaian aman yang berlaku untuk tampilan dan ekspor.

Di bagian Daftar tindak lanjut, Admin berizin dapat mengunduh tagihan lewat jatuh tempo yang belum lunas sebagai PDF atau Excel. Tagihan yang sedang menunggu verifikasi, sudah lunas, atau tidak memiliki jatuh tempo dikecualikan. Daftar ini tidak mengirim pengingat. Perhitungan berada di `src/lib/financeCollectionFollowUp.ts`.

Wali melihat pengingat tagihan yang jatuh tempo dalam tiga hari, hari ini, atau telah menunggak ketika membuka Keuangan. Pemberitahuan dihitung dari tagihan terhubung yang belum lunas dan mengecualikan pembayaran yang menunggu verifikasi. Pengiriman pengingat terjadwal melalui kanal eksternal belum tersedia.

Pencatatan awal kehadiran pegawai mendukung antrean luring terenkripsi pada perangkat tepercaya. Salinan tanggal dan daftar pegawai dibatasi cakupan izin serta masa berlaku empat jam sejak data berhasil dimuat. Perubahan catatan yang sudah ada memerlukan koneksi. Fungsi `record_hris_attendance_offline` memeriksa konflik dalam transaksi dan mempertahankan idempotensi fungsi kehadiran yang sudah ada. Uji SQL tersedia di `supabase/tests/hris_offline_attendance.test.sql` dan uji antrean di `scripts/offline-outbox-browser-fixture.ts`.

### Laporan penerimaan tagihan

Pada tab Buku Besar, Admin yang memiliki izin membaca tagihan dan mengekspor buku besar dapat membuka Laporan penerimaan tagihan. Pilih rentang tanggal dan unit, lalu unduh PDF atau Excel. Laporan mengambil penerimaan tercatat dari buku kas, mengelompokkan menurut jenis tagihan, dan mengecualikan titipan koperasi. Catatan tanpa hubungan tagihan yang tersedia ditandai tidak terpetakan. Perhitungan berada di `src/lib/financeCollections.ts`.

### Tagihan cicilan

Pada Keuangan dan Tagihan, pilih Terbitkan cicilan. Pilih jenis tagihan aktif, periode, total per santri, jumlah cicilan, tanggal jatuh tempo berurutan, dan santri. Pratinjau membagi rupiah utuh secara merata dan menempatkan sisa pembagian pada cicilan awal. Maksimal 500 tagihan per permintaan. Konflik dengan tagihan lama yang berbeda membatalkan seluruh penerbitan. Pembayaran tetap mengikuti alur tagihan biasa.

Implementasi menggunakan `src/lib/financeInstallments.ts`, `src/components/FinanceInstallmentForm.tsx`, dan migrasi `20270522000000_finance_installment_bills.sql`. Uji transaksi sintetis di VQE mencakup pengulangan, konflik, dan batas akses. Penjadwalan pengingat dan pembebasan berbasis kebijakan masih memerlukan pengembangan.

### Penilaian Diniyah

1. Siapkan mata pelajaran dan kurikulum/jenjang pada referensi Akademik.
2. Pada pengaturan penilaian Diniyah, pilih pasangan referensi, kelompok pelajaran, ambang dan bobot. Jumlah bobot harus 100%.
3. Simpan versi aturan. Pada penilaian, pilih aturan yang sesuai dan masukkan nilai tiap komponen.
4. Periksa nilai akhir dan rapor. Perubahan aturan berikutnya membuat versi baru sehingga nilai lama mempertahankan dasar penilaiannya.

### Pengumuman dan kehadiran

1. Pada Pusat Komunikasi, buat pengumuman dan pilih kelas Wali Santri atau Santri. Periksa jumlah penerima sebelum menerbitkan.
2. Penerima dapat membaca sesuai relasi aktif. Konfirmasi baca tersedia bagi akun yang memiliki izin.
3. Pilih Jadwalkan penerbitan untuk menentukan waktu sesuai zona pesantren. Jadwal dapat dibatalkan sebelum diterbitkan. Server memeriksa jadwal setiap menit selama layanan berjalan. Jadwal yang lewat diproses setelah layanan kembali aktif.
4. Pada SDM → Kehadiran, pilih rentang tanggal dan unit pada rekap. Unduh PDF, Excel, atau CSV jika diperlukan. Rekap menghitung catatan kehadiran yang tersedia.

### Sertifikat Tahfidz

1. Buka Tahfidz → Munaqasyah dan cari hasil ujian berstatus selesai dengan keputusan lulus.
2. Atur bobot dan batas predikat pada Pengaturan bobot dan predikat ujian. Aturan berlaku untuk penyelesaian ujian berikutnya sesuai jenisnya.
3. Isi nilai tiap komponen saat menyelesaikan ujian yang memiliki rubrik.
4. Pilih Sertifikat untuk melihat nama, juz, nilai, predikat bila tersedia, dan referensi hasil ujian.
5. Nomor terbit otomatis saat hasil lulus disimpan oleh Admin atau Ustadz dengan izin penerbitan dan cetak. Jika penerbitan tertunda, petugas berizin dapat memilih Terbitkan nomor sertifikat. Nomor mengikuti seri Tahfidz dan tetap sama saat dicetak ulang. Ustadz dibatasi pada halaqah aktif yang diampunya.
6. Pilih Cetak / PDF pada pratinjau. Izin cetak dan penerbitan dapat diatur di Hak Akses Pengguna. Referensi hasil ujian tetap dicantumkan dan belum merupakan tanda tangan digital.

Pada ringkasan Tahfidz, tombol PDF dan Excel mengambil seluruh peringkat sesuai cakupan akun dan izin ekspor. Ekspor mendukung hingga 5.000 peserta dan menolak hasil yang tidak lengkap. Untuk cakupan lebih besar, administrator perlu menyiapkan laporan terpisah.

### Rekap kehadiran asrama

Pada Asrama → Kehadiran, pilih tanggal dan gunakan pencarian bila diperlukan. Unduh PDF atau Excel untuk rekap per kamar sesuai daftar yang tampil. Rekap memisahkan Hadir, Ghaib, dan Belum ditandai. Nama dan NIS santri tidak disertakan. Unduhan tersedia setelah daftar tanggal tersebut berhasil dimuat.

Perhitungan berada di `src/lib/boardingAttendanceReport.ts` dan tombol di `src/pages/SupabaseBoardingAttendanceManager.tsx`. Pengujian mencakup pengelompokan kamar, status belum dicatat, dan unduhan PDF serta Excel dengan data sintetis.

## Integrasi, keamanan dan penerapan

Pegawai yang ditugaskan ke unit aktif dapat mengajukan pengeluaran untuk unit tersebut jika Admin memberikan izin Keuangan, tab Pengeluaran, kolom permintaan, dan tindakan pengajuan. Pegawai hanya membaca pengajuannya sendiri. Persetujuan, tagihan, dan buku besar tetap dibatasi. Penugasan unit diatur pada Manajemen Pengguna. Pengujian SQL sintetis mencakup penolakan lintas unit, lintas tenant, izin yang tidak lengkap, dan pengulangan permintaan.

- Seluruh pilihan menggunakan data tenant aktif. Pembatasan akses tetap diterapkan pada API atau fungsi database yang relevan. Uji akun lintas unit dan peran sebelum membuka akses.
- Aturan Diniyah disimpan secara berversi. Riwayat nilai dan transaksi lama dipertahankan. Pengumuman kelas baru memakai identitas referensi kelas dan relasi Wali–Santri yang aktif.
- Migrasi 20270517–20270521 diuji di VQE. Uji transaksi tabungan menggunakan data sintetis dalam transaksi yang dibatalkan. Uji API penjadwalan memakai tenant sintetis yang telah dibersihkan. Rubrik Tahfidz berlaku saat ujian diselesaikan dan menyimpan versi yang dipakai. Jadwal historis hasil impor tidak otomatis diterbitkan. Pengujian produksi, rekonsiliasi ledger migrasi, serta bukti pemulihan cadangan tetap menjadi bagian prosedur penerapan Production.
- Pengembangan lanjutan yang teridentifikasi di matriks memerlukan penetapan kebutuhan dan pengujian. Ketersediaan menu di sumber saja belum membuktikan aktivasi di setiap hosting.

## Pembaruan penelusuran publik 18 Desember 2026

Halaman [Keuangan](https://www.akademu.id/keuangan), [Akademik](https://www.akademu.id/akademik), [Tahfidz](https://www.akademu.id/tahfidz), [Boarding](https://www.akademu.id/boarding) dan [PPDB](https://www.akademu.id/ppdb) diperiksa kembali. Halaman publik menunjukkan alur penerimaan kas, jurnal dan kuitansi, jurnal mengajar dan rapor, setoran hingga sertifikat, izin dan kunjungan, serta kuota per jalur. Perilaku internal produk pembanding belum diverifikasi.

[Add-on CBT](https://www.akademu.id/addon-cbt) menampilkan contoh kartu peserta dan penguncian perangkat. ERP4 menambahkan cetak kartu dari penugasan yang telah dimuat pada Hasil & Analitik, dengan izin khusus dan pembatasan 100 kartu. Kartu berisi nama, kelas dan ujian. Integrasi pengunci perangkat serta penilaian efektivitasnya masih perlu verifikasi terpisah. Bukti implementasi ada pada `src/components/CbtParticipantCards.tsx`, `src/lib/cbtParticipantCards.ts` dan `src/rbac.ts`.

Jurnal KBM dapat masuk antrean terenkripsi dengan cakupan akun dan unit, sedangkan jadwal dapat dibaca dari salinan terakhir. Penyimpanan Akademik dan SDM memakai identitas permintaan yang sama ketika respons hilang. Bukti berada pada `src/lib/offlineAcademicJournal.ts`, `src/components/OfflineAcademicJournal.tsx`, `src/pages/SupabaseAcademicManager.tsx` dan `src/pages/SupabaseHrisManager.tsx`.

Pada PPDB, pratinjau seleksi menandai seluruh peserta dengan nilai seri yang melintasi batas kuota sebagai perlu ditinjau. Sistem tidak menetapkan hasil penerimaan dari pratinjau. Perhitungan dan pengujian tersedia di `src/lib/ppdbSelectionPreview.ts` dan `scripts/test-ppdb-selection-preview.ts`.

Register penggajian terhubung ke pegawai SDM dan jurnal akuntansi melalui `src/components/PayrollRegister.tsx` serta migrasi `20270526000000` dan `20270527000000`. Pengajuan, persetujuan terpisah, ekspor, dan pencatatan total iuran pemberi kerja mendukung proses internal. Penghitungan tarif, alokasi iuran per pegawai dan transfer bank belum tercakup.

Jalur PPDB dan kuota kini disimpan per jenjang melalui `src/components/PpdbSelectionTracks.tsx` dan migrasi `20270528000000`. Admin berizin menetapkan jalur pada calon yang telah terhubung ke jenjang. Pratinjau per jalur memakai kuota tersimpan dan bobot yang dipilih saat pratinjau. Pendaftar lama tetap belum ditetapkan jalurnya sampai dipilih. Hasil seri tetap memerlukan tinjauan panitia. Uji isolasi tenant, revisi, izin langsung, dan pemulihan transaksi tersedia di `supabase/tests/ppdb_selection_tracks.test.sql`.

Bantuan masa terakhir pada register Desember memakai penghitungan tahunan yang sudah tersedia. Cakupannya pegawai tetap dalam negeri dengan satu pemberi kerja selama setahun penuh tanpa fasilitas khusus. Selisih negatif ditampilkan untuk pemeriksaan pengembalian terpisah. Dasar penghitungan mengikuti penjelasan [DJP tentang PMK 168/2023](https://pajak.go.id/id/peraturan/wj1rkowdL2-168-tahun-2023) dan [contoh penghitungan DJP](https://pajak.go.id/media/pembuatan-bukti-pemotongan-pph-pasal-21-tahunan-a1-1-1cf6e1b5#page=16). Bukti antarmuka tersedia di `src/components/PayrollPph21FinalAssistant.tsx`.

## Potongan tagihan dan beasiswa

Pada Keuangan dan Tagihan → Terbitkan tagihan, Admin dapat memilih Diskon atau Beasiswa dan memasukkan potongan per santri. Nominal harus lebih dari nol dan lebih kecil dari nominal awal. Daftar tagihan menampilkan nominal bersih, potongan, dan nominal awal. Penerbitan banyak santri memakai potongan yang sama untuk setiap santri terpilih.

Potongan berlaku untuk tagihan baru. Tagihan yang sudah ada dilewati tanpa perubahan. Pencatatan nominal awal dan alasan berlangsung dalam transaksi yang sama dengan penerbitan melalui `20270606000000_finance_bill_discounts.sql`.

Pembebasan penuh tersedia melalui kebijakan jenis tagihan dan masa berlaku, pengajuan, serta persetujuan pengguna lain. Migrasi `20270610000000` dan `20270611000000` menjaga riwayat piutang serta menolak pembebasan tagihan yang telah terkait pembayaran, gateway, atau akuntansi. Koreksi transaksi yang telah terkait jurnal memerlukan proses akuntansi tersendiri. Tidak ada jurnal kas otomatis dari pembebasan.

Pada tab Tagihan, Admin dengan izin ekspor buku besar dapat membuka Laporan potongan dan beasiswa. Pilih rentang tanggal penerbitan dan unit, lalu unduh PDF atau Excel. Rekap mengelompokkan nominal awal, potongan, dan nominal bersih per bulan, unit, serta jenis tanpa identitas santri. Perhitungan tersedia di `src/lib/financeDiscountReport.ts`.

## Pusat Data Analitik

Tab Kualitas Data memeriksa kelengkapan jenis kelamin santri aktif dan tahap pendaftaran, serta pengelompokan status tagihan terbuka. Hasil ditampilkan sebagai jumlah dan persentase dari agregat yang konsisten sesuai akses modul. Status tagihan di luar tiga kelompok utama memerlukan peninjauan sesuai kebijakan, tanpa menyimpulkan kesalahan pencatatan. Perhitungan berada di `src/utils/dashboardDataQuality.ts`. Ringkasan Eksekutif tetap menyediakan indikator utama.

Ringkasan Eksekutif mempertahankan indikator utama. Tren Keuangan memisahkan analisis perubahan bulanan, rata-rata tiga bulan dan penanda tinjauan dari ringkasan tersebut. Perhitungan berada di `src/utils/dashboardFinanceTrend.ts` dan ekspor di `src/components/FinanceTrendAnalysis.tsx`. Penanda menggunakan ambang tetap 20% atau arus kas negatif. Data bulan berjalan tidak dianggap sebagai bulan lengkap.

Proyeksi arus kas tiga bulan membandingkan tren linear dengan rata-rata tiga bulan melalui pengujian bergulir pada maksimal tiga bulan historis. Proyeksi memerlukan enam bulan lengkap berturut-turut sejak aktivitas pertama. Metode dan kesalahan absolut historis ditampilkan bersama hasil. Proyeksi belum memperhitungkan perubahan kebijakan atau pola musiman. Uji perhitungan tersedia di `scripts/test-dashboard-finance-trend.mjs`.

## Rekap keterlambatan izin Asrama

Pada Asrama → Perizinan, petugas berizin dapat melihat rekap per santri menurut tanggal kembali dalam zona waktu pesantren. Rekap menghitung jumlah kembali, jumlah terlambat, dan total menit keterlambatan. Catatan tanpa waktu lengkap dikecualikan. Ekspor PDF dan Excel memerlukan izin ekspor rekap. Sumbernya mengikuti cakupan izin yang sudah dimuat untuk petugas. Perhitungan berada di `src/lib/boardingLateReturnReport.ts` dan pengujian di `scripts/test-boarding-delay-report.ts`.

## Tindak lanjut 18 Desember

Laporan penggunaan dana per periode mencocokkan penghasilan dan beban dengan laporan yang disetujui sebelum ekspor PDF/Excel. Rekap keterlambatan Asrama dan potongan tagihan melengkapi pemeriksaan operasional. Gateway Virtual Account menambahkan simulator dan adaptor Midtrans di src/server/midtransVirtualAccount.ts. Uji penyedia langsung memerlukan kunci sandbox dan aktivasi merchant. Kesetaraan penuh dengan sistem pembanding masih memerlukan verifikasi fitur yang tidak dipublikasikan.

### Keputusan seleksi per jalur

Keputusan diterima, cadangan bernomor, dan ditolak memerlukan persetujuan pengguna lain. Kuota dan perubahan kelompok nilai diperiksa sebelum persetujuan. Cadangan dapat diusulkan kembali untuk diterima. Bukti ada pada migrasi 20270612000000–20270614000000, serta supabase/tests/ppdb_selection_decisions.test.sql. Calon tanpa jalur tetap mengikuti alur lama.

### Pembaruan lampiran pengumuman 19 Desember

Komunikasi menyediakan lampiran PDF privat pada pengumuman, termasuk jadwal berulang dan pemeriksaan penerima saat mengunduh. Bukti ada pada src/server/communicationAttachment.ts, src/server/communicationAnnouncements.ts, migrasi 20270618000000 dan pengujian terkait. Batas satu PDF 3 MB. Pengiriman email eksternal masih memerlukan integrasi tersendiri.

## Tindak lanjut pengingat tagihan

Penjadwalan email pengingat per tagihan dan rangkaian terbatas untuk beberapa tagihan tersedia melalui antrean server dan penyedia Resend yang harus diaktifkan secara eksplisit. Relasi Wali, izin, dan status tagihan diperiksa kembali saat pengiriman. Pengujian menggunakan penyedia sintetis dan transaksi staging. Pengiriman nyata masih memerlukan verifikasi penyedia. Lihat docs/active/10_MODULES/FINANCE_BILL_EMAIL.md.

### Kunjungan Wali

Halaman [Boarding Akademu](https://www.akademu.id/boarding) menampilkan pemesanan kunjungan dengan maksimal empat pengunjung dan persetujuan petugas. ERP4 menyediakan Asrama → Kunjungan Wali melalui `src/pages/SupabaseBoardingVisitsManager.tsx`, `src/server/boardingGuardianVisits.ts` dan migrasi `20270622000000_boarding_guardian_visits.sql`. Wali mengajukan jadwal untuk santri yang terhubung. Admin dan Ustadz dalam penugasan memproses sesuai izin. Konflik jadwal per santri diperiksa dalam transaksi. Kunjungan memiliki riwayat persetujuan dan kedatangan. Pengaturan kapasitas ruang serta integrasi reservasi fasilitas fisik memerlukan pengembangan tersendiri. Uji SQL sintetis berada di `supabase/tests/boarding_guardian_visits.test.sql`.
## Tindak lanjut dana terikat 19 Desember

Pengungkapan pelepasan dana dapat ditandai dari pasangan baris jurnal reklasifikasi terposting, termasuk alokasi sebagian pada jurnal majemuk. Dasar dan persetujuan pemeriksa lain diperlukan. Jumlah dibatasi sisa kedua baris. Pembalikan terposting dicatat pada tanggal pembalikannya dalam laporan. Bukti ada di migrasi 20270703000000 dan 20270704000000.

Laporan Penggunaan Dana menambahkan saldo awal, penghasilan, beban, mutasi aset neto dan saldo akhir dari baris jurnal terposting yang ditandai dana terikat. Rincian dapat dibuka ke jurnal. Ringkasan dapat diekspor sesuai izin. Laporan ini melengkapi pertanggungjawaban batas belanja, serta belum mengidentifikasi pelepasan pembatasan secara otomatis.

Sumber `accounting_restricted_fund_activity`, migrasi `20270702000000`, dan `supabase/tests/accounting_restricted_fund_activity.test.sql`. Rujukan kebijakan tetap [Pedoman Akuntansi Pesantren 2024](https://web.iaiglobal.or.id/assets/files/file_berita/Pedoman%20Pesantren%202024.pdf). Penetapan dan persetujuan pelepasan memerlukan kebijakan lembaga.

### Tren Tahfidz per halaqah

Pusat Data Analitik → Capaian Tahfidz membandingkan enam bulan lengkap
antarhalaqah aktif. Rincian menampilkan ayat baru dan jumlah santri yang
menyetorkannya per bulan. Tanggal pertama ayat tercatat dipakai untuk setiap
santri dan halaqah. Ayat pada dua halaqah dapat dihitung di masing-masing
kelompok. Peringkat individu tetap tersedia di modul Tahfidz.

Analisis dibatasi 500 halaqah dan mengikuti izin modul serta tab. Sumbernya
migrasi `20270709000000`, dengan pengujian di
`supabase/tests/tahfidz_cohort_analytics.test.sql`.

### Pendaftaran LMS per kelas

Halaman [LMS Akademu](https://www.akademu.id/addon-lms) menjelaskan
pendaftaran otomatis dari kelas dan penugasan pengajar. ERP4 menyediakan
pendaftaran sekaligus dari daftar santri aktif kelas melalui Kursus & Materi.
Admin meninjau jumlah peserta baru sebelum menyimpan. Fungsi
`enroll_lms_class` memeriksa tenant, kursus terbit, kelas aktif, dan perubahan
daftar. Riwayat yang sudah ada dipertahankan, termasuk status selesai dan
keluar. Batas satu proses adalah 500 santri.

Admin dapat mengaktifkan aturan kursus dan kelas untuk mendaftarkan santri
yang masuk atau kembali aktif. Aturan berlaku untuk kedatangan berikutnya.
Gunakan pratinjau untuk peserta yang sudah berada di kelas. Aturan tidak
menarik peserta dari kursus lama atau mengubah riwayat selesai dan keluar.
Penarikan otomatis serta penugasan pengajar otomatis masih memerlukan
kebijakan lanjutan. Bukti tersedia di
`supabase/migrations/20270710000000_lms_class_enrollment.sql`,
`supabase/migrations/20270711000000_lms_class_enrollment_rules.sql`,
`supabase/tests/lms_class_enrollment.test.sql`,
`supabase/tests/lms_class_enrollment_rules.test.sql` dan
`scripts/test-lms-uat-http.mjs`.

### Tahsin dan riwayat bacaan

Tahfidz → Riwayat Setoran menyediakan pencatatan tahsin untuk Iqra,
Qiroati, Tilawati, dan Ummi. Petugas memilih santri yang sudah berada dalam
halaqah, buku, jilid, rentang halaman, serta hasil Lanjut, Ulang, atau Tuntas.
Riwayat mengikuti cakupan akun. Catatan tahsin tidak menambah jumlah ayat
hafalan pada peringkat. Batas jilid dan halaman merupakan batas input teknis,
belum katalog halaman per edisi buku.

Izin mengikuti tab Riwayat Setoran dan tindakan pencatatan setoran. Ustadz
dibatasi pada halaqah tugasnya. Penyimpanan ulang dengan kunci yang sama
mengembalikan catatan yang sama. Pencatatan tahsin memerlukan koneksi.
Sumbernya migrasi `20270712000000`, `src/server/supabaseTahfidz.ts`,
`src/components/SupabaseTahsinProgress.tsx`, serta pengujian
`supabase/tests/tahsin_reading_progress.test.sql`.

### Pengungkapan beban menurut sifat

Penyajian PSAK 118 mendukung pemetaan akun dan pusat biaya, perbandingan
periode tertutup, serta tambahan kapitalisasi berbukti. Rancangan memerlukan
persetujuan pengguna lain. Sumber dan batas penilaian tercatat dalam
`docs/active/10_MODULES/ACCOUNTING_REPORTS_AND_TAX.md` dan
`supabase/migrations/20270713000000_accounting_expense_nature_disclosure.sql`.
Pemetaan dan kelengkapan pengungkapan tetap perlu ditinjau akuntan.

### Antrean tahsin saat luring

Petugas dapat mencatat tahsin baru pada perangkat tepercaya yang telah
menyimpan daftar santri dan halaqah saat daring. Server memeriksa kembali
izin serta keanggotaan saat sinkronisasi. Riwayat tetap memerlukan koneksi.
Lihat `docs/active/05_ARCHITECTURE/OFFLINE_RESILIENCE.md`.

Pembaruan 19 Desember 2026: tren kehadiran akademik lintas tanggal tersedia
pada kelas berizin dengan ekspor agregat dan batas rentang 31 hari. Hari tanpa
catatan ditampilkan terpisah. Kontrak diuji melalui
`academic_class_attendance_trends.test.sql`.

### Pemberitahuan email pengumuman

Penerbit berizin dapat memilih pemberitahuan email saat menerbitkan atau
menjadwalkan pengumuman. Antrean memeriksa kembali penerima dan izin penerbit.
Pengiriman memakai konfigurasi server per pesantren dan penyedia Resend.
Lihat [panduan](../10_MODULES/COMMUNICATION_ANNOUNCEMENT_EMAIL.md) dan
`communication_announcement_email.test.sql`. Pengiriman nyata memerlukan
konfigurasi penyedia yang sah.

### Pengajar LMS dari jadwal akademik

Admin dapat menghubungkan kursus ke satu jadwal akademik secara eksplisit.
Perubahan pengajar jadwal memperbarui pengajar kursus yang terhubung.
Perubahan manual atau pembatalan jadwal menandai hubungan untuk ditinjau.
Pendaftaran peserta tetap dipertahankan. Lihat
`supabase/migrations/20270720000000_lms_schedule_instructor_sync.sql` dan
`supabase/tests/lms_schedule_instructor_sync.test.sql`.
### Persiapan pelunasan SPP otomatis

Aturan pelunasan yang telah disetujui dapat diaktifkan per badan hukum.
Penerimaan baru masuk antrean dan menghasilkan rancangan bila akrual sudah
terposting serta sisanya mencukupi. Transaksi yang memerlukan penilaian
ditandai untuk ditinjau. Posting tetap melalui persetujuan terpisah.
Implementasi dan uji tercatat pada migrasi
`20270726000000_accounting_spp_settlement_automation.sql` dan
`supabase/tests/accounting_spp_settlement_automation.test.sql`.

### Rekap kapasitas kamar

Daftar Penempatan Kamar menyediakan rekap jumlah santri aktif dan sisa
kapasitas per kamar dalam cakupan akun. Kamar kosong dan kapasitas yang belum
terisi tetap terlihat. Santri tanpa kamar atau dengan relasi kamar tidak aktif
atau tidak ditemukan dihitung terpisah. Ekspor PDF dan Excel tunduk pada izin
`boarding.action.export-room-occupancy` dan tidak menyertakan identitas santri.
Rekap menunjukkan penempatan saat ini, tanpa riwayat kehadiran fisik.

Bukti perhitungan ada di `src/lib/boardingOccupancyReport.ts` dan pengujian di
`scripts/test-boarding-occupancy-report.ts`.
