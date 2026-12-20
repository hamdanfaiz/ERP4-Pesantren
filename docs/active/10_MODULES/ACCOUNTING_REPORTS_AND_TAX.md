# Akuntansi dan perpajakan pesantren

## Laporan mutasi aset tetap

Pada Akuntansi → Aset Tetap, pilih badan hukum dan rentang hingga 366 hari.
Laporan menampilkan biaya awal, penambahan, pelepasan neto, akumulasi awal,
akumulasi bawaan, penyusutan, akumulasi pelepasan, dan nilai buku akhir per aset.
Hanya register disetujui dan jurnal terposting yang dihitung. Pembalikan masuk
pada tanggal jurnal pembalik. Akumulasi bawaan berasal dari jurnal saldo awal
yang ditautkan saat registrasi. Perpindahan lokasi fisik dicatat pada riwayat
Sarana dan Prasarana, tanpa mengubah nilai buku. Unduhan PDF dan Excel tersedia
bagi pengguna dengan izin ekspor buku besar.

Sumber laporan berada pada migrasi `20270729000000_accounting_fixed_asset_rollforward.sql`.
Uji siklus aset, batas periode, dan isolasi badan hukum tersedia dalam
`supabase/tests/accounting_foundation.test.sql`.

## Pengungkapan pelepasan pembatasan dana

Pada Akuntansi → Penggunaan Dana, pilih periode hingga 366 hari dan tampilkan pengungkapan. Pilih jurnal reklasifikasi yang telah terposting, isi dasar pelepasan, lalu ajukan. Pemeriksa lain menyetujui atau menolak. Ringkasan yang disetujui dapat diekspor ke PDF atau Excel sesuai izin. Pembalikan terposting dihitung pada tanggal pembalikan.

Pemilihan tersedia untuk pasangan baris akun aset neto dengan debit pada dana berpembatasan eksternal dan kredit pada dana tanpa pembatasan, termasuk jurnal majemuk. Isi nominal sebagian atau seluruhnya. Alokasi tidak boleh melampaui sisa pada masing-masing baris. Pengungkapan tidak membuat atau mengubah jurnal. Penetapan dasar pelepasan tetap menjadi keputusan penyusun laporan.

Sumber accounting_release_report dan accounting_release_mutate berada pada migrasi 20270703000000 dan 20270704000000. Uji tersedia di supabase/tests/accounting_restricted_release.test.sql, supabase/tests/accounting_release_allocations.test.sql dan scripts/uat-accounting-vqe.mjs.

Laporan nonlaba menambahkan pengungkapan yang disetujui ke paket, catatan, dan perubahan aset neto. Data disimpan dalam snapshot laporan beserta periode dan cakupannya. Perubahan pengungkapan setelah penyimpanan rancangan mengharuskan laporan dibuat ulang sebelum disetujui. Laporan lama yang sudah disetujui tetap memakai snapshot semula. Nomor pada pembalikan merujuk jurnal asal.

Pengungkapan juga tersedia pada ekspor komparatif kedua periode. Sumber snapshot berada pada migrasi 20270705000000 dan uji supabase/tests/nonprofit_release_disclosures.test.sql.

## Mutasi aset neto dana terikat

Pada Akuntansi → Penggunaan Dana, pilih rentang hingga 366 hari. Laporan menampilkan saldo awal, penghasilan, beban, mutasi akun aset neto dan saldo akhir per dana terikat dari jurnal terposting. Rincian menampilkan baris jurnal periode dan dapat dibuka untuk menelusuri akun lawan. Pengguna berizin dapat mengekspor ringkasan PDF atau Excel.

Saldo merupakan mutasi analitis akun penghasilan, beban dan aset neto yang diberi dimensi dana. Jurnal penutupan dan reklasifikasi termasuk dalam mutasi akun terkait. Laporan tidak mengidentifikasi pelepasan pembatasan secara otomatis dan tidak menghitung saldo kas. Periksa kebijakan serta penandaan dana bersama penyusun laporan.

Sumber baca `accounting_restricted_fund_activity` pada migrasi `20270702000000`. Uji mencakup saldo awal, mutasi, pengecualian rancangan, pembatasan akses dan rincian jurnal.

## Indikator laporan tahunan yayasan

Pada Akuntansi → Laporan Keuangan, pilih badan hukum dan periode. Jika entitas berbentuk yayasan, buka indikator laporan tahunan dan masukkan tanggal penutupan tahun buku serta nilai bantuan dan kekayaan di luar harta wakaf yang telah dikonfirmasi. Indikator menampilkan perkiraan batas penyusunan dan ambang untuk peninjauan publikasi serta audit berdasarkan UU 16/2001 Pasal 49 dan UU 28/2004 Pasal 52. Isian bersifat simulasi dan tidak disimpan. Nilai tidak otomatis diambil dari saldo aset karena cakupan harta wakaf serta bantuan perlu dikonfirmasi. Penanggung jawab perlu memeriksa penerapan ketentuan dan kewajiban lain.

## Cakupan

Tabungan Santri mendukung pengajuan setoran sekaligus per kelas untuk maksimal 100 santri. Pilih program yang disetujui, kelas aktif, dan referensi, lalu isi nominal setiap santri atau terapkan nominal bersama. Periksa jumlah sebelum mengajukan. Setiap setoran menunggu persetujuan pemeriksa lain sebelum jurnal dibuat. Jika kelas atau status santri berubah, pengajuan ditolak dan daftar perlu dimuat ulang.

