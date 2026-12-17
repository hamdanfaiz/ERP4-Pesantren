# Hasil uji API VQE — 15 Desember 2026

## Cakupan

Pengujian memakai server lokal dari kode PR #320 dan Supabase staging VQE. Kode server, RBAC, serta skrip pengujian yang digunakan dibandingkan dengan head PR `bc96a8cf325c6f7ae3f59ee83f8cf00655540857` setelah normalisasi akhir baris. Flag diaktifkan hanya pada proses pengujian lokal. Production PTSAS tidak diubah.

- **38 dari 38** pemeriksaan baca API menghasilkan HTTP 200 dan JSON pada akun Admin sintetis. Cakupan meliputi Ringkasan, Data Induk, Pengguna, PPDB, Tahfidz, Asrama, Akademik, CBT, LMS, UKS, Sarana, Koperasi, Marketplace, pemesanan fasilitas, Donasi, Perpustakaan, Laundry, Keuangan, Anggaran, Multi-Unit, Komunikasi, HCM, Dokumen, Pengaturan, CRM dan Alumni. Tiga permintaan awal memerlukan parameter kategori atau tanggal dan berhasil setelah parameter dilengkapi.
- PPDB menguji pembuatan kandidat dengan penomoran otomatis, pengulangan idempoten, perubahan tahap dan pembacaan ulang, penolakan izin, serta isolasi tenant. ID pendaftaran manual ditolak sesuai aturan penomoran.
- Tahfidz menguji katalog, halaqah, anggota, setoran dengan relasi surah dan ayat, idempotensi, peringkat, cakupan Santri, penolakan tulis, dan isolasi tenant.
- Dokumen Digital dan Perpustakaan menguji unggah dan unduh privat, validasi isi, finalisasi idempoten, serta isolasi akses. Dokumen Digital juga menguji alur kerja dan jejak audit.
- Keuangan dan PPDB menguji bukti pembayaran, pendaftaran publik, identitas terenkripsi, dokumen privat, tagihan, penerimaan, serta onboarding atomik dengan relasi NIS, wali, kelas, dan kamar. Pengujian mencakup penolakan konflik dan batas akses.
- [UAT peran operasional](../../../scripts/test-operational-role-uat-http.mjs) menggunakan empat akun Pegawai sintetis terpisah untuk Koperasi, Laundry, Donasi, dan SDM. Dua puluh pemeriksaan API mencakup akses modul yang diberikan, penolakan lintas modul, bagian tersembunyi, dan penolakan tindakan tanpa izin.
- Dengan izin sementara pada akun sintetis, transaksi penjualan Koperasi memeriksa pengurangan stok, saldo dompet, dan pencatatan `finance_ledger` satu kali. Laundry memeriksa penyimpanan pesanan dan penolakan perubahan status yang tidak sah. Donasi memeriksa pencatatan, penolakan identitas tanpa izin, serta penyamaran identitas. SDM memeriksa presensi sendiri, penolakan pegawai lain, dan pembacaan kembali.
- Keempat alur memeriksa idempotensi dan pemulihan izin. Pengulangan dengan isi berbeda ditolak pada Koperasi, Laundry, dan Donasi. Pengujian SDM memeriksa pengulangan dengan isi yang sama.

- [UAT UKS](../../../scripts/test-healthcare-uat-http.mjs) memeriksa simpan dan perbarui rekam sintetis, kunjungan, pemilihan kategori dan satuan obat, mutasi stok, pengulangan permintaan, penolakan konflik, izin modul, serta isolasi tenant.

- [UAT LMS](../../../scripts/test-lms-uat-http.mjs) memeriksa alur Admin, Ustadz, dan Santri dari katalog serta pendaftaran sampai progres, catatan, pengumpulan, dan penilaian. Permintaan yang berubah dengan ID sama dan akses lintas tenant ditolak.

- [UAT CBT](../../../scripts/test-cbt-uat-http.mjs) menguji relasi referensi soal, pembuatan soal dan ujian secara idempoten, penugasan Santri, mulai dan lanjutkan pengerjaan, penyimpanan jawaban, penolakan jawaban tidak valid, penilaian, pembacaan hasil, dan isolasi peserta. Pengujian dilakukan dengan akun sintetis di VQE.

## Data dan pemulihan

Pengujian membuat tenant dan akun sintetis khusus VQE. Sesudah uji, tenant dan profil disuspensi, serta akun Auth diblokir. Referensi audit yang bersifat append-only tetap tersimpan. Skrip penyimpanan membersihkan objek uji yang dibuatnya. Tidak ada undangan email atau perubahan Production.

