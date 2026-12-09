# Audit Izin Role, Tab, Tindakan, dan Kolom

Tanggal: 28 November 2026  
Branch kerja: `codex/rbac-screen-field-20261128`

## Kesimpulan

RBAC tidak cukup membatasi modul. Menu/tab, tindakan, dan kolom/data yang ditampilkan perlu izin role tersendiri, sementara API, RPC, dan RLS tetap menjadi batas keamanan. Pemeriksaan menemukan tab LMS yang sama ditampilkan ke Santri, Ustadz, dan Admin walau sumber data serta kemampuan backend berbeda. Pemeriksaan juga menemukan snapshot Perpustakaan mengirim daftar santri dan riwayat sirkulasi tenant penuh ke akun Santri.

## Perubahan dalam branch

- `ROLE_PERMISSION_POLICIES` menjadi daftar izin kode terpusat untuk tab, tindakan, dan bidang sensitif. ID yang tidak terdaftar ditolak. Hak akun di bawah suatu role tidak dapat melampaui baseline role maupun izin modul yang dicabut.
- Tahfidz mempertahankan kebijakan per tab/tindakan/kolom, termasuk portal Wali, penilaian antar-santri, catatan internal, dan tindak lanjut staf.
- LMS kini menyaring tab: Santri tidak mendapat direktori Pengajar/Kategori Admin; Ustadz tidak mendapat tab diskusi peserta; tab dan tindakan lain mengikuti role. Roster pengumpulan tidak menampilkan identitas peserta kepada Santri.
- API LMS memeriksa role untuk pengelolaan kategori/kursus/materi/tugas/enrollment, progres belajar, catatan, komentar, pengumpulan, dan penilaian. Prosedur database tetap memeriksa role, tenant, penugasan kursus, serta relasi peserta.
- Akademik menggunakan izin tab/tindakan yang sama untuk memilih layar, mengirim pencatatan, membaca ruang rapor, dan memeriksa konflik jadwal. Santri/Wali tetap diarahkan ke portal akademik mereka.
- Keuangan memisahkan tab Tagihan, Pengeluaran, dan Buku Besar serta aksi penerbitan, pembayaran, persetujuan, penguncian, dan ekspor. Ustadz mendapat tab Pengeluaran untuk unit yang ditugaskan; Santri tidak mendapat modul Keuangan karena belum ada alur peserta; Wali hanya melihat tagihan milik relasinya.
- Wali tidak lagi mendapat modul Donasi & Wakaf internal: runtime Donasi yang tersedia mengelola kampanye, daftar donatur, transaksi tenant, dan aset wakaf, sedangkan API hanya mendukung Admin/SuperAdmin. Alur donasi mandiri Wali perlu dirancang sebagai layar/API terpisah sebelum modul diberikan kembali.
- Perpustakaan kini memberi Santri tab baca yang sesuai, sementara query server membatasi sirkulasi dan daftar identitas pada Santri yang tertaut. Jumlah stok tersedia tetap dihitung dari hitungan sirkulasi seluruh tenant, tanpa mengirim daftar peminjam tenant kepada Santri. Operasi katalog, peminjaman, pengembalian, dan unggah tetap khusus staf.
- Komunikasi kini menyaring tab Templat untuk Admin, membatasi aksi penerbitan/templat/konfirmasi baca sesuai role, dan menghilangkan statistik jangkauan pengumuman dari payload non-Admin. Tab Perizinan mengikuti izin modul Asrama karena data berasal dari API Asrama.
- Asrama kini menyaring tab Penempatan Kamar, Perizinan, Kedisiplinan, Kehadiran, Penugasan, dan Fasilitas mengikuti role. Pemeriksaan izin yang sama diterapkan di endpoint baca/tulis, bukan hanya pada navigasi. Perubahan akun/role memaksa layar Asrama dimuat ulang agar data roster role sebelumnya tidak tertinggal di memori.
- Asrama membatasi identitas santri ke layar petugas, membatasi tiket fasilitas Santri/Wali ke tiket milik akunnya dan kamarnya, serta tidak mengirim nama pelapor kepada Santri/Wali. Penempatan kamar dan penugasan staf hanya untuk Admin/SuperAdmin; Ustadz hanya melihat data operasional di lokasi yang ditugaskan.
- CBT mengikuti kemampuan API saat ini: Santri memakai halaman peserta khusus; tab pengelolaan hanya untuk Admin/SuperAdmin. Menu CBT Ustadz disembunyikan sampai endpoint guru yang dibatasi berdasarkan penugasan tersedia, agar menu tidak tampak aktif tetapi berakhir dengan penolakan API.
- Helper RLS `private.has_module_access` diperbarui agar izin modul eksplisit tidak dapat menaikkan role. Kebijakan SuperAdmin tetap mengikuti katalog modul yang dikenal.
- Matriks role di source tetap menjadi batas tertinggi. Form pengguna dapat memilih akses tab/tindakan/data per akun untuk izin yang didukung server; pilihan tersebut tidak dapat melampaui modul atau baseline role.

## Pembaruan: pilihan izin rinci per akun

- Form tambah dan ubah pengguna memiliki bagian **Hak akses rinci: tab, tindakan, dan data**. Setiap pilihan mengikuti akses role sebagai nilai awal; Admin dapat mengaktifkan atau membatasi izin per akun. Hanya izin yang sudah ditegakkan oleh route atau proyeksi respons server yang dapat diubah.
- Pengaturan menyimpan pilihan eksplisit `true`/`false` per akun hanya untuk izin yang sudah ditegakkan oleh route atau proyeksi data server. `true` hanya dapat memilih izin yang termasuk baseline role; module ceiling, tenant scope, dan role tetap membatasi akses. ID tak dikenal dan izin di luar baseline ditolak.
- Hak SuperAdmin tidak dapat dicabut melalui override rinci; seperti batas modulnya, role ini tetap mengikuti kebijakan fitur eksplisit di source.
- Pengubahan role yang membuka akses baru pada modul atau izin rinci di luar kewenangan Admin ditolak server. Hak rinci pada modul yang dinonaktifkan tetap tidak dapat digunakan meski ada pilihan akses yang tersimpan.
- Endpoint Tahfidz kini memeriksa izin tab/tindakan yang sama dengan UI; roster pencarian, leaderboard, riwayat, sesi, target, halaqah, dan penilaian antar-santri menolak akses langsung bila izin terkait dicabut. Snapshot menyaring statistik dashboard, catatan, target, dan roster sesuai izin terdaftar.
- Data field sensitif pada rekaman Tahfidz serta audit dan pelapor fasilitas Asrama kini juga mengikuti penolakan per akun saat server menyusun respons, bukan hanya disembunyikan oleh komponen.
- Pilihan per akun yang didukung disimpan bersama JSON `module_permissions` yang sudah tersedia; tidak diperlukan migration schema baru. API merapikan pilihan saat role berubah agar hanya izin yang masih berlaku pada role baru yang dipertahankan.
- Finance kini mendukung pilihan per akun untuk tab Tagihan, Pengeluaran, dan Buku Besar, tindakan penerbitan/pengajuan/persetujuan, serta data tagihan, persetujuan pengeluaran, buku besar, ringkasan, dan bukti pembayaran. Endpoint snapshot dan bukti pembayaran memeriksa izin data terkait; perubahan finansial tetap melalui RPC tenant. Ringkasan dan tombol ekspor adalah kontrol tampilan atas data yang sudah boleh dibaca, bukan batas keamanan tersendiri.
- Perpustakaan kini mendukung pilihan tab Katalog, Sirkulasi, dan Koleksi Digital, tindakan pengelolaan, serta data roster, sirkulasi santri terkait, dan koleksi digital. Endpoint mutasi dan tautan Storage memeriksa izin tab/tindakan server.
- CBT kini mendukung pilihan tab admin dan peserta, pengelolaan soal/ujian/penugasan, serta roster, kunci jawaban, pembahasan, dan tindakan peserta. Jawaban kunci/pembahasan disaring pada API; mengubah soal mensyaratkan izin atas kedua bidang itu. Memulai ujian ditolak jika akun tidak dapat menyimpan dan mengumpulkan jawaban.
- Hak akses per akun pada modul yang belum memiliki proyeksi/penjagaan API lengkap tetap tidak ditawarkan. Pada tahap audit awal, PPDB, UKS, Koperasi, dan Dokumen belum tercakup; pembaruan bertanggal setelah bagian ini mencatat perluasannya. Modul lain seperti Donasi, Alumni, dan Marketplace masih memerlukan inventaris serta penjagaan tab → tindakan → data sebelum dibuka untuk override.
- Sistem saat ini belum memiliki role `Pegawai` terpisah. Kustomisasi antarpegawai hanya dapat membedakan akun melalui role yang tersedia saat ini; role baru harus ditambahkan serentak pada identitas, kebijakan aplikasi, dan batas role database.
- Registry role/tab/aksi/data yang sudah ada tetap merupakan kebijakan baseline di source, bukan konfigurasi role global per tenant. Admin dapat menyesuaikan pilihan pengguna satu per satu pada izin yang sudah didukung; template role global tenant masih belum tersedia.

