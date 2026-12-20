# Mode luring dan pemulihan koneksi

## Pengajuan pengeluaran saat luring

Pada perangkat tepercaya, buka Keuangan saat daring setelah mengaktifkan mode
luring. Pilihan unit dan kategori disimpan terenkripsi selama maksimal empat
jam sesuai akun, pesantren, unit dan izin terakhir. Saat layanan terputus,
pengguna berizin dapat mengantrekan pengajuan pengeluaran dari pilihan tersebut.
Pengajuan belum menjadi persetujuan atau pembayaran.

Saat tersambung, server memeriksa kembali akun, tenant, izin, unit aktif,
kategori dan status buku. Pengiriman ulang menggunakan identitas permintaan
yang sama. Penolakan ditahan untuk ditinjau melalui panel sinkronisasi.
Persetujuan dan pencatatan buku besar memerlukan koneksi.

## Kehadiran kelas saat luring

Kehadiran kelas dapat dicatat untuk santri yang belum ditandai pada kelas dan
tanggal terakhir yang dibuka saat daring. Salinan terenkripsi berlaku empat jam
di perangkat tepercaya dan terikat akun, unit, serta izin. Koreksi dan
penguncian memerlukan koneksi. Satu batch menunggu per akun. Saat sinkronisasi,
server memeriksa kembali cakupan dan revisi. Perubahan dari perangkat lain
menahan batch untuk ditinjau. Pengulangan setelah respons hilang memakai ID
permintaan yang sama. Uji antrean dan konflik tersedia di
`scripts/offline-outbox-browser-fixture.ts`.

## Cakupan

Build produksi menyediakan shell aplikasi tersimpan melalui service worker pada HTTPS atau localhost. Pengguna berizin dapat mengaktifkan offline pada perangkat tepercaya saat layanan tersedia. Referensi dan operasi yang didukung dijelaskan pada bagian berikut. Salinan referensi berlaku maksimal empat jam. Pencatatan yang didukung masuk antrean lokal. Alur lain tetap membutuhkan layanan daring sampai mendapat dukungan dan pengujian tersendiri.

Login pertama memerlukan internet. Pemulihan sesi luring memerlukan sesi Supabase yang masih berlaku pada tab tersebut dan profil yang sebelumnya berhasil diverifikasi. Masa berlaku profil dibatasi empat jam dan tidak melampaui masa sesi. Penolakan akses oleh server tidak mengaktifkan akses dari cache. Saat keluar, preferensi dan referensi lokal dibersihkan. Antrean yang belum terkirim tetap terpisah menurut pengguna dan tenant agar dapat dilanjutkan setelah masuk kembali. Jangan gunakan perangkat bersama untuk mode ini.

## Sinkronisasi dan konflik

Jika satu jenis layanan gagal sementara, antreannya menunggu percobaan berikutnya.
Jenis layanan lain tetap dapat disinkronkan. Catatan dalam kelompok yang sama
tetap berurutan, termasuk Tahfidz dan Tahsin. Penolakan sesi masuk menghentikan
pengiriman pada putaran tersebut. Uji browser mencakup kegagalan sementara,
pemulihan urutan dan beberapa pengirim bersamaan.

Payload antrean dan referensi dienkripsi dengan AES-GCM menggunakan kunci non-ekstrak per pengguna dan tenant dalam penyimpanan browser. Perlindungan ini tidak melindungi perangkat yang telah dikuasai penyerang atau skrip berbahaya pada origin yang sama. Browser dapat menghapus penyimpanan lokal, sehingga antrean belum merupakan cadangan permanen.

Tab bersaing memperoleh lease melalui transaksi IndexedDB. Lease memiliki batas waktu dan token untuk mencegah tab lama menghapus pekerjaan yang telah diambil tab lain. Permintaan menggunakan UUID yang tetap pada percobaan ulang. Server memeriksa identitas tenant dan pengguna, hak akses, penugasan, dan referensi serta menggunakan mekanisme idempotensi. Kehadiran Asrama membandingkan status dan waktu penandaan dalam transaksi terkunci. Perubahan dari perangkat lain menimbulkan konflik yang perlu ditinjau. Kegagalan jaringan, 408, 429 dan 5xx dicoba ulang dengan jeda bertambah hingga lima menit. Sesi kedaluwarsa memerlukan login kembali. Penolakan lain ditahan untuk ditinjau, dicoba ulang, atau dihapus secara sadar setelah riwayat diperiksa.