Akuntansi menggunakan buku besar berpasangan yang sudah ada. Jurnal operasional tetap menjadi sumber transaksi. Jurnal rancangan harus disetujui dan diposting oleh pengguna lain. Koreksi jurnal dilakukan melalui jurnal pembalik. Hak akses dan badan hukum diperiksa pada server dan fungsi basis data.

Laporan tersedia dalam PDF dan Excel dari menu Akuntansi. Pilih badan hukum dan periode yang tepat.

| Laporan | Sumber dan penggunaan |
| --- | --- |
| Neraca saldo, buku besar, jurnal | Jurnal terposting. Buku besar ditampilkan per halaman dan dapat diekspor untuk seluruh periode, maksimal 10.000 baris. |
| Posisi keuangan, kinerja, perubahan aset neto | Pemetaan akun dan pembatasan dana pada templat laporan yang disetujui. |
| Arus kas langsung | Klasifikasi arus kas operasi, investasi, dan pendanaan pada baris kas. |
| Catatan atas laporan keuangan | Catatan yang diisi penyusun. Paket nonlaba menghasilkan lembar Excel terpisah atau satu PDF. |
| Buku kas dan bank | Akun kas pada templat yang disetujui, termasuk saldo awal dan akhir. |
| Perbandingan laporan | Dua laporan yang telah disetujui dengan templat, unit, dan dana yang sama. |
| Laporan nonlaba komparatif | Dari Perbandingan laporan, pilih dua laporan disetujui dengan periode pembanding lebih awal. Unduh paket PDF atau Excel yang memuat posisi keuangan, kinerja, perubahan aset neto, arus kas langsung, dan catatan kedua periode. |
| Pusat biaya dan proyek | Dimensi baris jurnal dan pembaliknya. |
| Dana, RKAT, aset tetap, utang pemasok, piutang SPP, pencocokan bank | Catatan dan jurnal dari alur terkait. Periksa cakupan dan tanggal batas laporan. |
| Penyajian PSAK 118 | Pemetaan kebijakan berversi untuk operasi, investasi, pendanaan, pajak penghasilan, operasi dihentikan, serta penghasilan komprehensif lain. Tersedia perbandingan periode. |
| Ukuran kinerja tetapan manajemen (UKTM) | Rekonsiliasi subtotal kebijakan dengan penyesuaian, alasan, pos laporan, dampak pajak, dan kepentingan nonpengendali. Pengungkapan periode tertutup disetujui pengguna lain dan dapat diekspor. |
| Register pajak | PPh 21, PPh 23, PPh final, PPh lain, PPN masukan dan keluaran, serta kategori lain. Catatan ditautkan ke baris jurnal terposting dan dapat direkonsiliasi dengan pelunasan. |

Paket laporan dan catatan nonlaba menyertakan rincian angka per akun dari snapshot laporan yang sama. Profil SAK EMKM dan SAK Entitas Privat juga menyertakan rincian tersebut. Pada ekspor komparatif, rincian disajikan per periode. Uraian kebijakan dan pengungkapan lain tetap ditulis serta ditinjau penyusun laporan.

## Pengendalian dan penggunaan

Pada Akuntansi → Pratinjau SPP, pilih aturan disetujui, tanggal dan uraian untuk menyiapkan hingga 25 rancangan jurnal sekaligus. Pilih sumber transaksi yang belum terhubung. Setiap sumber diperiksa server dan dibuat sebagai rancangan untuk persetujuan terpisah. Jika satu sumber gagal, proses berhenti dan jumlah yang berhasil ditampilkan. Muat ulang daftar sebelum melanjutkan jika koneksi terputus. Periksa periode, aturan yang berlaku, serta hubungan sumber sebelum menyetujui posting.

1. Siapkan bagan akun, periode, unit, dana, pusat biaya, dan proyek sesuai kebutuhan badan hukum. Periksa klasifikasi dan dasar pembatasan dana.
2. Buat kebijakan penyajian dan templat laporan. Pengguna lain menyetujui kebijakan. Tinjau akun yang belum dipetakan dan arus kas yang belum diklasifikasikan.
3. Catat transaksi melalui modul operasional atau jurnal manual yang sah. Periksa keseimbangan debit dan kredit sebelum posting. Tutup periode setelah rekonsiliasi selesai.
4. Simpan dan mintakan persetujuan laporan periode tertutup. Bandingkan laporan yang disetujui. Tinjau catatan, angka pembanding, dan rekonsiliasi kas sebelum menerbitkan laporan.
5. Untuk pajak, tetapkan jenis, arah, masa berlaku, dan dasar hukum pada aturan. Penyetuju berbeda menyetujui aturan dan catatan. Hubungkan catatan dengan jurnal dan bukti, kemudian catat pelunasan. Koreksi catatan yang belum dilunasi melalui jurnal pembalik terposting dan persetujuan terpisah.
6. Bila UKTM digunakan dalam komunikasi publik, buat pengungkapan pada periode tertutup dengan kebijakan PSAK 118 yang disetujui. Masukkan penyesuaian bertanda, dampak pajak dan kepentingan nonpengendali, serta penjelasannya. Penyetuju lain memeriksa sumber sebelum menyetujui. Sertakan hasil ekspor dalam catatan laporan dan siapkan periode pembanding yang sesuai.