## Matriks role yang diperiksa

| Area | Admin / SuperAdmin | Ustadz | Santri | Wali Santri |
| --- | --- | --- | --- | --- |
| Tahfidz — tab ringkasan, riwayat, target, sesi, halaqah, Al-Qur’an, pencapaian | Cakupan tenant; kelola sesuai tindakan | Cakupan halaqah yang diampu; tindakan staf | Data milik sendiri; tindakan peserta | Data anak tertaut dan portal wali |
| Tahfidz — tindakan staf / peserta | Kelola tenant sesuai policy | Setoran, target, sesi, dan moderasi penilaian antar-santri | Pengajuan penilaian antar-santri sendiri | Tidak mendapat tindakan staf |
| Tahfidz — catatan internal dan tindak lanjut | Ya, kecuali dibatasi per akun | Ya, kecuali dibatasi per akun | Tidak | Tidak |
| LMS — direktori Pengajar dan Kategori | Kelola/lihat | Tidak | Tidak | Tidak |
| LMS — kursus/materi | Kelola dalam tenant | Kursus yang ditugaskan sesuai API | Kursus terdaftar milik sendiri | Tidak |
| LMS — pengumpulan | Lihat roster dan menilai | Roster kursus yang diampu dan menilai | Kirim dan lihat pengumpulan sendiri | Tidak |
| Akademik — jadwal/konflik/referensi | Ya | Tidak | Portal | Portal |
| Akademik — jurnal/penilaian/rapor | Ya | Sesuai cakupan pengajar | Portal | Portal |
| Keuangan — tagihan | Kelola/verifikasi | Tidak | Tidak tersedia | Tagihan santri tertaut |
| Keuangan — pengeluaran | Kelola/persetujuan | Ajukan sesuai unit dan layanan | Tidak | Tidak |
| Keuangan — buku besar | Ya | Tidak | Tidak | Tidak |
| Donasi & Wakaf internal | Ya | Tidak | Tidak | Tidak |
| Perpustakaan — sirkulasi | Roster tenant | Roster staf | Peminjaman santri tertaut saja | Tidak tersedia |
| Komunikasi — templat/statistik | Kelola dan lihat statistik | Tanpa kelola/statistik | Tidak tersedia | Tanpa kelola/statistik |
| Tahfidz — fitur peserta | Sesuai izin operasi | Sesuai halaqah yang diampu | Data dan tindakan milik sendiri | Data santri yang tertaut |
| Asrama — penempatan, disiplin, kehadiran | Kelola tenant | Data lokasi tugas; tanpa penempatan kamar | Tab tidak tersedia | Tab tidak tersedia |
| Asrama — perizinan | Kelola sesuai alur persetujuan | Proses sesuai penugasan | Permintaan dan data sendiri | Permintaan dan data anak tertaut |
| Asrama — fasilitas | Audit, tiket, penyelesaian | Lokasi tugas | Tiket milik sendiri | Tiket milik sendiri |
| CBT — manajemen ujian | Kelola | Belum tersedia; modul disembunyikan | Halaman peserta terpisah | Tidak tersedia |

SuperAdmin tetap tunduk pada daftar izin fitur eksplisit untuk tab/aksi tertentu; status platform tidak otomatis membuat semua operasi bisnis tersedia.

## Batas cakupan

- Ini bukan audit lengkap semua modul. Registry kini mencakup 14 modul untuk override per akun, tetapi modul lain—termasuk Donasi, Alumni, Marketplace, Data Induk, dan modul lain—masih memerlukan inventaris tab → aksi → kolom → cakupan baris yang sama. Modul yang sudah tercatat juga belum dinyatakan lulus UAT lintas-role atau audit endpoint/RLS menyeluruh.
- Izin tab/kolom yang tercatat di registry belum berarti seluruh kolom seluruh modul sudah diberi izin satu per satu. Di sisi database, akses per baris tenant/relasi tetap perlu pemeriksaan terpisah.
- UI menyembunyikan elemen yang tidak diizinkan, tetapi keamanan bergantung pada penolakan API/RPC dan RLS; pengujian jaringan terhadap semua endpoint belum selesai.
- Pengaturan rinci masih hanya tersedia untuk izin yang tercantum di registry. Modul yang belum memiliki entri registry tetap membutuhkan inventaris tab → aksi → data → cakupan baris sebelum dinyatakan terlindungi.
- Default izin lintas role tetap ditinjau di registry source; UI ini memberi pembatasan per akun, bukan editor template default role tenant.
- VQE staging telah mencatat 171 versi migrasi yang sama dengan source branch ini, termasuk `20270409000000_rbac_role_module_ceiling`. Definisi `private.has_module_access(TEXT)` pada staging cocok dengan fungsi pada source. Ini memverifikasi migrasi/helper, bukan UAT aplikasi lintas-role.
- Ledger metadata PTSAS Production memiliki 100 entri sampai `20270316000000_communication_ops_runtime`; source branch ini memiliki 171 migrasi dan Production belum memuat `20270409000000`. Jangan menerapkan migrasi RBAC secara terpisah sebelum urutan/DDL Production direkonsiliasi. Production tidak diubah.

## Status verifikasi