Antrean mempertahankan urutan penerimaan dalam modul terkait, termasuk saat beberapa tab menulis bersamaan. Catatan Tahfidz dan Tahsin berbagi urutan, demikian pula seluruh catatan Asrama dan seluruh catatan Akademik. Konflik menahan catatan berikutnya dalam kelompok tersebut. Kelompok lain tetap dapat disinkronkan. Gangguan jaringan atau sesi menunda percobaan ulang. Catatan yang ditolak tetap tersedia untuk ditinjau.

Shell dan konfigurasi publik saja dicache oleh service worker. API dan berkas privat tidak dicache oleh worker. Versi baru menunggu siklus aktivasi service worker browser. Buka aplikasi saat daring sebelum menggunakan mode luring dan pastikan versi terbaru telah dimuat.

Jadwal KBM juga dapat dibaca tanpa koneksi setelah halaman Akademik berhasil dimuat saat perangkat offline diaktifkan. Cache hanya memuat kolom tampilan dari halaman pertama (maksimal 50 jadwal), dibatasi pengguna, tenant, unit, dan izin yang terakhir diketahui. Tampilan menandai hasil parsial dan waktu penyimpanan. Perubahan jadwal tetap memerlukan koneksi. Penolakan akses daring menghapus cache jadwal.

Jurnal KBM dapat masuk antrean terenkripsi pada perangkat tepercaya yang telah mengaktifkan offline. Setelah halaman Akademik dibuka saat daring, pilihan kelas, mata pelajaran, dan pengajar untuk unit yang dipilih disimpan maksimal empat jam. Pilihan kelas dibatasi pada halaman pertama. Jika unit atau izin berubah, muat ulang saat daring. Data santri dan nilai tidak disimpan untuk alur ini.

Saat koneksi kembali, antrean mengirim identitas permintaan yang sama ke API jurnal. Server memeriksa ulang akun, tenant, izin, unit dan referensi. Penolakan akses atau konflik menghentikan catatan terkait untuk ditinjau. Pengguna dapat mencoba lagi atau menghapus antrean lokal yang ditolak. Pilihan offline memerlukan sesi pengguna yang masih berlaku.

## Validasi dan penerapan

Katalog Perpustakaan dapat dibaca dari salinan terenkripsi setelah katalog berhasil dimuat saat daring pada perangkat tepercaya. Salinan katalog memuat maksimal 500 judul beserta lokasi rak dan jumlah eksemplar terakhir. Salinan katalog tidak memuat identitas peminjam atau berkas digital. Salinan dibatasi izin, akun, tenant, unit, serta sesi yang masih berlaku, dengan masa maksimal empat jam. Penolakan akses daring menghapus salinan.

Petugas dengan izin sirkulasi, daftar peminjam, dan pencatatan dapat menyimpan salinan sirkulasi terpisah pada perangkat tepercaya. Salinan terenkripsi mencakup maksimal 500 judul, 500 santri, dan 500 pinjaman aktif selama empat jam. Berkas digital tidak disimpan. Peminjaman dan pengembalian masuk antrean dengan kunci permintaan tetap. Saat tersambung, server memeriksa kembali izin, tenant, status pinjaman, dan kapasitas eksemplar. Konflik menahan antrean untuk ditinjau. Penguncian peramban mencegah pencatatan lokal bersamaan untuk akun yang sama. Perubahan katalog tetap memerlukan koneksi.

Katalog Kursus LMS juga dapat dibaca secara luring dari salinan terakhir hingga 500 kursus yang dapat diakses akun. Salinan katalog hanya memuat judul, jenjang, kategori dan status. Materi, identitas peserta, nilai dan perubahan kursus memerlukan koneksi. Izin dan cakupan akun diperiksa kembali sebelum salinan ditampilkan.

Santri berizin dapat mengumpulkan jawaban teks pertama untuk tugas LMS yang telah dimuat saat daring. Salinan hingga 500 tugas memuat judul, petunjuk dan tenggat, dengan masa berlaku empat jam pada perangkat tepercaya. Tugas yang sudah dikumpulkan tidak ditampilkan pada formulir luring. Tautan, berkas, nilai dan perubahan jawaban memerlukan koneksi.

