# Checkpoint ERP4-Pesantren — 15 Desember 2026

## Pembaruan uji beban

Build staging VQE dengan sidik sumber f4acb880 terverifikasi. Uji lokal sintetis mencapai 1.000 pengguna virtual dengan maksimum 40 permintaan bersamaan dan puncak RSS sekitar 314 MiB. Uji lokal dengan lima akun VQE menyelesaikan 120 permintaan dan mencapai 6 permintaan bersamaan. Uji hosting dengan tiga akun menyelesaikan 48 permintaan. Seluruh fixture baru diisolasi. Batas baca API umum dan rute berat per proses telah diuji. [Hasil dan batas pengukuran](LOAD_TEST_AND_CAPACITY_2026-12-15.md).



## Status dan batas bukti

- [PR #320](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/320) masih terbuka sebagai Draft, belum digabung ke `main`. Head [6b888fd](https://github.com/hamdanfaiz/ERP4-Pesantren/commit/6b888fdec8ea228a90a8e370ac7c1dea3e06d3c7) lulus CI database dan diagnostik replay.
- Estimasi kerja source dan runtime sekitar **87%**. Kesiapan keseluruhan termasuk UAT, rekonsiliasi dan promosi sekitar **68%**. Angka merupakan estimasi berbasis gerbang pekerjaan, belum merupakan sertifikasi rilis.
- Pengujian API membuat data sintetis di VQE. Tenant dan profil uji disuspensi serta akun Auth diblokir setelah uji. Referensi audit tetap tersimpan. Production PTSAS tidak diubah.
- UAT browser lokal pada head 0669891 lulus untuk login dan pembatasan tab serta tindakan Tahfidz pada akun Ustadz sintetis VQE. Deployment hosting terbaru dan seluruh variasi izin antarmuka belum terbukti.

## Perubahan dan pemeriksaan

- PPDB memiliki papan tahap dan perubahan tahap massal melalui endpoint kandidat yang sudah dijaga. Perubahan memerlukan konfirmasi, dibatasi 100 kandidat dan empat permintaan bersamaan. Permintaan yang belum terkonfirmasi tidak diulang otomatis.
- Tes lokal TypeScript, build, RBAC, ekspor CSV PPDB, perubahan tahap, pemeriksaan runtime tanpa Firebase, dan pemeriksaan kebijakan autentikasi route lulus. Pemeriksaan API dengan database lokal memerlukan CLI Supabase yang tidak tersedia di lingkungan lokal ini.
- [CI head bc96a8c](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49449394234) lulus 3 dari 3 job, termasuk build, pemeriksaan Firebase, migrasi, API, dan pgTAP.
- [CI head cd5b5f6](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49460786929) lulus 3 dari 3 job. [Simulasi ledger](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49460787174) menjalankan 77 versi setelah pemulihan rantai fungsi lokal. Katalog sintetis menyisakan 17 perbedaan posisi kolom dan tidak menemukan perbedaan definisi, objek hilang, atau objek tambahan dalam cakupan pemeriksaan. Perbedaan nonposisi kini menggagalkan workflow diagnostik.
- [UAT API VQE](VQE_API_UAT_2026-12-15.md) lulus 38 pemeriksaan baca dan alur simpan-baca terpilih pada PPDB, Tahfidz, Dokumen Digital, Perpustakaan, dan Keuangan. Bukti ini belum mencakup seluruh aksi serta tampilan hosting.
- UAT empat akun Pegawai sintetis di VQE lulus 20 pemeriksaan API dan transaksi terpilih pada SDM, Donasi, Laundry, serta Koperasi, termasuk pembacaan kembali, penolakan izin, idempotensi, dan posting ledger Koperasi. Izin sementara dipulihkan dan tenant serta akun uji diisolasi.
- [UAT API dan browser VQE](VQE_API_UAT_2026-12-15.md) mencatat pengujian browser lokal dengan override tab dan tindakan Ustadz yang disimpan, lalu diperiksa pada sesi baru dan sesi yang kembali fokus. Izin dipulihkan dan tenant serta akun sintetis diisolasi.
- UAT tambahan memeriksa tampilan Santri dan Wali, portal Wali dengan santri tertaut, penolakan penulisan setoran staf, serta pengecualian santri pembanding pada API.
- UAT kolom pencatat Tahfidz memeriksa nama pada tabel dan penyamaran pada respons API setelah izin Ustadz dibatasi.
- UAT VQE tambahan untuk inventaris dan Marketplace lulus pada relasi referensi, konflik idempotensi, stok, pembatalan pesanan, dan isolasi tenant. [Skrip uji](../../../scripts/test-inventory-marketplace-uat-http.mjs) memakai tenant sintetis yang diisolasi setelah pengujian.
- [Audit katalog](../06_DATABASE/PTSAS_VQE_CATALOG_COMPARISON_2026-12-15.md) mencatat 177 versi VQE dan 100 versi PTSAS. Dari 77 versi source yang belum tercatat di PTSAS, 49 berada sebelum atau pada batas versi tertinggi Production.
- [Audit kontrak RPC](../06_DATABASE/PTSAS_RPC_CONTRACT_AUDIT_2026-12-15.md) menemukan 39 lokasi panggilan dengan nama fungsi yang belum tersedia dan tiga ketidakcocokan argumen LMS di PTSAS. Pada VQE, nama dan bentuk argumen statis cocok. Empat penerus dinamis masih perlu ditinjau.
- [Perbandingan rantai fungsi](../06_DATABASE/PTSAS_FUNCTION_CHAIN_COMPARISON_2026-12-15.md) menemukan dua definisi cocok, tujuh berbeda, dan empat belum ada di PTSAS dari 13 signature yang diperiksa. Perbandingan memakai metadata baca-saja.
- Tinjauan definisi lanjutan mengidentifikasi perbedaan status pemasok, izin SuperAdmin, dan pemeriksaan pengulangan mutasi pada GA, Marketplace, Wakaf, serta Donasi. Sidik VQE untuk 13 signature cocok dengan replay source. Rincian dependensi dan batas bukti dicatat pada laporan yang sama.
- [Preflight agregat](../06_DATABASE/RESTORED_PTSAS_BACKFILL_PREFLIGHT_READ_ONLY.sql) telah diperiksa pada VQE. Hasilnya belum mewakili data PTSAS. Jalankan pada salinan PTSAS yang dipulihkan setelah prasyarat tersedia.

- [CI head 7d72f68](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49469701092) lulus 3 dari 3 job. [Diagnostik replay](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49469701096) juga lulus.
- Verifikasi ulang melalui koneksi PostgreSQL TLS baca-saja pada PTSAS dan VQE mengonfirmasi seluruh kategori sidik katalog sebelumnya tanpa perubahan hasil. Ledger tetap 100/177 di PTSAS dan 177/177 di VQE.
- [Pemeriksaan akses fungsi](../06_DATABASE/PTSAS_VQE_CATALOG_COMPARISON_2026-12-15.md#verifikasi-langsung-tambahan) menemukan empat helper SECURITY DEFINER yang dapat dieksekusi role authenticated pada masing-masing lingkungan. Posisi schema berbeda dan tidak ada akses anon pada hasil pemeriksaan.

- [UAT UKS VQE](../../../scripts/test-healthcare-uat-http.mjs) lulus simpan dan perbarui rekam sintetis, kunjungan, katalog obat, mutasi stok, penolakan perubahan permintaan yang sama, pembatasan izin, dan isolasi tenant.

- [UAT LMS VQE](../../../scripts/test-lms-uat-http.mjs) lulus katalog, pendaftaran kursus, progres, catatan, pengumpulan dan penilaian tugas, pengulangan permintaan, serta isolasi tenant. Ustadz tanpa izin pengelolaan pendaftaran ditolak.

## Simulasi skema aktual

- [Simulasi skema publik PTSAS](../06_DATABASE/PTSAS_SCHEMA_ONLY_REHEARSAL_2026-12-15.md) memulihkan DDL aktual tanpa data aplikasi ke PostgreSQL lokal. Dari 77 SQL tertunda, 73 berjalan sebelum penjaga migrasi berhenti. Bridge lokal memungkinkan 77 berjalan.
- Setelah pemulihan rantai fungsi tambahan, katalog cocok dengan VQE setelah normalisasi akhir baris, kecuali 65 posisi kolom pada tiga tabel. Bukti pemulihan data Production masih diperlukan.
- UAT API UKS, LMS, dan CBT selesai pada VQE. CBT mencakup relasi soal, penugasan, penyimpanan jawaban, penilaian, dan isolasi peserta. [CI diagnostik skema](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49478991089) lulus pada head e998418.

## Gerbang sebelum promosi

1. Pastikan seluruh CI head terbaru lulus, termasuk migrasi pada database sintetis, API, dan pgTAP.
2. Uji preview VQE pada head yang sama untuk alur simpan-baca PPDB, izin tab/tindakan/kolom, akses langsung API, dan isolasi tenant dengan akun sintetis. Catat hasil per role dan pulihkan fixture uji sesuai persetujuan.
3. Buktikan backup dan restore PTSAS pada lingkungan terisolasi. Tinjau urutan 77 migrasi, termasuk 49 versi sebelum batas ledger, perubahan RPC, backfill, dampak lock, dan kompatibilitas consumer lama.
   Dashboard PTSAS menunjukkan paket Free tanpa pencadangan terjadwal. [Rencana pencadangan dan pemulihan](../06_DATABASE/PTSAS_BACKUP_RESTORE_REHEARSAL_2026-12-15.md) mencatat bukti yang masih diperlukan.
   [Simulasi ledger sintetis](../06_DATABASE/PTSAS_BACKUP_RESTORE_REHEARSAL_2026-12-15.md#simulasi-tambahan-tanpa-data-production) memeriksa urutan SQL sumber pada Supabase lokal. Hasilnya belum menggantikan uji pemulihan PTSAS.
4. Lakukan rehearsal pada salinan, bandingkan katalog hasil dengan VQE, dan siapkan prosedur pemulihan. Promosi PTSAS hanya setelah seluruh gerbang lokal dan VQE terpenuhi serta prosedur Production tervalidasi.
5. Pertahankan `finance_ledger` dan consumer existing. [Assessment Accounting v1.1](../06_DATABASE/FINANCE_ACCOUNTING_CAPABILITY_ASSESSMENT_V1_1.md) tetap menunggu keputusan atas rekomendasi sebelum implementasi tambahan.

## Catatan worktree

Worktree lokal memiliki perubahan lama yang belum dikomit. Jangan menjalankan reset, clean, atau mengikutkan seluruh perubahan itu ke commit. Perubahan PR dikirim secara terpilih ke branch dengan pemeriksaan head. Tidak ada secret dalam checkpoint ini.

## Pembaruan verifikasi Koperasi dan alur lintas modul

- Perbaikan idempotensi Koperasi menutup pencocokan baris penjualan lain pada pemeriksaan ulang. Migrasi maju `20270416000000_cooperative_sale_replay_guard.sql` mempertahankan penjagaan dompet dan hak eksekusi fungsi internal.
- VQE menerima hanya migrasi tersebut setelah pemeriksaan dry-run. Ledger VQE kini 178 versi. PTSAS tetap 100 versi dan tidak diubah. Perbandingan versi terbaru menyisakan 78 migrasi source di PTSAS, termasuk 49 versi pada atau sebelum batas ledger Production. Angka 77 dalam laporan sebelumnya adalah hasil sebelum migrasi tambahan.
- [CI database dan frontend](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49483855815) dan [diagnostik replay sintetis](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49483855824) lulus pada head `ee04456`. Simulasi tidak membuktikan pemulihan data Production.
- [UAT Akademik, Alumni, Komunikasi](../../../scripts/test-academic-alumni-communication-uat-http.mjs) lulus di VQE dengan dua tenant sintetis. Penjadwalan, jurnal, penilaian, kelulusan, tracer, kegiatan, tiket, dan konfirmasi pengumuman diperiksa melalui API. Izin penerima dan isolasi tenant diperiksa.
- UAT peran operasional lulus ulang setelah perbaikan Koperasi, termasuk pengulangan transaksi dan posting `finance_ledger` satu kali. Fixture disuspensi dan akun uji diblokir setelah pengujian. Catatan audit tetap ada.
- Estimasi source/runtime **87%** dan keseluruhan **68%** tetap dipakai sementara. Cakupan UAT bertambah, tetapi bukti pemulihan Production, rekonsiliasi migrasi, dan uji hosting menyeluruh masih menjadi gerbang. PR belum digabung dan Production belum dipromosikan.

## Pembaruan unit, anggaran, aset, dan CRM

- [UAT VQE](../../../scripts/test-unit-budget-assets-crm-uat-http.mjs) lulus untuk pembuatan unit, siklus rencana anggaran, aset dan mutasi stok, pemesanan fasilitas, serta kontak dan interaksi CRM. Pengulangan, konflik jadwal, penolakan referensi lintas tenant, dan pembacaan kembali diperiksa.
- Pengujian memakai dua tenant sintetis dan menonaktifkan aksesnya sesudah selesai. Tidak ada pengiriman pesan eksternal atau perubahan Production.

## Pembaruan Data Induk dan izin pengguna

- [UAT Data Induk dan akses pengguna](../../../scripts/test-master-data-user-access-uat-http.mjs) lulus pada VQE dengan dua tenant sintetis. Pengujian mencakup referensi jenjang, pembuatan gedung, kamar dan kelas, NIS otomatis yang unik, pembacaan santri, seri penomoran, dan perubahan izin tab Pegawai.
- Izin tanpa tindakan ditolak pada API, perubahan pengguna lintas tenant ditolak, dan pencabutan akses diperiksa. Tenant dan akun uji diisolasi setelah selesai.

## Pembaruan audit modul dan izin

- [Matriks 26 modul](MODULE_UAT_MATRIX_2026-12-15.md) merinci bukti terpilih dan batas yang tersisa. Pemeriksaan baca dan beberapa alur tulis telah dijalankan pada API VQE. Cakupan seluruh tab, semua kombinasi izin dan tampilan hosting tetap memerlukan verifikasi.
- UAT sintetis tambahan mencakup Data Induk dan izin pengguna, Akademik, Alumni, Komunikasi, unit, anggaran, aset, fasilitas, CRM, LMS, UKS, Asrama, Analitik Cerdas serta Ringkasan. [Catatan hasil](VQE_API_UAT_2026-12-15.md) mencantumkan skrip dan batasnya.
- Jalur peringkat Analitik Cerdas kini memeriksa izin analitik di server. Ringkasan memproyeksikan sinyal operasional tanpa membuka rincian ringkasan yang tidak diizinkan.
- UAT browser RBAC lokal lulus menggunakan profil Chrome sementara. Head hosting terbaru belum diverifikasi secara visual.
- [CI head 8f822f9](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49489658894) memeriksa instalasi, build dan database. [Simulasi ledger](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49489658913) lulus. Periksa CI head berikutnya setelah pembaruan dokumentasi.
- Estimasi sumber dan runtime tetap sekitar **87%**, estimasi keseluruhan termasuk gerbang Production sekitar **68%**. Keduanya perkiraan. Backup dan pemulihan PTSAS yang sebenarnya, rekonsiliasi data pada salinan, serta verifikasi deployment masih terbuka. Production tidak diubah.

- [CI head 29a59db](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49490876824) lulus 3 dari 3 job dan [diagnostik replay](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49490876933) lulus. UAT browser lokal tambahan memverifikasi Ringkasan dan peringkat Tahfidz di Pusat Data Analitik dengan data sintetis VQE. Hosting terbaru tetap belum terbukti.
- UAT VQE tambahan untuk sirkulasi Perpustakaan dan transaksi Keuangan lulus, termasuk peminjaman, pengembalian, tagihan, pelunasan, persetujuan pengeluaran, ledger, dan penutupan buku. Catatan ada di [UAT API](VQE_API_UAT_2026-12-15.md).
- UAT SDM dan Asrama lulus untuk shift, cuti, kedisiplinan, audit kebersihan, dan tiket fasilitas melalui API lokal pada VQE.

## Pembaruan uji alur Laundry dan pencadangan sintetis

- UAT VQE memeriksa seluruh urutan diterima, dicuci, siap, diambil. Pengulangan permintaan, perubahan payload, status akhir, penolakan pengaturan dan pembatalan oleh Pegawai, serta pembatasan riwayat diperiksa. Akun dan tenant sintetis diisolasi sesudah uji.
- [CI database pada head 7594ea1](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49495497126) lulus 3 dari 3 job. Simulasi dengan data sintetis berhasil memverifikasi relasi setelah replay. Uji pemulihan lokal masih diperbaiki setelah kegagalan izin PostgreSQL pada [percobaan sebelumnya](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49497014979).
- Pembacaan HTTP publik pada dua alamat hosting mengembalikan 200. Versi commit dan fungsi setelah login belum dapat dibuktikan dari respons publik.
- Ledger terakhir yang dibaca menunjukkan 178 versi VQE, 100 PTSAS, dan 78 versi source belum tercatat di PTSAS. Sebanyak 49 berada pada atau sebelum batas tertinggi ledger PTSAS. Catatan 177 dan 77 di bagian sebelumnya adalah hasil pemeriksaan terdahulu.
- Estimasi tetap sekitar **87%** untuk source/runtime dan **68%** keseluruhan. Pemulihan data aktual PTSAS, rekonsiliasi migrasi pada salinan, dan UAT deployment terbaru masih terbuka. Production tidak diubah.

## Pembaruan CI dan katalog terakhir

- [CI head cefbfc4](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49500971813) lulus 3 dari 3 job. Sembilan rangkaian UAT modul sintetis serta penjaga target lokal/VQE lulus pada Supabase lokal CI. UAT VQE Laundry juga lulus.
- Pemeriksaan katalog baca-saja PTSAS menemukan 162 dari 162 tabel publik dengan RLS aktif dan dipaksa, 5 kebijakan, serta 4 fungsi SECURITY DEFINER yang dapat dieksekusi authenticated. VQE memiliki 191 dari 191 tabel, 6 kebijakan, dan empat helper setara di schema private. Tidak ada tabel yang dapat dibaca anon pada kedua proyek. Ini belum membuktikan seluruh perilaku otorisasi.
- Kedua alamat hosting merespons `/health/live` dan `/health/ready` dengan HTTP 200. Status ini mencakup kesiapan penyimpanan identitas, tanpa membuktikan commit yang dilayani atau UAT setelah login.
- Simulasi replay dengan bridge memeriksa 78 migrasi tertunda dan data sintetis. Perbandingan katalog melaporkan 17 sidik posisi kolom berbeda tanpa objek tambahan atau hilang. Replay tanpa bridge tetap gagal. [Diagnostik head cefbfc4](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49500971814) gagal pada uji pemulihan karena ekstensi indeks trigram belum disiapkan di basis pemulihan. Bootstrap ekstensi telah diperbaiki untuk pengujian berikutnya.
- Promosi PTSAS tetap tertahan sampai urutan migrasi dan pemulihan data aktual dibuktikan pada salinan terisolasi. Tidak ada perubahan Production. Estimasi source/runtime sekitar **87%** dan keseluruhan sekitar **68%** masih bersifat perkiraan.

## Pembaruan uji menyeluruh dan pemulihan sintetis

- [CI head 4cedf8e](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49504230111) lulus 3 dari 3 job. Sembilan rangkaian UAT modul lokal, uji SuperAdmin Pengaturan (simpan-baca, konflik serentak, penyamaran dan isolasi tenant), migrasi, pgTAP, build serta penjaga Firebase lulus.
- [Diagnostik head 4cedf8e](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49504230113) menemukan batasan PostgreSQL saat memulihkan default ACL Auth terkelola. Skrip pemulihan telah disesuaikan untuk melewati hanya default ACL Auth terkelola. Hasil CI berikutnya perlu diperiksa. Arsip sintetis mencakup public, private, auth dan supabase_migrations, dengan pemeriksaan relasi, ledger, RLS, kebijakan dan izin aplikasi.
- Perbandingan aktual tetap menunjukkan 78 migrasi belum tercatat di PTSAS, termasuk 49 versi pada atau sebelum batas ledger tertinggi. Simulasi dengan bridge bersifat diagnostik dan berbeda pada 17 posisi kolom. Replay langsung belum aman. Cadangan dan pemulihan PTSAS aktual serta validasi data pada salinan terisolasi belum terbukti.
- Production tidak diubah. Estimasi sumber/runtime **87%** dan keseluruhan termasuk gerbang Production **68%**. Status hosting setelah login dan commit yang dilayani masih perlu diverifikasi.

## Hasil CI dan tinjauan keamanan terbaru

- [CI head ebe7b71](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49506403992) lulus 3 dari 3 job, termasuk sembilan rangkaian UAT lokal dan uji cadangan satu tabel sintetis. [Diagnostik terkait](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49506404018) masih gagal pada pembuatan nama berkas sementara di kontainer. Skrip telah disesuaikan dan perlu CI berikutnya.
- [Tinjauan Security Advisor](../06_DATABASE/PTSAS_SECURITY_ADVISOR_REVIEW_2026-12-15.md) mencatat peringatan proteksi kata sandi, helper otorisasi publik dan search_path trigger di PTSAS. Source memiliki migrasi pengerasan terkait. Urutan penerapannya masih perlu dibuktikan pada salinan.
- PTSAS tidak diubah. Estimasi sumber/runtime **87%** dan keseluruhan **68%**. Pemulihan PTSAS aktual, rekonsiliasi data pada salinan dan UAT hosting terbaru masih terbuka.

## Tindak lanjut pemulihan dan keamanan

- [Diagnostik 7b3ea65](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49508448687) mencapai pemulihan arsip tetapi terhenti pada default ACL milik supabase_admin. Skrip berikutnya mempertahankan default ACL postgres dan mengecualikan milik peran terkelola. Grant objek serta default ACL aplikasi diperiksa. Verifikasi CI berikutnya diperlukan.
- [Tinjauan keamanan](../06_DATABASE/PTSAS_SECURITY_ADVISOR_REVIEW_2026-12-15.md) mencatat pula dua kebijakan yang dievaluasi per baris dan indeks dokumen redundan di PTSAS. Migrasi perbaikannya tersedia di source dan memerlukan rekonsiliasi sebelum promosi.

## Pemulihan sintetis dengan cakupan aplikasi lulus

- [Diagnostik head 6cc4c6d](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49510038837) lulus. Arsip sintetis memulihkan relasi dua tenant, ledger, RLS, kebijakan, pemilik dan grant aplikasi, definisi fungsi serta default ACL postgres. Enam default ACL peran terkelola dilewati dan memerlukan verifikasi terpisah.
- Replay tanpa bantuan tetap gagal. Bridge lokal memeriksa 78 migrasi dan data sintetis dengan 17 perbedaan posisi kolom. Hasil ini belum membuktikan pemulihan dan migrasi data PTSAS aktual.
- [CI head 6cc4c6d](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49510038905) lulus 3 dari 3 job, termasuk pgTAP keamanan dan UAT lokal. Uji regresi Advisor ditambahkan ke pgTAP. PTSAS tidak diubah. Estimasi sumber/runtime **87%**, keseluruhan **68%**.
- Pemulihan sintetis dengan cakupan aplikasi kini ditambahkan ke CI rutin. [Revalidasi PR #1–#11](../05_ARCHITECTURE/PR01_11_PARITY_REVALIDATION_2026-12-15.md) mencatat status GitHub, padanan source dan batas bukti.

## Rekonsiliasi isi ledger Production

- [CI head 7c4c3d2](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49512112445) lulus 3 dari 3 job, termasuk sembilan rangkaian UAT dan pemulihan sintetis dengan cakupan aplikasi pada CI rutin. [Diagnostik](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49512112444) juga lulus dengan batasan bridge yang dicatat.
- [Rekonsiliasi isi ledger](../06_DATABASE/PTSAS_LEDGER_STATEMENT_REVALIDATION_2026-12-15.md) menemukan 96 dari 100 versi PTSAS cocok nama dan SQL, tiga tanpa metadata, satu berbeda substantif pada seed Pendidikan. [Snapshot sidik](../../../scripts/fixtures/ptsas-ledger-statement-review-2026-12-15.json) dan uji CI mengunci source historis yang diperiksa.
- Perbedaan seed dan metadata kosong memerlukan pemeriksaan pada salinan aktual. PTSAS tidak diubah. Estimasi sumber/runtime **87%**, keseluruhan **68%**.

## Pemeriksaan katalog dan seed Pendidikan

- [CI head fc986d2](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49515403194) lulus 3 dari 3 job. [Diagnostik](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49515402618) lulus dengan batasan replay yang terdokumentasi.
- Pemeriksaan tambahan menemukan lima tabel dan enam fungsi terkait dua entri ledger tanpa metadata cocok antara PTSAS dan VQE setelah normalisasi yang diperlukan. Default ACL dan izin empat fungsi pemicu juga cocok dengan hasil pengerasan yang diharapkan. Asal ledger dan efek data tetap belum terbukti.
- Diagnostik baca-saja untuk hubungan seed Pendidikan ditambahkan pada [laporan ledger](../06_DATABASE/PTSAS_LEDGER_STATEMENT_REVALIDATION_2026-12-15.md). CI menjalankannya pada salinan sintetis lokal. Production tidak diubah. Estimasi sumber/runtime **87%**, keseluruhan **68%**.

## Navigasi antarmuka dan RBAC

- [CI head 4bcdeaf](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49521198867) lulus 3 dari 3 job. UAT Chrome pada Supabase lokal terisolasi membuka 26 modul dan 125 tab standar yang terlihat. Pengaturan platform diuji sebagai SuperAdmin.
- [Diagnostik replay](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49521198874) lulus dengan batasan bridge yang telah dicatat. Ini tetap simulasi dari source.
- Uji browser RBAC dengan akun sintetis, perubahan izin tab dan tindakan, penyembunyian kolom, pemuatan ulang izin, cakupan wali, dan leaderboard ditambahkan ke CI lokal. Hasil CI berikutnya perlu diperiksa.
- Production tidak diubah. Pemulihan cadangan aktual, dampak data seed Pendidikan, dan urutan migrasi Production masih memerlukan bukti dari salinan terisolasi. Estimasi sumber/runtime **87%**, keseluruhan **68%**.

## Hasil akhir uji browser dan pemeriksaan riwayat

- [CI head 5dbd0bd](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49523926144) lulus 3 dari 3 job. UAT Chrome lokal membuka 26 modul dan 125 tab standar. Uji RBAC browser juga lulus untuk pembatasan tab, tindakan, kolom, pemuatan ulang izin, cakupan Wali, dan penolakan aksi staf.
- [Diagnostik head yang sama](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49523926096) lulus dengan batasan bridge yang terdokumentasi.
- Konfigurasi publik di staging menunjuk VQE dan konfigurasi publik situs Production menunjuk PTSAS. Pembacaan ini tidak membuktikan versi server, flag server, atau UAT setelah login.
- Riwayat [kesiapan komersial](COMMERCIAL_READINESS.md) dipulihkan dari main dan catatan tambahan cabang dipertahankan. Pemeriksaan awal seluruh 241 berkas berubah dan ditambahkan menemukan satu dokumen yang terpotong.
- Production tidak diubah. Bukti pemulihan cadangan aktual, dampak seed Pendidikan, dan urutan migrasi aman masih terbuka. Estimasi sumber/runtime **87%**, keseluruhan **68%**.

## Uji beban dan perlindungan permintaan

[Uji beban dan kapasitas](LOAD_TEST_AND_CAPACITY_2026-12-15.md) mencatat pengujian loopback sampai 1.000 pengguna virtual dengan batas 40 permintaan bersamaan, puncak RSS sekitar 302 MiB, serta uji baca VQE berkecepatan rendah. Pembatas baca berat per proses mengembalikan 503 dan Retry-After ketika penuh. Kapasitas hosting, beban tulis, dan beban basis data pada skala produksi tetap memerlukan pengukuran tersendiri.

## Uji tulis dan perlindungan overload

[Uji kapasitas terbaru](LOAD_TEST_AND_CAPACITY_2026-12-15.md) memverifikasi 28 tulis-baca VQE, hingga 8 tulis dan 8 baca bersamaan. Pembatas tulis API berlaku sebelum penguraian JSON. Uji batas satu tulis menerima satu dari delapan permintaan. UAT VQE 19/19 lulus pada runtime baru. Production belum diubah. Pemulihan data aktual dan peninjauan migrasi tetap diperlukan. Estimasi keseluruhan sekitar 70%.

Uji hosting staging pada sidik runtime yang sama menyelesaikan 24 baca dan empat simpan-baca Gedung tanpa kegagalan. Uji hosting dibatasi dua permintaan bersamaan dan jeda mulai 550 ms. Fixture diisolasi setelah uji. Lihat [laporan kapasitas](LOAD_TEST_AND_CAPACITY_2026-12-15.md).

[Inventaris risiko migrasi](../06_DATABASE/PTSAS_MIGRATION_RISK_INVENTORY_2026-12-15.md) meninjau 78 migrasi tertunda secara statis. Pemeriksaan CI mencatat 9 penulisan data tingkat atas, 11 blok dinamis, 6 indeks unik, dan satu penguncian tabel eksplisit. Dampak data aktual masih memerlukan pemulihan terisolasi.