- `npm run test:rbac-permissions` dan `npm run lint` lulus pada source lokal.
- CI run #2821 lulus 3/3 job pada code head `8a02cff`: instalasi NPM, build frontend/Firebase bundle guard, serta migrasi, API auth/tenant, dan pgTAP. Run ini mencakup ulang suite API HTTP Storage setelah fixture rate-limit diperbaiki.
- Tes API lokal belum dijalankan karena Docker tidak tersedia pada workspace. Padanan API dan database dijalankan pada CI dengan Supabase lokal terisolasi.
- Pemeriksaan role-helper VQE yang dilakukan sebelum perubahan branch ini pernah sesuai untuk Admin, Ustadz, dan Santri. Namun UAT visual lintas-role pada commit PR terbaru—termasuk override per akun, pembatasan field, akses langsung ke tab, dan penolakan API—belum selesai.
- Migrasi RBAC role ceiling telah tercatat pada VQE dan helper database staging cocok dengan source. Ledger Production PTSAS masih tertinggal 71 versi dibanding source branch ini; migrasi Production ditahan sampai tim menyelesaikan rekonsiliasi urutan dan DDL.

## Verifikasi lanjutan

1. UAT dengan akun Admin, Ustadz, Santri, dan Wali: pastikan tab salah-role tidak muncul, URL/tab lama tidak membuka konten, dan API menolak request langsung.
2. Tim backend merekonsiliasi urutan migrasi serta DDL PTSAS Production (100/171 versi) sebelum cutover; jangan menerapkan migrasi RBAC secara terisolasi.
3. Lanjutkan audit terstruktur untuk modul yang belum tercakup sebelum menyatakan seluruh produk selesai.


## Pembaruan 29 November 2026 — head `5e88661`

- Form **Ubah Pengguna & Hak Akses Modul** menampilkan izin rinci per pengguna pada tingkat tab, tindakan, dan data. Pilihan diwariskan dari role, dapat dibatasi per akun untuk izin yang tersedia, dan tetap berada di bawah batas tertinggi role serta modul.
- Preview PR #320 pada commit aplikasi `b0ae148` diperiksa secara visual melalui akun Admin UAT. Editor akun Ustadz menampilkan izin Tahfidz yang terpisah untuk tab (termasuk Ringkasan, Riwayat, Target, Talaqqi, Munaqasyah, Penilaian Antar-Santri, Al-Qur’an, Pencapaian, dan Halaqah), tindakan, serta data. Dialog ditutup tanpa menyimpan perubahan.
- Registri saat ini menyediakan **141 izin rinci untuk 8 modul**: Tahfidz, LMS, Akademik, Komunikasi, Asrama, Keuangan, Perpustakaan, dan CBT. Modul lain masih hanya dapat diatur pada tingkat modul sampai setiap tab/tindakan/data mendapat pemeriksaan API yang setara. Jangan menambahkan pilihan UI yang belum ditegakkan pada server.
- CI GitHub lulus seluruh **3 dari 3 job** pada head `5e88661a75a85978fd81d6502c3c54804d6d7179`: pemasangan NPM untuk lingkungan pelanggan; build frontend dan pemeriksaan Firebase runtime; serta replay migrasi, autentikasi API, isolasi tenant, pgTAP, Storage, dan backup/restore lokal terisolasi.
- CI tersebut menggunakan Supabase lokal terisolasi. UAT visual login dan manipulasi izin langsung lintas-role (Admin, Ustadz, Santri, Wali) belum lengkap; pemeriksaan ini bukan bukti keamanan Production.
- Ledger PTSAS Production tetap **100/171** versi source menurut rekonsiliasi baca-saja sebelumnya. Tidak ada migrasi Production atau perubahan akun/data yang dilakukan pada pembaruan ini. Rekonsiliasi DDL dan urutan Production tetap menjadi prasyarat terpisah sebelum migrasi Production.


## Pembaruan 29 November 2026 — izin per akun pada SDM

- Menambahkan 22 pilihan izin tab, tindakan, dan data HRIS. Jumlah registri yang dapat diatur per akun menjadi **163 izin pada 9 modul**.
- Tab SDM difilter berdasarkan izin akun dan ketersediaan penjadwalan shift. Direktori, kehadiran, cuti, jadwal, referensi jabatan, dan bidang kontak/catatan cuti memiliki batas yang terpisah. Label izin di editor ditampilkan dalam Bahasa Indonesia.
- API SDM menerapkan pemeriksaan yang sama pada endpoint baca dan tulis; respons snapshot menyaring pegawai, kehadiran, cuti, kontak, referensi jabatan, dan catatan alasan sebelum dikirim ke browser. API katalog jabatan juga memeriksa izin rinci.
- Opsi ini tetap tunduk pada batas role dan tenant. HRIS tetap hanya untuk Admin/SuperAdmin karena API saat ini mengelola direktori serta data pegawai tenant. Ustadz tidak otomatis mendapat akses HRIS. Alur mandiri Ustadz—misalnya melihat kehadiran atau mengajukan cuti milik sendiri—memerlukan endpoint dan aturan relasi yang berbeda sebelum dapat ditambahkan dengan aman.
- Pilihan payroll/kinerja/rekrutmen mengatur tab turunan yang ada sekarang; pilihan tersebut tidak menambahkan proses penggajian, sasaran kerja, atau rekrutmen yang belum disediakan API.
- Tidak diperlukan perubahan skema; pilihan disimpan pada JSON izin akun yang ada. Pemeriksaan lokal belum dijalankan pada head PR terbaru. Tunggu CI pada commit baru, lalu UAT override Admin dan percobaan request API langsung di VQE.
- Production tidak diubah. Jangan menyalin perubahan ke Production sebelum DDL dan urutan migrasi Production direkonsiliasi.

## Pembaruan 29 November 2026 — editor izin mengikuti hierarki tab

- Editor **Ubah Pengguna & Hak Akses Modul** kini menyusun opsi sebagai **modul → tab → tindakan/data**, agar Admin dapat membedakan kebutuhan akun pegawai atau Ustadz yang memiliki role sama.
- Izin tindakan dan data ditampilkan di bawah tab induknya. Jika satu tindakan berlaku pada beberapa tab, kontrolnya muncul pada tiap tab terkait dan memakai pilihan akun yang sama.
- Akses turunan dihitung efektif bersama izin tab dan modul. Menonaktifkan tab atau modul menutup seluruh tindakan/data turunannya pada UI dan pada helper izin yang dipakai route server; pilihan rinci yang tersimpan tidak dapat membuka kembali parent yang ditolak.
- Daftar pilihan rinci hanya memuat izin dengan kebijakan role dan penjagaan/proyeksi backend yang sudah terdaftar. Cakupan saat ini **163 pilihan pada 9 modul**; 17 modul lainnya belum mendapat centang fitur per akun dan tetap mengikuti izin role/modul yang tersedia. Perluasannya harus diawali inventaris tab/tindakan/data dan pemeriksaan server untuk tiap area.
- Penyimpanan tetap menggunakan `profiles.module_permissions`; perubahan ini tidak menambah skema atau migration database.
- Pemeriksaan otomatis belum dijalankan pada perubahan lokal ini. CI PR dan UAT simpan–muat ulang serta penolakan API untuk override per akun masih harus diselesaikan sebelum perubahan dianggap terverifikasi.

## Pembaruan 29 November 2026 — izin per akun pada Kesehatan dan UKS