Jawaban luring masuk antrean terenkripsi. Server memeriksa kembali akun, pendaftaran kursus, status tugas dan tenggat pada waktu sinkronisasi. Jawaban yang telah tersimpan dari perangkat lain tidak ditimpa. Pengiriman ulang dengan identitas dan isi yang sama tetap idempoten. Jika tenggat lewat saat sinkronisasi atau terdapat konflik, jawaban ditahan untuk ditinjau. Kontrak database berada di `20270626000000_lms_offline_first_submission.sql` dan diuji di `supabase/tests/lms_offline_submission.test.sql`.

Penguncian browser menserialkan antrean antar-tab pada perangkat yang sama. Penanda lokal mencegah pengiriman ulang setelah antrean diakui hingga daftar daring dimuat kembali. Konflik atau antrean yang ditolak tetap tersedia melalui peninjauan sinkronisasi.

Kehadiran pegawai dapat dicatat secara luring untuk hari yang belum tercatat. Buka halaman Kehadiran pada tanggal terkait saat daring setelah mengaktifkan perangkat tepercaya. Salinan nama, nomor pegawai dan catatan hari itu disimpan terenkripsi maksimal empat jam, sesuai akun dan izin terakhir. Perubahan catatan yang sudah ada memerlukan koneksi. Saat sinkronisasi, server memeriksa ulang izin, hubungan akun pegawai dan catatan hari tersebut. Catatan dari perangkat lain yang lebih dahulu tersimpan menahan antrean untuk ditinjau. Pengiriman ulang dengan ID yang sama tetap idempoten.

- `node scripts/test-offline-outbox-browser.mjs` menguji IndexedDB, enkripsi, isolasi, kehilangan respons, percobaan ulang, dan klaim bersamaan di Chrome.
- Uji browser yang sama memeriksa proyeksi jadwal, isolasi akun, perubahan unit, dan pencabutan izin.
- Setelah build, `node scripts/test-offline-outbox-browser.mjs --shell` juga menguji shell saat server mati dan pembatasan konfigurasi yang disimpan.
- Uji staging perlu mencakup login daring, aktivasi perangkat, setoran saat koneksi putus, pemulihan koneksi, pengulangan dari beberapa tab, pembatalan hak, sesi kedaluwarsa, dan pemeriksaan satu catatan di server. Gunakan data sintetis serta hapus fixture setelah uji.
- Untuk kehadiran, uji perubahan bersamaan, pengiriman ulang setelah respons hilang, serta konflik status dan waktu. Pengujian basis data ada di `supabase/tests/boarding_offline_attendance_guard.test.sql`.
- Kontrak kehadiran pegawai diuji melalui `supabase/tests/hris_offline_attendance.test.sql` dan pengujian antrean browser.
- Aktifkan penggunaan perangkat secara bertahap setelah uji staging. Untuk modul berikutnya, klasifikasikan operasi, referensi minimum, konflik, dan idempotensi server terlebih dahulu. Posting keuangan dan perubahan sensitif tetap memerlukan validasi daring sampai tersedia rancangan dan pengujian khusus.

Percobaan ulang jaringan memakai jeda bertambah dengan variasi acak 75–100% dari batas jeda, hingga lima menit. Variasi mengurangi permintaan serentak ketika banyak perangkat kembali tersambung. Uji browser memeriksa 24 catatan dengan 16 pekerja sinkronisasi bersamaan dan memastikan setiap catatan dikirim sekali pada antrean lokal. Server tetap memeriksa idempotensi untuk pengiriman dari perangkat lain.

Batas 20 detik untuk satu upaya sinkronisasi mencakup pembacaan sesi dan pengiriman. Jika sesi atau jaringan tidak merespons, permintaan dibatalkan dan antrean tetap menunggu percobaan ulang dengan identitas yang sama. Permintaan tidak dimulai jika sesi baru tersedia setelah batas waktu. Implementasi berada di `src/lib/offlineDeadline.ts` dan `src/components/OfflineSyncStatus.tsx`.

Daftar santri Tahfidz yang tersimpan dibatasi 500 baris dan hanya memuat identitas tampilan serta halaqah untuk pencatatan. Salinan terikat pada akun, tenant, peran, unit dan izin saat disimpan. Perubahan cakupan membuat salinan lama tidak dapat dipakai. Penolakan akses dari server menghapus salinan daftar. Salinan sebelum perubahan format harus dimuat ulang saat layanan tersedia. Pengujian isolasi, perubahan izin, unit dan penghapusan tersedia di `scripts/offline-outbox-browser-fixture.ts`.

## Permohonan izin Asrama saat luring