UAT peran operasional mempertahankan transaksi sintetis dalam tenant yang disuspensi agar catatan audit tetap utuh. Skrip hanya mengizinkan referensi VQE terverifikasi dan memerlukan persetujuan eksplisit melalui `ERP4_ALLOW_STAGING_MUTATIONS=true` serta `ERP4_SUPABASE_TEST_TARGET=staging`. Kunci server dibaca dari lingkungan privat dan tidak dicetak.

## Bukti dan batas

- `scripts/test-tahfidz-runtime-http.mjs`
- `scripts/test-document-center-http.mjs`
- `scripts/test-library-storage-http.mjs`
- `scripts/test-finance-storage-http.mjs`
- `scripts/smoke-module-reads.mjs` menyediakan pemeriksaan baca dengan token sesi pada origin loopback. Token tidak dicetak. Opsi `--self-test` menggunakan server tiruan.

Hasil baca API memakai tenant uji dan tidak membuktikan semua aksi tulis, semua variasi izin per role, atau tampilan pada deployment hosting terbaru. UAT antarmuka pada hosting dan simulasi pemulihan Production masih diperlukan.

## UAT browser RBAC lokal dengan VQE

`scripts/test-rbac-browser-uat.mjs` menjalankan aplikasi dari checkout lokal dan Chrome headless dengan profil sementara. Akun Ustadz sintetis berhasil masuk. Izin bawaan menampilkan tab Pencapaian Tahfidz dan tombol Input Setoran. Setelah dua override disimpan, pengujian memicu peristiwa fokus pada sesi yang masih terbuka. Tab dan tombol hilang, sementara Riwayat Setoran tetap tersedia. Login baru menunjukkan hasil yang sama. Setelah izin dipulihkan, sesi awal kembali menampilkan tab dan tombol.

Akun Santri dan Wali sintetis juga diuji. Santri melihat Penilaian Antar-Santri dan tidak melihat Portal Wali Santri. Wali melihat portal dan tidak melihat penilaian antar-santri. Portal Wali menampilkan santri tertaut. API untuk keduanya hanya mengembalikan santri tertaut dan menolak pencatatan setoran staf. Santri pembanding pada tenant yang sama tidak terlihat.

Pengujian membuat halaqah dan setoran sintetis melalui API. Pada Riwayat Setoran, Ustadz dengan izin bawaan dapat melihat identitas pencatat. Setelah izin `tahfidz.field.recorded-by` dinonaktifkan, nama hilang dari tabel dan nilai API dikosongkan. Izin dipulihkan sebelum isolasi tenant uji.

Pengujian ini memerlukan konfigurasi VQE privat, `ERP4_SUPABASE_TEST_TARGET=staging`, `ERP4_ALLOW_STAGING_MUTATIONS=true`, serta Chrome atau `CHROME_BIN`. Tenant dan profil uji disuspensi dan akun Auth diblokir sesudah pengujian. Pemeriksaan mencakup antarmuka lokal, belum membuktikan deployment hosting, semua izin kolom, atau seluruh peran.

## UAT inventaris dan Marketplace VQE

`scripts/test-inventory-marketplace-uat-http.mjs` membuat dua tenant sintetis. Inventaris memeriksa relasi kategori dan satuan, pengulangan idempoten, konflik 409 untuk isi berbeda, penyesuaian stok, penolakan stok negatif, dan isolasi tenant. Marketplace memeriksa produk, konflik 409, pesanan, reservasi stok, pembatalan, pengembalian stok, dan isolasi tenant. Tenant serta akun uji diisolasi sesudah pengujian. Pemeriksaan memerlukan opt-in VQE yang sama dengan UAT browser.

## UAT Akademik, Alumni, dan Komunikasi VQE

`scripts/test-academic-alumni-communication-uat-http.mjs` lulus pada VQE dengan dua tenant sintetis. Akademik memeriksa jadwal dan pengulangan, referensi lintas tenant yang ditolak, pembatasan Ustadz, jurnal, penilaian, serta relasi data tersimpan. Alumni memeriksa kelulusan, pengulangan, tracer, dan status kegiatan. Komunikasi memeriksa tiket, transisi, pengumuman sesuai relasi wali-santri, penolakan penerima yang tidak berhak, serta konfirmasi baca berulang.

Pengujian mengisolasi tenant dan akun setelah selesai. Riwayat audit yang tidak dapat diubah tetap disimpan. Pengujian ini menggunakan API lokal terhadap VQE, sehingga hasilnya belum membuktikan deployment hosting atau seluruh variasi UI.

## UAT unit organisasi, anggaran, aset, fasilitas, dan CRM