- Menambahkan **16 pilihan izin rinci UKS**: lima tab, enam tindakan, dan lima kelompok data. Katalog kini menyediakan **179 pilihan pada 10 modul**.
- Pilihan UKS tetap tunduk pada batas peran Admin/SuperAdmin karena API UKS saat ini hanya mengizinkan peran tersebut. Admin dapat membatasi tab, pengelolaan kunjungan/rekam medis/obat, ekspor, katalog obat, identitas santri, rincian kunjungan, data medis, inventaris, dan mutasi stok secara terpisah untuk tiap akun.
- Endpoint UKS memeriksa izin tindakan/data sebelum menulis. Snapshot server hanya mengambil kelompok data yang diizinkan dan menghapus identitas santri dari respons bila izin identitas ditolak. Pilihan izin UKS tidak menambah akses ke modul atau peran lain.
- Tidak ada perubahan skema database atau migrasi; pilihan tetap disimpan pada `profiles.module_permissions`. Tidak ada perubahan Production.
- `npm run test:rbac-permissions`, `npm run lint`, `git diff --check`, dan `npm run build` lulus pada perubahan lokal ini. Pengujian API UKS baru ditambahkan ke suite integrasi, tetapi belum dijalankan lokal; validasi request API langsung dan UAT simpan–baca masih perlu CI/preview.
- Ini belum menyelesaikan seluruh kebutuhan kustomisasi: dari 26 modul aplikasi, **10 modul** kini memiliki katalog izin per akun tingkat tab/tindakan/data. Modul lain masih mengikuti batas modul/role dan perlu inventaris serta penjagaan backend sebelum kontrol rinci ditawarkan.

## Pembaruan 29 November 2026 — izin per akun PPDB

- Menambahkan **21 pilihan izin PPDB**: satu tab, sebelas tindakan, dan sembilan kelompok data. Katalog kini menyediakan **200 pilihan pada 11 modul**.
- PPDB tetap mengikuti batas Admin/SuperAdmin. Akun Admin dapat diberi akses berbeda untuk membuat/mengimpor pendaftar, mengubah tahap, menilai ujian/wawancara/Al-Qur’an, mengelola catatan, mengakses lampiran, menerbitkan tagihan, dan mendaftarkan calon menjadi santri.
- Kelompok data dipisahkan untuk identitas/asal sekolah, kontak, tahap/jadwal seleksi, nilai, penilaian agama, catatan internal, status berkas, tagihan, dan status onboarding. API menyaring kelompok yang ditolak sebelum respons dikirim; pencarian identitas dinonaktifkan jika hak direktori dicabut.
- Tindakan yang mengubah atau membuka data calon mensyaratkan hak direktori calon di samping izin tindakan/bidang terkait. Perubahan tahap memerlukan izin baca tahap seleksi. Pembatasan server berlaku untuk API langsung, tidak hanya tombol.
- Saat hak direktori atau tahap tidak diberikan, pencarian identitas dan filter tahap ditolak pada API; identitas dan jenis kelamin disamarkan sebelum daftar dikirim ke browser. Impor satu baris tetap dibedakan dari penambahan manual melalui penanda operasi yang diperiksa server.
- Registrasi PPDB publik tetap terpisah dari hak Admin dan tidak diubah oleh izin per akun. Tidak ada perubahan skema/migrasi dan tidak ada perubahan Production.
- `npm run lint`, `npm run build`, dan `git diff --check` lulus pada source lokal ini. Build masih menampilkan peringatan ukuran chunk besar yang sudah ada.
- Suite RBAC/API otomatis dan UAT Admin dengan beberapa kombinasi izin belum dijalankan. CI/preview perlu memastikan penolakan request langsung serta simpan–muat ulang pengaturan akun.

## Pembaruan 29 November 2026 — izin per akun Koperasi, Sarana Umum, dan Dokumen Digital

- Branch `codex/rbac-user-feature-hierarchy-20261129` menambahkan 33 izin rinci Koperasi, 12 izin Sarana Umum (aset/inventaris), dan 13 izin Dokumen Digital. Registry source kini berisi **259 izin pada 14 modul**; angka ini menghitung pilihan yang terdaftar, bukan persentase fungsi produk yang sudah selesai.
- Koperasi kini memisahkan tab Kasir, Inventaris, Pemasok, Analitik, Dompet, Pantauan Wali, Petugas, dan Transaksi. Proyeksi server menyaring saldo, harga pokok/jual, identitas wali/santri, pembelanjaan, rincian transaksi, buku dompet, dan direktori petugas sesuai izin akun. Operasi penjualan, pengelolaan produk/pemasok, stok, serta dompet juga memeriksa tindakan yang terkait.
- Sarana Umum memisahkan tab fasilitas dan inventaris, tindakan pengelolaan/opname/pelepasan aset serta mutasi/pengarsipan stok, dan bidang nilai aset, penanggung jawab, biaya stok, serta riwayat mutasi. Snapshot server hanya mengirim bidang yang diizinkan.
- Dokumen Digital memisahkan enam tab, empat tindakan, dan tiga kelompok data. Endpoint daftar, pembuatan, perubahan status, unggah/finalisasi lampiran, dan tautan unduh menolak izin yang dicabut. Proyeksi daftar dan kolom pencarian hanya memuat pengirim/penerima, ringkasan, serta metadata lampiran bila diizinkan. Tab OCR juga mensyaratkan izin metadata lampiran.
- Pilihan per pengguna memakai `profiles.module_permissions` yang sudah ada; tidak ada perubahan schema atau migrasi. Batas role, modul, tenant, dan validasi izin tersimpan tetap berlaku. Hak Dokumen Digital saat ini hanya tersedia bagi Admin/SuperAdmin sesuai kemampuan route yang ada; Ustadz tidak dinaikkan aksesnya.
- Model role aplikasi saat ini belum memiliki role `Pegawai`. Perbedaan akses antar pegawai hanya dapat diatur dalam baseline role yang memang tersedia; menambahkan role Pegawai memerlukan penyelarasan identitas, kebijakan aplikasi, izin database, dan alur API sebelum dapat ditugaskan.
- `npm run lint`, `npm run build`, dan `git diff --check` lulus pada worktree lokal. Build masih mengeluarkan peringatan dari dependensi Zod dan peringatan ukuran chunk besar. Suite tes, CI head baru, UAT simpan–muat ulang override, serta percobaan request API langsung belum dijalankan pada perubahan ini.
- Perubahan masih lokal pada branch di atas. Belum dipush, digabung, atau diterapkan ke VQE/PTSAS Production. Sebelum dipakai, jalankan CI dan UAT staging untuk membuktikan pilihan hak tersimpan, tercermin setelah login ulang, dan benar-benar ditolak pada permintaan API yang tidak diizinkan.

## Pembaruan 29 November 2026 — izin per akun Data Induk

- Menambahkan **23 izin Data Induk** yang dapat diatur per akun: sembilan tab/area (Data Entitas, Santri, Struktur, Gedung, Kamar, Kelas, Peta Struktur, Aturan Penomoran, dan Jejak Audit), sembilan tindakan, serta lima kelompok data Santri. Katalog source kini berisi **282 pilihan izin pada 15 modul**; angka ini menghitung kontrol yang dapat diatur, bukan persentase fitur ERP yang selesai.
- Tab, tombol tambah/impor/ekspor, penomoran, audit, referensi, dan aksi ubah/arsip mengikuti izin akun. Perubahan ini mempertahankan batas role Admin/SuperAdmin yang sudah ada; akses tidak ditambahkan ke role Ustadz atau Santri.
- Route tenant Data Induk memeriksa tab dan tindakan di server. Daftar struktur hanya mengembalikan kategori yang diizinkan; tab pengelolaan Santri atau Peta Struktur dapat membaca pilihan relasi struktur yang diperlukan. Respons daftar, detail, dan ekspor Santri menyaring NIS/NIK/NISN, kontak, biodata pribadi, dan kesehatan sesuai izin. Ekspor data sensitif memerlukan izin identitas dan kontak.
- Aksi ubah data Santri mensyaratkan semua kelompok data yang dibutuhkan formulir agar isian yang disembunyikan tidak tertimpa. Ini menjaga integritas saat edit; kontrol tulis per-kelompok untuk form tersebut belum disediakan.
- Tidak ada perubahan skema atau migrasi. `npm run test:rbac-permissions`, tes paginasi dan transfer/impor Data Induk, `npm run lint`, `npm run build`, serta `git diff --check` lulus setelah pembatasan route dan proyeksi respons. Build menampilkan peringatan komentar anotasi Zod dan ukuran chunk besar yang tidak menghentikan build.
- Perubahan tetap lokal pada branch `codex/rbac-user-feature-hierarchy-20261129`; belum dipush, digabung, atau diterapkan ke VQE/PTSAS. UAT UI dan verifikasi langsung atas pengaturan simpan–muat ulang serta penolakan API untuk kombinasi izin masih diperlukan sebelum dianggap siap Production.