Pada perangkat tepercaya yang telah mengaktifkan mode offline, daftar santri untuk pengajuan izin disimpan terenkripsi maksimal empat jam setelah halaman berhasil dimuat. Daftar dibatasi oleh akun, pesantren, peran, unit, tautan santri dan izin terakhir. Penolakan akses atau penonaktifan fitur menghapus salinan. Riwayat, persetujuan, pencatatan keluar dan kembali memerlukan koneksi.

Permohonan masuk antrean dengan identitas permintaan tetap. Saat koneksi pulih, API memeriksa kembali akun, izin tab dan tindakan, serta hubungan santri dan penugasan petugas. Fungsi database memeriksa pengulangan dan data permintaan sebelum membuat izin. Konflik dan penolakan memerlukan peninjauan. Uji browser mencakup proyeksi minimum, isolasi akun, perubahan izin, dan pengiriman ulang antrean.

## Tagihan Keuangan saat luring

Pada perangkat tepercaya, akun Admin atau Wali dengan izin membaca tagihan dapat melihat salinan hingga 500 tagihan yang terakhir berhasil dimuat. Salinan terenkripsi berlaku maksimal empat jam dan mengikuti akun, pesantren, unit, peran serta izin terakhir. Nama, jenis, periode, nominal, status, dan jatuh tempo disimpan untuk tampilan. Berkas bukti dan nomor kuitansi tidak disimpan dalam salinan ini.

Status dapat berubah selama perangkat terputus. Penerbitan, pembayaran, verifikasi, dan ekspor tetap memerlukan koneksi. Penolakan akses atau penonaktifan fitur menghapus salinan. Setelah koneksi pulih, halaman memuat data terbaru. Hasil yang melebihi batas ditandai sebagian.

## Draf ujian CBT dan konflik perangkat

Ujian harus dimulai atau dilanjutkan secara daring. Pada perangkat tepercaya dengan penyimpanan dan penguncian browser yang tersedia, perubahan jawaban disimpan sebagai draf terenkripsi per akun, pesantren, ujian, dan tab. Soal serta kunci jawaban tidak disimpan dalam draf. Draf berlaku sampai batas waktu ujian dan maksimal empat jam. Setelah koneksi pulih, tab mencoba menyimpan kembali selama waktu ujian masih tersedia.

Saat halaman dibuka ulang, aplikasi memerlukan koneksi untuk memuat ujian dan memeriksa jawaban server. Draf dipulihkan jika jawaban server masih sama dengan dasar penyimpanan terakhir. Bila perangkat lain telah mengubah jawaban, aplikasi menahan penyimpanan dan meminta pengguna memuat jawaban server. Memuat jawaban server mengganti perubahan lokal yang belum tersimpan setelah konfirmasi.

API membandingkan jawaban di bawah kunci transaksi saat menyimpan dan mengumpulkan. Pengulangan dengan jawaban yang sama aman ketika respons sebelumnya hilang. Batas waktu dan izin tetap diperiksa di server. Pengumpulan setelah waktu habis menggunakan jawaban yang telah tersimpan di server. Perangkat tanpa dukungan penyimpanan lokal tetap dapat menggunakan penyimpanan daring dan percobaan ulang selama halaman terbuka. Migrasi `20270627000000` dan `20270628000000` mengatur pemeriksaan jawaban dan urutan penguncian. Uji basis data tersedia di `supabase/tests/cbt_guarded_answer_sync.test.sql`.
## Penilaian Akademik baru saat luring

Pada perangkat tepercaya, buka tab Penilaian saat daring untuk menyimpan daftar santri, pengajar, mata pelajaran, jenis penilaian, aturan Diniyah dan ambang KKTP secara terenkripsi. Salinan berlaku maksimal empat jam dan mengikuti akun, pesantren, unit serta izin. Daftar santri dibatasi 500 dan dapat bersifat sebagian sesuai pencarian terakhir.

Petugas berizin dapat mengantrekan penilaian baru dengan nilai langsung atau komponen Diniyah. Saat sinkronisasi, server memeriksa ulang hubungan santri, kelas, unit, izin dan ambang atau versi aturan. Perubahan kelas, unit, ambang, atau versi aturan menahan catatan untuk ditinjau. Pengiriman ulang dengan identitas yang sama tetap idempoten. Jika penilaian sejenis untuk santri, mata pelajaran, jenis dan kategori sudah tercatat, antrean ditahan untuk pemeriksaan. Penilaian berikutnya yang memang berbeda perlu dicatat saat daring setelah ditinjau. Migrasi `20270630000000` menserialkan pencatatan per santri.