## Standar dan batas penggunaan

ISAK 335 merupakan penomoran baru ISAK 35 untuk penyajian laporan entitas berorientasi nonlaba. Penyajian PSAK 118 memerlukan penilaian klasifikasi berdasarkan kegiatan utama entitas. Siapkan pengungkapan, kebijakan, rekonsiliasi ukuran kinerja yang ditetapkan manajemen bila berlaku, dan informasi komparatif bersama penyusun laporan. Templat dan ekspor mendukung penyusunan laporan. Penilaian kepatuhan akhir memerlukan penelaahan akuntan atas substansi transaksi dan pengungkapan.

Templat SAK EMKM dapat dipilih untuk entitas yang memenuhi syarat setelah kelayakannya ditetapkan penyusun laporan. Peta akun aset, liabilitas, ekuitas, pendapatan dan beban secara eksplisit. Templat memerlukan persetujuan pengguna lain. Laporan posisi keuangan, laba rugi dan catatan tersedia dalam PDF/Excel, termasuk perbandingan dua laporan yang disetujui dengan cakupan sama. Laporan lama mempertahankan profil dan pemetaan semula. Pengukuran, pengungkapan serta kelayakan penggunaan standar perlu ditinjau akuntan. Rujukan komponen laporan tersedia pada [SAK EMKM paragraf 3.8–3.10 IAI](https://www.iaiglobal.or.id/v03/files/file_sak/emkm/files/basic-html/page20.html).

Profil SAK Entitas Privat menyediakan posisi keuangan, laba rugi dan penghasilan komprehensif lain, perubahan ekuitas, arus kas langsung, serta catatan dalam paket PDF/Excel. Pilih profil sesuai kelayakan entitas dan petakan akun penghasilan komprehensif lain secara eksplisit. Perbandingan menggunakan dua laporan yang disetujui dengan templat, unit, dan dana yang sama. Persetujuan templat dan laporan dilakukan pengguna berbeda. Transaksi dan laporan historis tetap dipertahankan. Klasifikasi, kebijakan pengukuran, pengungkapan, serta kelayakan penggunaan standar memerlukan penelaahan akuntan. Rujuk [SAK Entitas Privat IAI](https://web.iaiglobal.or.id/SAK-EP-Efektif/SAK%2520Entitas%2520Privat%2520Efektif%2520Per%25201%2520Januari%25202025).

Register pajak mendukung pencatatan dan rekonsiliasi internal. Tarif dan dasar pengenaan ditetapkan dari dokumen serta aturan yang berlaku untuk jenis transaksi dan status badan. Perlakuan PPN, pembetulan SPT, dan pelaporan ke sistem DJP memerlukan verifikasi petugas pajak. Sistem belum mengirim SPT secara otomatis.

Unduhan register pajak memerlukan izin ekspor register dan akses nominal akuntansi. Pilih rentang tanggal dan tampilkan catatan sebelum mengunduh. Laporan diperiksa kembali terhadap revisi data saat ekspor berlangsung.

### Simulasi PPh 21 bulanan

Pada Akuntansi → Perpajakan, buka Simulasi PPh 21 bulanan. Pilih status PTKP yang telah ditetapkan dan masukkan bruto satu bulan untuk pegawai tetap pada masa pajak selain masa terakhir. Tarif mengikuti tabel A, B, atau C dalam [lampiran PP 58/2023](https://peraturan.bpk.go.id/Download/332609/PP%20Nomor%2058%20Tahun%202023.pdf). Simulasi mengalikan bruto dengan tarif efektif dan membulatkan estimasi ke bawah ke rupiah penuh.

Masa terakhir, termasuk saat pegawai berhenti sebelum Desember, memerlukan penghitungan tahunan menurut ketentuan yang berlaku. Fasilitas pajak khusus dan jenis penerima lain juga memerlukan penilaian tersendiri. Simulasi tidak mencatat jurnal, memotong gaji, atau mengirim laporan pajak. Periksa hasil bersama petugas pajak berdasarkan [PMK 168/2023](https://jdih.kemenkeu.go.id/dok/pmk-168-tahun-2023/summary).

Perhitungan berada di `src/lib/pph21MonthlyEstimate.ts`. Jalankan `npm run test:pph21-monthly` untuk memeriksa batas setiap lapisan tarif.

Simulasi PPh 21 setahun tersedia untuk pegawai tetap dalam negeri dengan satu pemberi kerja selama satu tahun penuh tanpa fasilitas khusus. Masukkan neto setahun setelah pengurang yang sah, status PTKP, dan potongan sebelumnya. Simulasi menghitung PKP dalam ribuan rupiah penuh, tarif progresif Pasal 17, serta selisih potongan. Selisih lebih potong memerlukan penanganan sesuai ketentuan. Penghitungan untuk pegawai yang berhenti di tengah tahun atau memiliki kondisi khusus memerlukan penilaian tersendiri. [Panduan DJP](https://pajak.go.id/media/pembuatan-bukti-pemotongan-pph-pasal-21-tahunan-a1-1-1cf6e1b5) menjelaskan penghitungan masa terakhir.

Referensi resmi

- [Pedoman Akuntansi Pesantren 2024](https://web.iaiglobal.or.id/assets/files/file_berita/Pedoman%20Pesantren%202024.pdf)
- [Pengesahan amendemen ISAK 335](https://web.iaiglobal.or.id/Berita-IAI/detail/pengesahan_amendemen_isak_335)
- [Pengesahan PSAK 118](https://web.iaiglobal.or.id/Berita-IAI/detail/pengesahan_psak_118_penyajian_dan_pengungkapan_dalam_laporan_keuangan)
- [Direktorat Jenderal Pajak](https://www.pajak.go.id/)

### Simulasi PPh 23

Pada bagian Perpajakan, buka Simulasi PPh 23. Pilih jenis transaksi yang telah ditetapkan sebagai objek PPh 23 dan masukkan dasar pemotongan tanpa PPN setelah pengecualian yang sah. Simulasi dibatasi untuk penerima dalam negeri dengan NPWP valid dan tanpa pengecualian atau PPh final. Tarif untuk jasa yang memenuhi ketentuan dan sewa harta selain tanah atau bangunan adalah 2%, sedangkan bunga dan royalti yang memenuhi ketentuan menggunakan 15%. Hasil tidak disimpan atau diposting. Periksa dasar dan perlakuan transaksi bersama petugas pajak berdasarkan [panduan DJP](https://www.pajak.go.id/id/pph-pasal-23).

### Simulasi PPN

Pada Perpajakan, buka Simulasi PPN untuk penyerahan dalam negeri yang menggunakan dasar umum PMK 131/2024. Masukkan harga sebelum PPN dan pilih dasar yang telah ditetapkan petugas pajak. Pilihan nilai lain menggunakan 11/12 harga sebagai dasar dan tarif 12%. Pilihan harga jual penuh menggunakan tarif 12% atas harga tersebut. Simulasi tidak menentukan apakah layanan pendidikan dibebaskan atau apakah transaksi memakai dasar khusus. Periksa ketentuan yang berlaku dan faktur sebelum mencatat. Hasil tidak disimpan. Rujukan [PMK 131/2024](https://www.pajak.go.id/id/peraturan/ob1jjz41VB-131-tahun-2024) dan [penjelasan DJP](https://pajak.go.id/id/siaran-pers/ppn-2025-kebijakan-baru-beban-pajak-tetap-ringan-untuk-masyarakat).

### Simulasi PPh final sewa tanah dan bangunan

Pada Perpajakan, buka simulasi sewa tanah dan bangunan. Masukkan bruto sewa termasuk biaya layanan dan fasilitas yang merupakan bagian dari dasar pajak. Setelah memastikan transaksi termasuk sewa biasa menurut [PP 34/2017 Pasal 4](https://pajak.go.id/id/peraturan/09lJ2gzlqL-34-tahun-2017), hitung estimasi 10%. Perlakuan penginapan, bangun guna serah, dan transaksi khusus perlu ditinjau petugas pajak. Simulasi tidak menyimpan transaksi atau mengirim laporan.

Perhitungan berada di `src/lib/pphFinalRentEstimate.ts` dan diuji melalui `npm run test:pph-final-rent` serta uji formulir di Chrome.

## Penerapan

### Register penggajian

Pada Akuntansi → Penggajian, pilih badan hukum, unit dan bulan. Pilih akun beban serta tiga akun kewajiban yang berbeda untuk gaji, pajak dan potongan lain. Tambahkan pegawai aktif dari unit tersebut dan masukkan komponen dalam rupiah penuh. Sistem menghitung nilai bersih dan menolak potongan yang melebihi bruto. Satu register per unit dan bulan dapat diajukan untuk ditinjau.

Penyetuju yang berbeda memeriksa register dan menyetujui atau menolak dengan alasan. Persetujuan menghasilkan jurnal rancangan yang seimbang. Posting mengikuti prosedur buku besar yang berlaku. Register dan slip dapat diunduh oleh pengguna dengan izin ekspor. Pembatasan akses nominal dan data pegawai tetap berlaku.

Komponen pajak dan potongan dimasukkan berdasarkan hasil penghitungan yang telah ditinjau. Total iuran pemberi kerja dapat dicatat terpisah dengan akun beban dan kewajiban. Iuran tersebut tidak mengurangi gaji bersih pegawai dan muncul pada register. Pilih Rinci iuran pemberi kerja per pegawai untuk memasukkan nominal setiap pegawai, termasuk 0 bila tidak ada. Total dihitung dari rincian dan diperiksa saat pengajuan. Register PDF dan Excel menampilkan rincian jika tersedia, sedangkan slip pegawai tidak menampilkannya. Riwayat lama tetap menyimpan total tanpa pembagian otomatis. Alur ini belum menghitung tarif iuran, menjalankan transfer bank, atau mengirim pelaporan pajak. Koreksi register yang telah disetujui memerlukan proses jurnal koreksi yang ditinjau. Pengujian SQL sintetis berada di `supabase/tests/payroll_register_journal.test.sql`, `supabase/tests/payroll_employer_costs.test.sql` dan `supabase/tests/payroll_employee_employer_allocations.test.sql`.

Pada formulir pengajuan, Bantuan estimasi PPh 21 dapat mengisi potongan satu pegawai dari estimasi TER bulanan. Pilih pegawai, masukkan bruto pajak yang telah diperiksa, status PTKP dan masa pajak. Konfirmasikan cakupan sebelum menghitung, lalu terapkan hasil secara sadar. Masa terakhir ditolak oleh simulasi ini. Status PTKP dan bruto simulasi tidak disimpan oleh bantuan ini. Dokumentasikan dasar penghitungan melalui prosedur penggajian lembaga.

Migrasi menambah tabel dan fungsi akuntansi. Jalankan pemeriksaan ledger dan dry-run pada target yang benar sebelum penerapan. Pertahankan cadangan yang dapat dipulihkan, uji pada staging, lalu tinjau hasil rekonsiliasi dengan penanggung jawab basis data. Tidak ada migrasi otomatis atau perubahan transaksi lama melalui ekspor laporan.

Pengujian mencakup transaksi sintetis, isolasi tenant, persetujuan terpisah, pembalikan, rekonsiliasi pajak, perbandingan laporan, dan unduhan PDF serta Excel. Gunakan `npm run test:accounting-report-export` untuk uji ekspor dan alur CI Supabase untuk uji skema.

## Analisis arus kas bulanan

Pada Pusat Data Analitik → Tren Keuangan, periksa perubahan arus kas bulan yang sudah berakhir. Arus kas mencakup pendapatan serta titipan masuk, dikurangi pengeluaran. Penggunaan titipan tidak dihitung lagi sebagai pengeluaran kas. Rata-rata pembanding memerlukan tiga bulan berturut-turut sebelumnya. Selisih terhadap rata-rata nol tidak dinyatakan sebagai persentase. Izin ekspor buku besar diperlukan untuk mengunduh PDF atau Excel.

### Rekap penggajian tahunan

Pada Akuntansi → Penggajian, pilih unit dan tahun. Pengguna dengan izin ekspor penggajian dapat mengunduh PDF atau Excel. Rekap menggabungkan penggajian berstatus disetujui per pegawai dan menampilkan jumlah bulan tercatat, gaji pokok, tunjangan, bonus, pajak dipotong, potongan lain dan gaji bersih. Bulan tanpa catatan tidak dihitung. Rekap ini mendukung pencocokan internal dan belum merupakan bukti potong resmi atau pelaporan pajak. Batas ekspor adalah 5.000 pegawai per unit dan tahun.

Sumber laporan adalah `payroll_annual_register` pada migrasi `20270609000000`. Uji SQL mencakup pemisahan unit, tahun, status persetujuan dan akses langsung.

### Pelunasan penggajian

Setelah jurnal register penggajian terposting, buka rinciannya untuk membuat rancangan pelunasan gaji bersih, pajak, potongan lain atau iuran pemberi kerja. Pilih akun kas/bank, tanggal dan nominal. Petugas lain memposting jurnal melalui menu Jurnal. Pelunasan sebagian diperbolehkan. Saldo terposting diperiksa kembali saat posting dan rancangan yang melebihi kewajiban akan ditolak.

Rancangan dapat dibatalkan oleh pembuatnya. Untuk mengoreksi pelunasan terposting, buat jurnal pembalikan dari rincian pelunasan dan minta petugas lain mempostingnya. Tanggal tidak boleh mendahului pelunasan terposting terakhir untuk komponen yang sama. Alur ini mencatat jurnal dan tidak mengirim dana ke bank atau melaporkan pajak.

### Rekonsiliasi pajak bulanan

Pada Akuntansi → Pajak, pilih badan hukum dan rentang hingga 366 hari, lalu tampilkan rekonsiliasi. Laporan merangkum saldo awal, pencatatan disetujui, pelunasan, koreksi yang disetujui, dan saldo akhir per bulan, jenis pajak, dan arah utang atau piutang. Pelunasan dan koreksi memakai tanggal jurnal terposting. Persetujuan yang diberikan kemudian dapat mengubah laporan periode terdahulu. Ekspor PDF dan Excel mengikuti izin ekspor register pajak serta akses nominal.

Laporan ini mendukung pencocokan internal dengan jurnal dan bukti pajak. Pelaporan resmi tetap memerlukan pemeriksaan ketentuan dan dokumen yang berlaku. Sumber data adalah `accounting_tax_reconciliation` pada migrasi `20270616000000`. Pengujian cutoff dan akses tersedia pada `supabase/tests/accounting_presentation_tax.test.sql`.

### Arus kas metode tidak langsung

Pada Akuntansi → Penyajian PSAK 118, pilih badan hukum, periode tertutup, kebijakan penyajian dan templat nonlaba yang disetujui. Tinjau surplus operasi dan arus kas langsung, lalu masukkan penyesuaian nonkas, modal kerja atau reklasifikasi beserta referensi bukti. Simpan rancangan untuk ditinjau pengguna lain. Persetujuan memerlukan selisih nol terhadap arus kas operasi dan sumber yang belum berubah. Laporan disetujui dapat diekspor ke PDF dan Excel sesuai izin nominal.

Penyesuaian laporan tidak membuat jurnal. Cakupan laporan adalah badan hukum penuh. Penilaian akhir penyajian tetap memerlukan peninjauan akuntan. Sumber menggunakan migrasi 20270617000000 dan pengujian supabase/tests/accounting_indirect_cashflow.test.sql.
### Laporan rekonsiliasi bank

Pada Akuntansi → Pencocokan kas dan bank, pilih rekonsiliasi untuk melihat saldo awal dan akhir bank serta buku besar, mutasi yang belum cocok, dan selisih simulasi. Unduhan PDF dan Excel memuat ringkasan yang sama. Buku besar mencakup jurnal terposting sampai akhir periode pada akun terpilih. Mutasi yang belum cocok diasumsikan sebagai selisih waktu untuk simulasi dan perlu ditelaah sebelum penyesuaian. Laporan ini tidak membuat jurnal atau mengubah persetujuan rekonsiliasi.
### Pertanggungjawaban dana terikat

Pada Akuntansi → Dana, pilih tanggal batas lalu tampilkan laporan pertanggungjawaban. Laporan memperlihatkan batas pengeluaran yang disetujui, beban terposting kumulatif sampai tanggal batas dalam masa aturan, dan sisa batas per dana serta akun. Beban dana terikat tanpa aturan yang sesuai ditampilkan sebagai Belum dipetakan. Koreksi terposting diperhitungkan dengan tanda nominalnya.

Pengguna dengan izin ekspor pertanggungjawaban dana terikat dapat mengunduh PDF dan Excel. Laporan mendukung penelaahan bantuan seperti BOS/BOSP berdasarkan pemetaan lembaga. Format pelaporan resmi, kelayakan belanja, dan bukti pertanggungjawaban tetap perlu diperiksa sesuai ketentuan program.
### Neraca saldo konsolidasi

Pada Akuntansi, pilih badan hukum induk pelaporan lalu buka Konsolidasi. Pilih anggota dalam organisasi yang sama, tentukan rentang tanggal, dan petakan setiap akun anggota yang memiliki transaksi ke akun induk dengan jenis serta saldo normal yang sama. Akun induk memakai identitasnya sendiri.

Masukkan eliminasi saldo awal atau mutasi beserta dasar bukti. Setiap tahap harus seimbang. Jika tidak ada eliminasi, konfirmasikan pilihan tersebut. Simpan rancangan dan mintakan persetujuan pengguna lain. Perubahan sumber setelah rancangan dibuat mengharuskan rancangan baru.

Laporan menyimpan saldo sumber, pemetaan, dan eliminasi sebagai catatan pelaporan. Jurnal masing-masing badan hukum tetap utuh. Laporan yang telah disetujui dapat diunduh dalam PDF atau Excel sesuai izin. Jika sumber berubah setelah persetujuan, buat laporan baru sebelum mengunduh. Periksa batas kelompok dan kebijakan eliminasi bersama akuntan.

Migrasi `20270625000000` diuji di VQE dengan transaksi sintetis yang dibatalkan. Uji mencakup pemetaan, eliminasi seimbang, perubahan sumber, pemisahan persetujuan dan isolasi tenant. Uji API VQE juga memeriksa pengulangan permintaan dan persetujuan. Pemeriksaan kebijakan konsolidasi serta pengungkapan laporan tetap memerlukan akuntan lembaga.

Untuk membandingkan periode, pilih laporan konsolidasi yang telah disetujui lalu pilih laporan pembanding yang lebih awal. Kedua laporan harus memakai anggota dan pemetaan yang sama serta memiliki sumber yang masih sesuai. Perbandingan menampilkan saldo, selisih, saldo awal, debit dan kredit. Ekspor PDF dan Excel memeriksa kembali kedua sumber saat diunduh.

### Kinerja nonlaba menurut kategori penyajian

Pada Laporan keuangan, tampilkan laporan dengan templat pesantren lalu pilih kebijakan penyajian yang telah disetujui. Tampilkan kategori untuk melihat operasi, investasi, pendanaan, pajak penghasilan, dan operasi dihentikan menurut pembatasan dana. Beban mengurangi surplus. Laporan turunan dapat diunduh dalam PDF atau Excel.

Hasil memakai mutasi dari laporan terpilih dan versi kebijakan yang dipilih. Akun yang belum dipetakan atau total yang tidak cocok menahan penyajian. Laporan turunan tidak mengubah arsip. Pengungkapan dan pemilihan kebijakan tetap perlu ditinjau akuntan. [Amendemen ISAK 335](https://web.iaiglobal.or.id/Berita-IAI/detail/pengesahan_amendemen_isak_335) menjelaskan hubungan kategori penyajian dengan PSAK 118.

### Pengungkapan beban menurut sifat

Pada Akuntansi → Penyajian PSAK 118, pilih badan hukum, periode tertutup dan
kebijakan yang disetujui. Pilih periode pembanding bila diperlukan. Susun
pengungkapan dengan memetakan akun beban ke sifat dan pos penyajian. Pemetaan
pusat biaya mengesampingkan pemetaan akun untuk pusat biaya tersebut.
Pratinjau memakai jurnal terposting dan menunjukkan pemetaan yang belum
lengkap. Tambahan penyusutan atau imbalan kerja yang dikapitalisasi dicatat
terpisah dengan referensi bukti. Hindari penghitungan ganda dengan beban operasi.

Simpan rancangan dan mintakan persetujuan pengguna lain. Perubahan sumber
sebelum persetujuan memerlukan rancangan baru. Pengungkapan yang disetujui
menyimpan snapshot dan dapat diunduh sebagai PDF atau Excel, termasuk
rincian pos. Buat pengungkapan baru jika sumber berubah setelah persetujuan.
Proses ini tidak membuat atau mengubah jurnal. Penilaian sifat, pos fungsi,
kelengkapan bukti dan kesesuaian akhir PSAK 118 tetap memerlukan akuntan.
Lihat migrasi `20270713000000` dan
`supabase/tests/accounting_expense_nature_disclosure.test.sql`.
Rujukan [pengesahan PSAK 118 oleh IAI](https://web.iaiglobal.or.id/Berita-IAI/detail/pengesahan_psak_118_penyajian_dan_pengungkapan_dalam_laporan_keuangan).

IAI mengesahkan [amendemen ISAK 335](https://web.iaiglobal.or.id/Berita-IAI/detail/pengesahan_amendemen_isak_335)
untuk menyelaraskan penyajian nonlaba dengan PSAK 118. [Pedoman Akuntansi
Pesantren 2024](https://web.iaiglobal.or.id/Berita-IAI/detail/telah_terbit_pedoman_akuntansi_pesantren_2024)
menggunakan SAK Entitas Privat sebagai basis. Tentukan kerangka yang sesuai
dengan badan hukum bersama akuntan. Templat penyajian dan pengungkapan
memerlukan penilaian substansi serta kebijakan entitas.

### Persiapan akrual SPP

Pada Akuntansi → Aturan dan jurnal SPP, buka Tinjau usulan akrual.
Sistem memilih aturan akrual disetujui yang berlaku pada tanggal masing-masing
tagihan. Sumber yang telah memiliki jurnal atau belum memiliki aturan berlaku
dilewati. Maksimal 25 rancangan disiapkan per proses. Tinjau daftar sebelum
menyimpan, lalu lakukan posting melalui persetujuan terpisah.

Daftar menggunakan sumber terbaru yang dimuat pada halaman. Penerimaan dan
klasifikasi uang muka tetap memerlukan peninjauan tersendiri. Perhitungan usulan
tersedia di `src/lib/accountingAccrualPlan.ts`; server memeriksa kembali aturan,
periode dan tautan sumber melalui jalur jurnal yang sudah ada.

### Persiapan jurnal donasi

Pada Akuntansi → Jurnal donasi, buka Tinjau usulan jurnal donasi. Pratinjau
memilih penerimaan terkonfirmasi yang belum memiliki jurnal dan aturan
disetujui yang berlaku pada tanggal penerimaan di Asia/Jakarta. Periksa
kampanye, nominal dan versi aturan sebelum menyiapkan maksimal 25 rancangan.
Setiap rancangan memakai jalur jurnal donasi yang ada dan diperiksa ulang
oleh server. Posting tetap memerlukan persetujuan terpisah. Jika proses
berhenti, tinjau hasil dan muat ulang sebelum mencoba sumber yang tersisa.

Daftar sumber dibatasi pada 200 penerimaan terbaru. Penerimaan pecahan rupiah,
aturan ambigu, dan penerimaan yang dibatalkan tidak diusulkan. Pembalikan
donasi yang sudah terposting tetap memerlukan peninjauan jurnal pembalik.

### Rekonsiliasi jurnal donasi

Pada Akuntansi → Jurnal Donasi, pilih rentang hingga 366 hari dan tampilkan
rekonsiliasi. Ringkasan mengelompokkan penerimaan serta pembalikan terposting
menurut bulan dan jenis dana, memakai tanggal jurnal. Rincian menunjukkan
nomor kuitansi dan jurnal tanpa nama donatur. Unduhan PDF dan Excel mengikuti
izin ekspor buku besar serta donasi.

Tanda tinjau menunjukkan penerimaan yang telah dibatalkan sampai akhir
periode tanpa pembalikan terposting pada tanggal batas, atau pembalikan
atas sumber yang belum dibatalkan pada batas tersebut. Laporan hanya mencakup
jurnal yang tertaut ke badan hukum. Penerimaan tanpa tautan dan jurnal
rancangan perlu ditinjau melalui alur persiapan jurnal. Laporan ini membantu
rekonsiliasi internal dan tidak menggantikan laporan kepatuhan ZISWAF.

Sumbernya `20270719000000_accounting_donation_reconciliation.sql` dan
`supabase/tests/accounting_donation_reconciliation.test.sql`.

### Subtotal kinerja nonlaba

Ekspor kinerja menurut kategori menampilkan surplus atau defisit operasi
serta subtotal sebelum pendanaan dan pajak penghasilan. Subtotal dihitung
dari kategori operasi dan investasi pada kebijakan yang disetujui, dengan
pemisahan pembatasan dana. Klasifikasi dan keberlakuan penyajian tetap
memerlukan penilaian akuntan. Rujukan tersedia pada
[pengesahan PSAK 118](https://web.iaiglobal.or.id/Berita-IAI/detail/pengesahan_psak_118_penyajian_dan_pengungkapan_dalam_laporan_keuangan)
dan [amendemen ISAK 335](https://web.iaiglobal.or.id/Berita-IAI/detail/pengesahan_amendemen_isak_335).
Pengujian tersedia melalui `npm run test:accounting-donation-plan`.

### Perbandingan kategori nonlaba

Dua laporan nonlaba yang telah disetujui dengan templat, unit, dan dana
yang sama dapat dibandingkan memakai satu kebijakan kategori yang disetujui.
Tampilan dan ekspor PDF/Excel menyajikan nilai kedua periode dan selisihnya
per akun, kategori, dan pembatasan. Akun yang hanya ada pada periode terdahulu
tetap ditampilkan. Penyajian ini tidak mengubah laporan yang disimpan.
Pemetaan yang belum lengkap menghentikan penyajian kategori.

Pengujian tersedia melalui `npm run test:accounting-report-export`.
### Batas penerapan uang muka SPP

Daftar penerimaan yang dapat diterapkan memperhitungkan seluruh rancangan dan
jurnal penerapan aktif untuk akrual tagihan yang sama. Total penerapan tidak
boleh melebihi nilai akrual. Rancangan yang dibatalkan atau jurnal yang sudah
dibalik melalui jurnal pembalik terposting melepaskan alokasinya. Jika daftar
berubah saat digunakan, muat ulang dan periksa kembali sumber penerimaan.

### Daftar sumber SPP

Pada Aturan dan jurnal SPP, gunakan Muat sumber SPP lebih lama untuk
menelusuri tagihan dan penerimaan yang belum terhubung ke jurnal. Daftar
ditampilkan per 200 sumber dengan urutan tanggal dan identitas yang stabil.
Setelah membuat rancangan, daftar dimuat ulang dari halaman pertama. Periksa
aturan dan tanggal jurnal sebelum menyetujui posting.

Pada Penerapan penerimaan di muka, gunakan Muat penerimaan di muka lebih lama
untuk melihat halaman berikutnya. Daftar hanya memuat penerimaan yang memenuhi
batas akrual dan belum memiliki penerapan aktif.

### Pengakuan akrual SPP

Pada Aturan dan jurnal SPP, pilih tanggal saat hak pendapatan telah timbul.
Isi rujukan dasar pengakuan untuk tagihan yang ditinjau dan periksa usulan
sebelum menyiapkan rancangan. Tanggal tidak boleh mendahului tanggal tagihan
atau melampaui tanggal berjalan di zona waktu pesantren. Dasar pengakuan
disimpan bersama permintaan untuk penelusuran. Penyetuju lain tetap memeriksa
dan memposting jurnal secara terpisah.

API menolak pembuatan akrual melalui jalur jurnal sumber umum. Gunakan
pengakuan akrual dengan tanggal dan dasar yang telah ditinjau. Permintaan lama
yang sudah tersimpan tetap dapat diperiksa ulang melalui aturan idempotensi.

### Rancangan pelunasan otomatis

Pada Aturan dan jurnal SPP, Admin dapat mengaktifkan satu aturan pelunasan
yang telah disetujui untuk badan hukum terpilih. Hanya penerimaan baru setelah
aktivasi yang masuk antrean. Akrual harus sudah terposting pada tanggal
penerimaan dan sisa akrual harus mencukupi. Penerimaan yang belum memenuhi
syarat ditandai untuk ditinjau. Uang muka dan pengakuan akrual tetap melalui
alur penilaian tersendiri. Rancangan otomatis memerlukan persetujuan posting
terpisah. Penonaktifan menghentikan pemrosesan antrean lama untuk peninjauan.
Layanan server perlu berjalan agar antrean diproses.

### Aturan koperasi per badan hukum dan unit

Aturan pemetaan koperasi memiliki versi terpisah untuk setiap badan hukum,
unit, dan jenis transaksi. Tanggal berlaku yang sama dapat digunakan oleh
unit berbeda. Saat membuat atau memposting jurnal, sistem memeriksa versi
terbaru yang berlaku untuk unit pada aturan terpilih. Sumber koperasi lama
tetap menggunakan pilihan aturan secara eksplisit karena catatan operasional
tidak selalu menyimpan unit asal. Satu sumber hanya dapat terhubung ke satu
jurnal. Periksa atribusi unit sebelum menyetujui posting.

### Rekonsiliasi aset tetap

Pada Aset Tetap, pilih tanggal batas dan tampilkan rekonsiliasi. Laporan
membandingkan saldo register yang disetujui dengan seluruh jurnal terposting
pada akun aset dan akumulasi yang dipetakan, per badan hukum. Saldo dihitung
sebagai debit dikurangi kredit. Selisih perlu ditinjau sebelum penutupan.
Jurnal lain pada akun yang sama ikut dihitung. Akun tanpa register yang dipetakan
tidak tercakup. Laporan tidak membuat jurnal koreksi otomatis dan dapat diunduh
dalam PDF atau Excel sesuai izin ekspor.

### Riwayat sumber koperasi dan persediaan

Gunakan Muat transaksi sebelumnya atau Muat mutasi sebelumnya untuk membuka
halaman berikutnya. Setiap halaman memuat hingga 200 sumber dengan urutan
tanggal dan identitas yang stabil. Setelah membuat jurnal, daftar dimuat ulang
dari halaman pertama. Pilihan aturan koperasi menampilkan unit dan hanya
versi terbaru yang berlaku pada tanggal transaksi.