## Audit lengkap modul — 29 November 2026

Pemeriksaan berikut membaca registry izin, halaman, helper proyeksi/API, dan guard route pada worktree branch `codex/rbac-user-feature-hierarchy-20261129` (base commit `fd94988`, dengan perubahan lokal yang belum di-commit). Ini adalah audit source statis; bukan UAT lengkap pada seluruh role/tenant atau pemeriksaan database live.

### Cakupan registry dan kontrak izin

- `ALL_MODULE_LIST` dan `ALL_SYSTEM_MODULE_IDS` berisi 26 modul. Sebanyak **25 modul tenant** memiliki 430 kebijakan izin rinci: tab, tindakan, dan kelompok data. `settings` sengaja tidak memiliki izin rinci akun karena merupakan kewenangan platform lintas-tenant untuk SuperAdmin.
- Seluruh 430 ID kebijakan juga ada di `USER_OVERRIDABLE_ROLE_PERMISSION_IDS` (430/430; tidak ada ID ekstra atau tertinggal). Editor hanya menawarkan izin yang termasuk baseline role dan modul, serta memenuhi izin induknya.
- `isRolePermissionAllowed`, validasi override, parent/child policy, dan batas kewenangan pemberi izin ada di `src/rbac.ts`. Pilihan per pengguna disimpan dalam `profiles.module_permissions`; baseline role tetap menjadi batas maksimum. Sistem belum memiliki role `Pegawai` terpisah atau template izin role yang bisa dikonfigurasi per pesantren.
- Pemindaian statis atas frontend/server menemukan **0 ID tindakan/data yang dipakai tetapi belum terdaftar**. Sebanyak 39 ID tab dibentuk dari daftar tab/view dan string dinamis, sehingga tidak muncul sebagai literal penuh dalam pencarian statis; rute/helper menggunakan pola pembentukan ID yang sama dan tes policy menguji parent/role ceiling.
- Hak “field” saat ini adalah kelompok data yang diproyeksikan/difilter sebelum dikirim ke browser, bukan izin kolom database individual atau izin ubah per-kolom. RLS, scope tenant/relasi, autentikasi route, dan validasi bisnis tetap lapisan terpisah.

### Matriks izin per modul

Kolom “izin” menunjukkan jumlah kontrol tab/tindakan/kelompok data yang tersedia pada role yang memenuhi baseline; angka bukan jumlah fitur operasional yang telah diuji.