Uji basis data tersedia di `supabase/tests/offline_academic_assessment.test.sql`. Uji Chrome mencakup proyeksi, izin, isolasi, pengisian formulir dan pengiriman ulang antrean.

## Tiket bantuan saat luring

Pengguna berizin dapat membuat tiket bantuan pada perangkat tepercaya yang sudah mengaktifkan mode luring. Subjek, kategori, dan uraian disimpan dalam antrean terenkripsi sesuai akun dan pesantren. Jika respons server hilang, pengiriman ulang memakai kunci yang sama. Server memeriksa kembali izin dan cakupan akun. Kunci yang dipakai dengan pemilik atau isi berbeda ditolak untuk ditinjau. Perubahan status tiket memerlukan koneksi.

Kontrak pengulangan diuji di `supabase/tests/communication_ticket_replay.test.sql`.

## Peninjauan antrean yang ditolak

Saat sinkronisasi ditahan, panel antrean menampilkan jenis catatan dan alasan penolakan. Pilih Lihat rincian untuk melihat tanggal catatan bila tersedia serta referensi permintaan. Rincian dibaca dari antrean terenkripsi milik akun dan pesantren yang sedang digunakan. Uraian bebas dan identitas pribadi tidak ditampilkan pada panel ini.

Periksa riwayat pada modul terkait sebelum mencoba kembali atau menghapus salinan lokal. Jika data perlu dikoreksi, masukkan melalui modul setelah memeriksa apakah permintaan sebelumnya sudah tercatat. Catatan berikutnya dalam kelompok yang sama menunggu sampai catatan yang ditahan diselesaikan. Uji isolasi dan proyeksi tersedia di `scripts/offline-outbox-browser-fixture.ts`.

## Catatan kedisiplinan Asrama saat luring

Petugas berizin pada perangkat tepercaya dapat mengantrekan catatan baru dari daftar santri terakhir yang berhasil dimuat. Salinan terenkripsi memuat ID dan nama hingga 500 santri selama empat jam. Salinan terikat akun, pesantren, peran, unit dan izin terakhir. Riwayat, bukti, rencana tindak lanjut dan penyelesaian memerlukan koneksi.

Saat tersambung, server memeriksa kembali izin dan penugasan petugas terhadap santri. Pengiriman ulang dengan identitas dan isi yang sama menghasilkan catatan yang sama. Isi berbeda dengan identitas yang sama ditahan sebagai konflik. Uji proyeksi dan isolasi tersedia di `scripts/offline-outbox-browser-fixture.ts`, sedangkan uji API VQE tersedia di `scripts/test-boarding-uat-http.mjs`.

## Tahsin saat luring

Pada perangkat tepercaya, aktifkan mode luring dan buka Tahfidz saat daring
agar daftar santri dan halaqah tersimpan terenkripsi. Salinan mengikuti izin
terakhir dan berlaku maksimal empat jam. Petugas dapat mengantrekan catatan
tahsin baru menggunakan pilihan santri yang tersimpan. Riwayat lengkap
memerlukan koneksi.

Saat sinkronisasi, server memeriksa akun, pesantren, izin dan keanggotaan
halaqah kembali. Identitas permintaan tetap dipakai untuk pengulangan.
Penolakan ditahan untuk ditinjau pada panel sinkronisasi. Tahsin tidak
menambah peringkat hafalan. Uji antrean tersedia di
`scripts/offline-outbox-browser-fixture.ts` dan uji API di
`scripts/test-tahsin-uat-http.mjs`.

## Pengajuan pengeluaran saat luring

Petugas berizin dapat mengajukan pengeluaran dari daftar unit dan kategori
terakhir pada perangkat tepercaya. Salinan berlaku maksimal empat jam dan
terikat akun, pesantren, peran, unit serta izin. Formulir menampilkan ringkasan
antrean milik akun untuk unit dan kategori yang masih tersedia.

Saat tersambung, permintaan dikirim dengan identitas yang sama. Server
memeriksa ulang hak, unit, kategori dan penguncian keuangan. Pengajuan yang
ditolak ditahan untuk ditinjau. Persetujuan dan posting tetap memerlukan
koneksi. Uji browser mencakup proyeksi antrean, isolasi akun dan perubahan izin.