`scripts/test-unit-budget-assets-crm-uat-http.mjs` memeriksa unit organisasi dan pengulangan, alokasi anggaran pada unit dan kategori tenant, persetujuan dan penutupan, pencatatan aset serta stok, pembatalan dan konflik pemesanan fasilitas, dan riwayat interaksi CRM. Akses lintas tenant serta tindakan tanpa izin ditolak. Pengujian hanya memakai API lokal terhadap VQE, tanpa pengiriman pesan atau perubahan Production. Tenant serta akun sintetis diisolasi sesudah uji.

## UAT Data Induk, penomoran, dan akses pengguna

`scripts/test-master-data-user-access-uat-http.mjs` memeriksa pembuatan referensi jenjang serta struktur, dua NIS otomatis yang berbeda, pembacaan santri dan struktur, penyimpanan seri NIS, serta pemberian dan pencabutan akses tab Pegawai. Akses Pegawai tanpa izin dan akses lintas tenant ditolak. Seluruh akun dan tenant uji diisolasi setelah pengujian.

## UAT izin Analitik Cerdas

`scripts/test-intelligence-rbac-uat-http.mjs` memeriksa peringkat Tahfidz melalui jalur Analitik Cerdas. Admin dengan izin memperoleh hasil, sedangkan tab atau kolom yang ditolak dan akun Ustadz ditolak pada jalur analitik. Izin Tahfidz biasa tetap berlaku melalui jalur modulnya. Uji memakai server lokal dan akun sintetis VQE yang diisolasi sesudah selesai. Production tidak diubah.

Pemeriksaan tambahan pada skrip yang sama mencakup lima tampilan Analitik Cerdas, penolakan akses tanpa izin, proyeksi sinyal operasional tanpa rincian ringkasan yang dicabut, dan penolakan perubahan pengaturan oleh Admin biasa. Tes proyeksi dengan data terisi juga tersedia dalam `scripts/test-rbac-permissions.ts`.

## UAT LMS, UKS, dan Asrama

`scripts/test-education-health-boarding-uat-http.mjs` lulus pada VQE. LMS memeriksa kursus, modul, materi, pendaftaran, progres, pengumpulan dan penilaian, termasuk pengulangan serta penolakan lintas tenant. UKS memeriksa rekam medis, kunjungan, obat, stok dan konflik. Asrama memeriksa permohonan izin bertahap dan kehadiran. Tenant serta akun sintetis diisolasi sesudah uji.

UAT browser RBAC pada checkout lokal lulus untuk tab, tindakan, kolom, penyegaran fokus, dan roster Tahfidz. Pengujian ini memakai profil Chrome sementara dan tidak membuktikan deployment hosting terbaru.

UAT browser lokal juga memeriksa tampilan Ringkasan dan peringkat Tahfidz di Pusat Data Analitik dengan santri sintetis yang memiliki setoran. Pemeriksaan menggunakan source terbaru melalui overlay lokal. Deployment hosting tidak diuji.

## UAT sirkulasi dan transaksi keuangan

`scripts/test-library-finance-uat-http.mjs` memeriksa katalog, peminjaman, batas eksemplar, pengembalian, pengulangan permintaan, dan isolasi tenant. Uji Keuangan mencakup penerbitan serta pelunasan tagihan, persetujuan pengeluaran oleh akun lain, penolakan persetujuan sendiri, pencatatan ledger satu kali, dan penguncian serta pembukaan buku. Pengujian lulus pada API lokal dengan tenant sintetis VQE yang kemudian diisolasi. Alur akuntansi berpasangan belum dinyatakan lengkap.

## UAT alur SDM dan Asrama

`scripts/test-hris-boarding-workflows-uat-http.mjs` memeriksa data pegawai, pola dan penugasan shift, benturan, pembatalan, serta persetujuan cuti. Untuk Asrama, pengujian mencakup kedisiplinan, audit kebersihan, tiket fasilitas Santri, penyelesaian oleh Admin, pengulangan, dan isolasi tenant. UAT lulus melalui API lokal dengan data sintetis VQE yang kemudian diisolasi.

## UAT siklus Laundry tambahan

Skrip [UAT peran operasional](../../../scripts/test-operational-role-uat-http.mjs) lulus pada VQE untuk siklus diterima, dicuci, siap, dan diambil. Pengulangan transisi tidak menambah peristiwa, penggunaan ulang identitas permintaan dengan status berbeda ditolak, dan pesanan selesai tidak terlihat pada akun yang tidak memiliki akses riwayat. Pegawai tidak dapat membatalkan pesanan atau mengubah pengaturan. Status akhir dan empat peristiwa diperiksa di basis data. Tenant dan akun sintetis diisolasi setelah pengujian.