| Modul | Izin tab / tindakan / data | Bukti source utama | Batas audit |
| --- | ---: | --- | --- |
| Ringkasan | 1 / 0 / 4 (5) | `src/server/dashboardPermissions.ts`, `/api/dashboard/snapshot` di `server.ts`, `src/pages/SupabaseDashboardOverview.tsx` | Hanya agregat yang diizinkan; ini bukan akses ke baris transaksi. |
| Analisis Operasional | 5 / 0 / 3 (8) | `dashboardPermissions.ts`, tampilan intelligence di `SupabaseDashboardOverview.tsx`, route dokumen untuk pencarian pengetahuan | Metrik, leaderboard Tahfidz, dan pencarian dokumen punya izin terpisah; sumber dokumen tetap tunduk pada hak Dokumen Digital. |
| Manajemen Multi-Unit | 5 / 3 / 10 (18) | `src/server/enterprisePermissions.ts`, route `/api/enterprise/*`, `src/pages/SupabaseEnterpriseUnitsManager.tsx` | Ringkasan, direktori, lokasi, audit, pemetaan Master Data/Keuangan, serta nilai uang disaring terpisah. |
| Keuangan & Anggaran (ERP) | 7 / 4 / 7 (18) | `src/server/financeBudgetPermissions.ts`, route `/api/erp/budget/*` dan `/api/enterprise/finance/*`, `SupabaseFinanceBudgetManager.tsx` | RKAT/aktual/Buku Besar/Tagihan/Pengeluaran memakai proyeksi berbeda; bukan bukti GL double-entry. |
| Tahfidz | 10 / 10 / 3 (23) | `src/server/supabaseTahfidz.ts`, route Tahfidz pada `server.ts`, `src/pages/TahfidzManager.tsx` | Role, halaqah/relasi santri, catatan internal, target, leaderboard, dan setoran dikontrol terpisah. Audio AI dan pengingat belum merupakan kemampuan Supabase yang terverifikasi. |
| LMS | 8 / 10 / 6 (24) | `src/server/lmsPermissions.ts`, route `/api/lms/*`, `src/pages/SupabaseLMSManager.tsx` | Roster/pengumpulan dan catatan peserta dibatasi; role peserta, pengajar, dan Admin berbeda. |
| Akademik Formal | 8 / 6 / 2 (16) | `src/server/academicPermissions.ts`, route `/api/academic/*`, `SupabaseAcademicManager.tsx` dan portal akademik | Tab operasional dan portal Santri/Wali terpisah; akses pengajar mengikuti penugasan. |
| Keuangan & Tagihan | 3 / 7 / 5 (15) | `src/server/supabaseFinance.ts`, route `/api/finance/*`, `src/server/financeProofStorage.ts` | Tagihan, pengeluaran, buku besar, bukti, ringkasan, dan role wali memerlukan guard terpisah. Ekspor/ringkasan UI bukan batas API tambahan. |
| Perpustakaan | 4 / 3 / 3 (10) | `src/server/supabaseLibrary.ts`, route `/api/library/*`, `SupabaseLibraryManager.tsx` | Sirkulasi Santri dibatasi ke record tertaut; Storage digital dan staf berbeda. |
| Komunikasi | 4 / 7 / 6 (17) | Route pengumuman/helpdesk/pesan di `server.ts`, `src/server/communicationAnnouncements.ts`, `communicationOps.ts` | Templat, penerbitan, statistik, perizinan, dan bantuan mengikuti hak modul serta relasi pemilik. |
| Asrama | 6 / 10 / 4 (20) | `src/server/supabaseBoarding*.ts`, `src/server/boardingUnitScope.ts`, route `/api/boarding/*` di `server.ts` | Penempatan/penugasan Admin; akses Ustadz mengikuti lokasi tugas; Santri/Wali dibatasi pada relasi sendiri. |
| Kesehatan & UKS | 5 / 6 / 5 (16) | route `/api/healthcare/*` dan `requireHealthcarePermission` di `server.ts`, `src/server/supabaseHealthcare.ts`, `SupabaseHealthcareManager.tsx` | Identitas, catatan medis, kunjungan, obat, inventaris, dan mutasi dibatasi terpisah; role runtime saat ini staf/Admin. |
| PPDB | 1 / 11 / 9 (21) | `src/server/ppdbPermissions.ts`, `requirePpdbPermission` di `server.ts`, `src/server/supabasePpdb.ts` | Identitas, kontak, tahap, nilai, asesmen agama, catatan, berkas, tagihan, dan onboarding disaring; PPDB publik adalah alur terpisah. |
| Data Induk | 9 / 9 / 5 (23) | `src/server/masterDataPermissions.ts`, route `/api/master-data/*` di `server.ts`, `src/pages/MasterDataManager.tsx` | Relasi tab struktur/santri diperiksa; edit Santri memerlukan semua kelompok data formulir supaya data tersembunyi tidak tertimpa. |
| Dokumen Digital | 6 / 4 / 3 (13) | `src/server/documentPermissions.ts`, route `/api/documents*` di `server.ts`, `src/server/supabaseDocuments.ts`, `SupabaseDocumentManager.tsx` | Metadata/pengirim/penerima, lampiran, OCR, unduh, dan status punya izin terpisah; OCR otomatis/tanda tangan belum terverifikasi. |
| SDM / HRIS | 9 / 6 / 7 (22) | `src/lib/hrisPermissions.ts`, route `/api/hris/*` di `server.ts`, `src/server/supabaseHris.ts`, `SupabaseHrisManager.tsx` | Profil, kontak, absensi, cuti, alasan, shift, dan jabatan dipisahkan; runtime saat ini tidak menyediakan role Pegawai mandiri. |
| Sarana Umum / Aset | 2 / 6 / 4 (12) | `src/server/generalAffairsPermissions.ts`, route `/api/ga/*`, `src/server/supabaseGeneralAffairs.ts`, `SupabaseGeneralAffairsAssets.tsx` | Aset, inventaris, nilai, penanggung jawab, biaya, dan mutasi diuji melalui projection; submodul fasilitas lain dapat memiliki flag/API tersendiri. |
| CBT | 10 / 7 / 4 (21) | Guard `/api/cbt/*` di `server.ts`, `src/server/supabaseCbt.ts`, `SupabaseCBTManager.tsx` | Kunci jawaban/penjelasan, roster, hasil, dan tindakan peserta ditutup terpisah. `cbt.tab.import` hanya menunjuk jalur impor legacy yang route-nya mengembalikan HTTP 410; jangan dianggap fitur aktif. |
| Koperasi & Kantin | 8 / 12 / 13 (33) | `src/server/cooperativePermissions.ts`, route `/api/cooperative/*`, `src/server/supabaseCooperative.ts` | Harga, saldo/dompet, pemasok, wali/santri, transaksi, staf, dan pergerakan stok difilter; role peserta tidak disamakan dengan staf. |
| Laundry | 6 / 4 / 4 (14) | `src/server/laundryPermissions.ts`, route `/api/laundry/*`, `src/server/supabaseLaundry.ts` | Pesanan, status, pengaturan, dan data pemesan terpisah; validasi tenant/role tetap berada di route/API. |
| Alumni | 4 / 4 / 7 (15) | `src/server/alumniPermissions.ts`, route `/api/alumni/*`, `src/server/supabaseAlumni.ts` | Direktori, kontak, tracer, komunitas, dan data persetujuan diproyeksikan; kegiatan/API tertentu mempunyai gerbang runtime masing-masing. |
| Manajemen Pengguna | 1 / 6 / 10 (17) | `src/server/userManagementPermissions.ts`, endpoint pengguna di `server.ts`, `src/pages/UserManagementView.tsx` | Admin hanya mengelola akses dalam wewenang tenant/role yang dimiliki; akun, role, kontak, status, tautan Santri/Wali, keamanan, dan akses modul dibatasi. |
| Donasi & Wakaf | 5 / 5 / 7 (17) | `src/server/donationPermissions.ts`, route `/api/donation/*`, `src/server/supabaseDonation.ts` | Identitas/kontak donatur, transaksi, catatan, bukti, dan aset wakaf dipisahkan; kontrol baca tidak memberi hak transaksi. |
| Relasi Wali & Donatur (CRM) | 4 / 4 / 7 (15) | `src/server/crmPermissions.ts`, route `/api/crm/*`, `src/server/supabaseCrm.ts` | Identitas, saluran kontak, persetujuan pemasaran, riwayat, metrik, audiens, dan pengiriman pesan mempunyai batas sendiri. |
| Marketplace | 4 / 4 / 9 (17) | `src/server/marketplacePermissions.ts`, route `/api/marketplace/*`, `src/server/supabaseMarketplace.ts` | Katalog/harga/stok, identitas/nilai/item/status pesanan, gerakan stok, dan analitik diproyeksikan sesuai izin. |
| Pengaturan platform | 0 (SuperAdmin saja) | `PLATFORM_ONLY_MODULES`, `ROLE_MODULES`, `isModuleAccessible` di `src/rbac.ts`; `SettingsManager.tsx` | Sengaja tidak bisa diberikan ke akun tenant melalui editor hak rinci. |

### Hasil audit, gap, dan gerbang yang tersisa

- **Audit source statis atas seluruh 26 modul selesai untuk registry tab/tindakan/kelompok data.** Untuk modul-modul dengan perizinan rinci, route baca/tulis dan proyeksi yang ditemukan memakai role, izin modul, serta izin turunan; tes lokal menguji batas role/parent dan beberapa projection secara langsung.
- **Ini bukan pernyataan seluruh modul lulus UAT.** Belum ada pengujian setiap 430 kombinasi izin melalui UI dan request API, tiap role, tiap tenant, dan seluruh jalur baca/tulis. Belum ada bukti live Production untuk kontrol tersebut. RLS, storage, autentikasi, serta scope row tenant masih harus diverifikasi per jalur.
- Beberapa kontrol bernama aksi—misalnya ekspor laporan/ledger atau notifikasi—mengendalikan tombol/fitur tampilan yang membaca data yang sudah dilindungi endpoint, bukan endpoint keamanan terpisah. Audio AI Tahfidz hanya ada di jalur legacy; pengingat Supabase ditampilkan sebagai belum tersedia. Kontrol tersebut tidak boleh dilaporkan sebagai backend action aktif.
- Jalur impor arsip lama tetap fail-closed/nonaktif secara default. Beberapa endpoint legacy mengembalikan HTTP 410; khusus tab impor CBT, jangan nyalakan jalur/flag tersebut sebelum kontrak layar, izin, endpoint, dan uji cocok.
- Field berarti kelompok data UI/API, bukan kontrol per kolom database. Customisasi antarpegawai dibatasi role saat ini karena belum ada role Pegawai; editor juga belum menyediakan template role tenant.
- Status perubahan worktree: 430 policy dan helper/projection di branch ini belum dipush/merge. Validasi yang dijalankan pada 29 November: `npm run lint`, `npm run test:rbac-permissions`, `npm run build`, dan `git diff --check` lulus. Build mencatat peringatan chunk PDF besar dan anotasi komentar Zod yang diabaikan Rollup; tidak menghentikan build. CI terbaru belum berjalan pada head kandidat ini; UAT visual lintas-role/tenant belum dilakukan. PTSAS Production tidak diubah.

Temuan yang perlu dipertahankan untuk kelanjutan pekerjaan adalah: RBAC granular tercatat pada source untuk 25 modul tenant, tetapi verifikasi lintas role/tenant dan jalur yang hanya berupa kontrol UI tetap menjadi pekerjaan validasi terpisah. Assessment Finance & Accounting V1.1 sudah disusun terpisah dalam mode baca-saja; implementasi akuntansi belum dimulai dan tetap menunggu peninjauan/keputusan. Perubahan atau penggabungan RBAC ke source utama memerlukan CI pada head yang sama dan UAT staging saat pemilik kembali siap mengoperasikan browser.

### Validasi lokal lanjutan — 29 November 2026

- `npm run test:rbac-permissions` lulus: role ceiling, izin tab/tindakan/kelompok data, batas pemberian izin, dan katalog Bahasa Indonesia.
- Validasi konfigurasi izin akun kini juga menolak kombinasi tersimpan yang mengaktifkan tindakan saat satu-satunya tab induknya dinonaktifkan; tes regresi mencakup kombinasi ditolak dan kombinasi valid.
- `npm run test:api-route-auth-policy` lulus: 232 route privat mewajibkan autentikasi; 9 route publik eksplisit dan 3 route deny-only masuk allowlist.
- `npm run test:supabase-runtime-no-firebase` lulus: 191 modul pada graph runtime `src/main.tsx` dan `server.ts` tidak memuat paket Firebase; 26 route Supabase, 26 route migrasi lama tertutup, dan kebijakan persistensi browser lulus.
- `npm run build` lulus. Build tetap memperingatkan ukuran chunk PDF (`react-pdf` sekitar 1,46 MB) serta anotasi komentar Zod yang diabaikan Rollup; kedua peringatan tidak menghentikan build.
- `npm run lint` (`tsc --noEmit`) dan `git diff --check` lulus setelah tambahan validator dan tes regresi.
- `npm run test:api:auth-tenant` belum dapat menjalankan integrasi: berhenti sebelum test dimulai dengan `spawnSync supabase ENOENT`. Supabase CLI tidak tersedia pada PATH workspace. Ini bukan hasil gagal pada aturan aplikasi; autentikasi, RLS, query tenant, dan penulisan fixture tetap belum teruji di runtime lokal.
- GitHub PR #320 masih **Open/Draft**. CI run `46232847358` lulus pada head remote `0edaa4b6fe44204f0d0d916be3e158b39b254e61` (3/3 job: frontend/Firebase guard, migrasi/API/pgTAP, dan instalasi NPM). Head tersebut bukan kandidat worktree saat ini (`fd949888cbb98f93c6faea1cb01f875bc9f172b0`), dan perubahan lokal belum di-commit/push; CI lama tidak membuktikan perubahan lokal lulus.
- Tidak ada file database yang diterapkan, akun/data staging yang diubah, atau tindakan ke Production. CI pada head kandidat dan UAT simpan–muat ulang lintas-role tetap belum dibuktikan.

### Hardening proyeksi kelompok data Santri — 30 November 2026

- Peninjauan backend menemukan bahwa proyeksi izin sebelumnya hanya membuang bidang sensitif di objek teratas. Nilai bertingkat di `students.details` seperti `contact.phone`, `identity.nationalId`, atau `health.diagnosis` dapat tetap ikut pada respons meskipun izin kelompoknya dicabut.
- `src/server/masterDataPermissions.ts` kini menyaring kelompok identitas, kontak, biodata, dan kesehatan secara rekursif pada objek dan array, termasuk wadah umum seperti `contact`, `parent`, `identity`, dan `medicalProfile`. Nilai non-sensitif di objek yang sama tetap dipertahankan. Skrip RBAC menambahkan fixture penolakan bertingkat dan kontrol ketika hak diberikan.
- CSV impor Santri menerima `gender`, tetapi aksi impor sebelumnya hanya mensyaratkan kelompok identitas dan kontak. Kebijakan `master-data.action.import-students` sekarang juga mensyaratkan `master-data.field.student-personal-details`, sehingga override yang menolak kelompok biodata sekaligus menolak impor tersebut di UI dan pemeriksaan server.
- `npm run test:rbac-permissions`, `npm run lint` (`tsc --noEmit`), dan `npm run build` lulus pada worktree lokal setelah perubahan. Build masih menampilkan peringatan chunk PDF besar dan anotasi komentar Zod. Tidak ada skema, migrasi, database, feature flag, staging, atau Production yang diubah.
- `students.details` masih disimpan dengan kontrak JSON bertipe longgar, tetapi proyeksi respons yang dibatasi kini membuang properti tidak dikenal secara rekursif jika salah satu kelompok field ditolak—termasuk properti bebas di dalam wadah kontak/kesehatan yang kelompok induknya diizinkan. Kunci yang sudah terdaftar dipetakan ke grupnya sendiri sehingga grup sensitif yang izinnya aktif tetap bisa dibaca. Jika seluruh empat izin grup aktif, nilai tambahan tetap dipertahankan untuk kompatibilitas; karena itu izin ini adalah proyeksi kelompok data API, bukan kontrol kolom DB atau penyaringan makna isi string pada tiap kolom.
- Perubahan lokal tetap belum di-commit/push dan belum mendapat CI atau UAT staging pada head yang sama.

### Eksekusi ulang suite izin lokal — 30 November 2026

- Dari 83 skrip paket, 72 skrip offline dijalankan pada worktree ini: 71 lulus. `test:trusted-proxy-hops` berhenti sebelum assertion karena workspace menolak koneksi loopback dengan `EACCES`.
- Sebelas skrip integrasi Supabase/HTTP tidak dijalankan karena membutuhkan stack Supabase lokal, Docker, atau loopback yang diizinkan; lihat daftar lengkap di [commercial readiness](COMMERCIAL_READINESS.md). Karena itu, hasil ini bukan bukti UAT seluruh permission API maupun isolasi live.
- Pemeriksaan `test:rbac-permissions`, TypeScript, runtime graph Firebase, production dependency, dan build juga lulus pada worktree saat ini. Tidak ada database, flag, atau deployment yang diubah; perubahan worktree belum di-commit/push dan CI pada SHA worktree yang sama belum tersedia.

### UAT simpan-baca RBAC di preview VQE — 30 November 2026

- Pada preview PR #320, Admin UAT membuka editor izin akun Santri sintetis yang tertaut ke fixture Santri. Izin tab Tahfidz **Al-Qur'an** diubah sementara menjadi dibatasi, lalu disimpan.
- Aplikasi menampilkan konfirmasi sukses. Setelah editor dibuka ulang, status tab tetap dibatasi dan jumlah efektif Tahfidz berubah dari 10/10 menjadi 9/10. Ini membuktikan alur simpan-baca override di UI preview untuk satu izin tab.
- Untuk menghindari meninggalkan perubahan uji, override dihapus melalui **Kembalikan ke bawaan peran**, disimpan, dan aplikasi kembali mengonfirmasi sukses. Akun Santri sintetis kembali mengikuti bawaan role; modul yang sudah aktif tidak diubah.
- Pengujian ini tidak memeriksa penolakan HTTP API langsung, login sebagai Santri setelah perubahan, matriks lintas-role/tenant, maupun seluruh izin. Itu tetap memerlukan pengujian integrasi/API dan UAT tambahan. Tidak ada perubahan Production atau migrasi.
- Pada kandidat lokal, `npm run test:rbac-permissions`, `test:api-route-auth-policy`, `test:supabase-runtime-no-firebase`, `test:hris-job-title-catalog`, `test:document-list-filters`, `test:user-messages`, `test:user-messages:security`, `test:ui-copy`, `test:customer-deployment-flags`, `test:auth-recovery-redirect`, `test:public-ppdb-validation`, `test:tahfidz-leaderboard`, `test:dashboard-cashflow`, `test:dashboard-finance-trend`, `test:ci-coverage`, `npm run lint`, `npm run build`, dan `git diff --check` lulus. `test:ui-copy` sempat menemukan ekspektasi lama pada kondisi disabled tombol HRIS; `scripts/test-ui-copy.mjs` telah diperbarui untuk menerima penjagaan `refreshingSnapshot` dan `loading`, lalu tes tersebut lulus.
- Integrasi lokal berbasis Supabase belum dijalankan karena `supabase` CLI dan `docker` tidak tersedia. CI untuk kandidat lokal juga belum berjalan; hasil CI PR #320 yang tercatat pada commit lain tidak membuktikan perubahan lokal ini.


## Revalidasi status source RBAC — 10 Desember 2026

Revalidasi pada head PR #320 `4173e77baa0f31a91a8edb948e00eb717b5f1a7c` menemukan bahwa beberapa bagian di atas adalah catatan bertanggal 29 November dan sudah tidak menggambarkan source terbaru:

- Role `Pegawai` kini ada di `UserRole` dan `ROLE_MODULES` (`src/rbac.ts`). Role ini mulai tanpa akses modul. Admin dapat memberi modul yang diizinkan oleh `ROLE_MODULE_ASSIGNMENT_CEILINGS`: HRIS, Koperasi, Laundry, dan Donasi/Wakaf. Kebijakan fitur Pegawai tetap eksplisit dan terbatas; ini bukan akses bawaan atau akses ke Finance/Pengaturan.
- Karena itu, kalimat lama “belum ada role Pegawai” dan angka cakupan saat 10/15 modul harus dibaca sebagai snapshot historis, bukan keadaan saat ini. Katalog izin tingkat tab/tindakan/kelompok data untuk 25 modul tenant tercatat terpisah dari jumlah fitur operasional yang sudah diuji. Pengaturan platform tetap SuperAdmin-only.
- Batas penting yang belum dibuktikan: jika HRIS diberikan ke Pegawai, `GET /api/hris/snapshot` mengambil snapshot seluruh tenant lalu memproyeksikan kelompok bidang sesuai izin (`server.ts`, `src/server/supabaseHris.ts`, `src/lib/hrisPermissions.ts`). Source yang diperiksa belum mengikat profil Auth ke satu baris pegawai dan belum membatasi daftar/absensi ke pegawai yang sedang login. Maka, jangan anggap izin HRIS Pegawai sebagai akses “data saya sendiri”; izinkan hanya kepada petugas yang memang berwenang melihat roster tenant sampai relasi dan scope baris tersebut dirancang serta diuji.
- Hasil ini merupakan audit source, bukan UAT. UAT pada head PR yang sama, penolakan request API setelah izin dicabut, dan simpan-baca HRIS untuk role Pegawai belum terbukti. PR #320 masih memerlukan gate UAT tersebut; Production tidak diubah.


### Audit scope data akun Pegawai lintas modul — 10 Desember 2026

Pemeriksaan statis dilakukan pada source head PR #320 `c00afce6a8ddfc0337c2ec020e656783406b16c3`. Ini melengkapi, bukan menggantikan, audit izin UI/API dan UAT staging.

- Registry source memiliki **433 izin role**; **430** dapat dipilih sebagai override per akun. Tiga izin Tahfidz (`assess-audio`, `comment-student`, `send-reminders`) tidak dapat dioverride karena belum memiliki workflow Supabase yang tersimpan. Tombol/dialog terkait dibatasi ke jalur legacy dan tidak tampil dalam mode Supabase. Ini bukan fitur Supabase yang hilang dari editor.
- Role `Pegawai` tidak mendapat akses bawaan. Modul yang dapat diberikan secara eksplisit adalah HRIS, Koperasi, Laundry, dan Donasi/Wakaf. Akses juga memerlukan izin fitur yang diizinkan kebijakan role. Pemeriksaan ini tidak menemukan pemberian akses default kepada Pegawai.
- Keempat snapshot dimuat memakai kredensial server dengan filter tenant dan kemudian diproyeksikan menurut izin tab/bidang:
  - HRIS: `listSupabaseHrisSnapshot(tenant)` memuat seluruh pegawai, kehadiran, dan cuti tenant; proyeksi membatasi kelompok bidang, tetapi belum membatasi baris ke pegawai yang sedang login. Bukti: `src/server/supabaseHris.ts`, `src/lib/hrisPermissions.ts`, `GET /api/hris/snapshot` pada `server.ts` (baris 4855–4863).
  - Koperasi: `getSupabaseCooperativeSnapshot(tenant)` memuat data tenant seperti produk, dompet, transaksi, serta relasi Wali–Santri. Proyeksi membatasi tab dan bidang sensitif, tetapi service tidak menerima ID pegawai/kasir atau daftar penugasannya sebagai filter baris. Bukti: `src/server/supabaseCooperative.ts`, `src/server/cooperativePermissions.ts`, `GET /api/cooperative/snapshot` pada `server.ts` (baris 2193–2203).
  - Laundry: snapshot memuat roster Santri aktif, kamar, pesanan tenant, kuota, dan pengaturan. Proyeksi membatasi status/tab dan kelompok bidang, tetapi belum memfilter pesanan berdasarkan petugas yang ditugaskan. Bukti: `src/server/supabaseLaundry.ts`, `src/server/laundryPermissions.ts`, `GET /api/laundry/snapshot` pada `server.ts` (baris 3149–3161).
  - Donasi/Wakaf: snapshot memuat campaign, donor, transaksi, dan aset wakaf tenant; proyeksi memisahkan identitas, kontak, nominal, catatan, dan bukti. Tidak terlihat filter baris berdasarkan petugas atau campaign yang ditugaskan. Bukti: `src/server/supabaseDonation.ts`, `src/server/donationPermissions.ts`, `GET /api/donation/snapshot` pada `server.ts` (baris 2397–2407).
- Endpoint yang diperiksa tetap memuat `requireAuth`, memuat profil aktor, memakai tenant aktor, dan memanggil proyeksi izin. Temuan ini **bukan** bukti bypass autentikasi, tenant, atau izin; temuan ini adalah batas semantik scope baris setelah akses modul/bidang memang diberikan.
- Karena role Pegawai dimulai tanpa akses, risiko bergantung pada keputusan Admin saat memberi modul dan data sensitif. Sebelum penggunaan umum, pemilik produk perlu memutuskan apakah petugas yang diberi akses memang boleh melihat seluruh data tenant dalam tugasnya atau hanya data yang ditugaskan kepadanya. Bila scope per individu/penugasan dibutuhkan, hubungan akun–pegawai/kasir/petugas dan pembatasannya harus ditegakkan pada API/RPC atau RLS; menyembunyikan tab/bidang saja tidak cukup.
- UAT simpan-baca dan penolakan API pada seluruh role Pegawai belum selesai. Ini audit source, bukan uji data live. Tidak ada data, akun, migrasi, flag, staging, atau Production yang diubah.

