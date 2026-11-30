# Matriks Cakupan UAT Role dan Akun

Tanggal pemeriksaan: 30 November 2026
Lingkungan: preview Hostinger PR #320 dan staging utama Hostinger, keduanya terhubung ke tenant VQE staging (hasil diberi label per lingkungan)
Production: tidak dibuka dan tidak diubah

## Pemeriksaan lanjutan tab Pencapaian Tahfidz — 30 November 2026

- Pemilik melaporkan tab **Pencapaian Tahfidz** tidak terlihat setelah masuk sebagai Ustadz sintetis `ustadz-uat-20261121@example.invalid` pada preview PR #320.
- Pembacaan terbatas pada profil sintetis VQE memastikan role `ustadz`, izin modul `tahfidz=true`, dan tidak adanya override `tahfidz.tab.badges`. Source PR memberi role Ustadz akses bawaan ke tab tersebut; override eksplisit `false` saja yang seharusnya menyembunyikannya.
- Aset `TahfidzManager` yang disajikan preview memiliki SHA-256 sama dengan hasil build lokal dari commit PR saat ini. Ini mengurangi kemungkinan preview memakai bundle lama, tetapi belum membuktikan sesi browser memuat profil yang sama.
- Komponen tab memakai pengguliran horizontal dan Pencapaian berada setelah tab Al-Qur’an. Karena pemeriksaan UI langsung berhenti sebelum keadaan halaman dapat diamati, laporan “tidak terlihat” belum dapat dibedakan antara tab tersembunyi oleh UI, tab di luar area yang terlihat, atau sesi/profil browser yang berbeda. **Gerbang UAT ini masih terbuka**; jangan menafsirkan laporan ini sebagai bukti deny override lulus.
- Tidak ada izin atau data staging yang diubah. Production tidak dibaca atau diubah.

## Pembaruan UAT Santri — 30 November 2026

Pembaruan ini menggantikan status “sesi login Santri tidak tampak” di bawah. Pemilik proyek masuk sebagai akun Santri sintetis `Santri UAT Akses 2026-11-28`; pemeriksaan dilakukan pada staging utama `lightgreen-jay-425688.hostingersite.com` dan preview PR #320 `modular-mistyrose-heron-40.hostingersite.com`, keduanya memakai VQE staging.

| Area | Hasil teramati |
| --- | --- |
| CBT | Ujian sintetis yang sudah selesai tampil pada akun Santri dengan status **Selesai**, nilai 100, dan **Lulus**. Tidak ada attempt/timer baru dibuat. |
| Tahfidz | Riwayat setoran sendiri memuat surat dan rentang ayat; katalog Al-Qur’an menampilkan 114 surat dan pemilih ayat yang dibatasi jumlah ayat surat. Target dan capaian menampilkan rekaman yang tertaut ke Santri. Pada PR #320, tab wali yang tidak sesuai peran tidak tampil. |
| Penilaian Antar-Santri | Santri dapat mengirim masukan teks untuk setoran sintetis dalam halaqahnya. Ustadz lalu menyetujui satu ulasan pada staging utama VQE; status tersimpan sebagai **Disetujui** dan berpindah ke riwayat. Audio/lampiran tidak digunakan. Tampilan ulasan yang disetujui dari sisi Santri pada preview PR #320 belum diverifikasi. |
| Asrama — izin | Formulir menggunakan data Santri tertaut dan referensi jenis izin; satu permohonan beralasan UAT tersimpan dan terbaca kembali sebagai **Menunggu persetujuan Ustadz**. |
| Asrama — fasilitas | Kamar dipilih dari pilihan terkait, bukan teks bebas; satu tiket sintetis tersimpan dan terbaca kembali sebagai **Terbuka**. |
| Akademik | Layar Santri hanya menyebut riwayat nilai milik akun ini; belum ada rapor atau catatan nilai yang tersedia untuk diuji. |
| LMS | Layar menampilkan kursus, tugas, dan progres pada cakupan akun. Belum ada kursus/tugas yang ditugaskan ke Santri ini. |
| Perpustakaan | Pada preview PR #320 layar termuat tanpa pesan gagal, dan katalog menampilkan data tenant. Pada staging utama muncul pesan “Permintaan belum dapat diproses”; ini menunjukkan build staging utama belum memuat perbaikan PR #320. |

## Pembaruan UAT Ustadz — 30 November 2026

- Sesi browser pada preview PR #320 `modular-mistyrose-heron-40.hostingersite.com` terverifikasi sebagai role Ustadz. Ringkasan Tahfidz membatasi daftar pada 2 santri dalam 1 Halaqah; leaderboard memuat 2 peserta, dan ringkasan menunjukkan 3 setoran dalam 7 hari. Peringkat dihitung dari ayat hafalan unik dalam cakupan Halaqah.
- Formulir setoran dan pemilihan target hanya menawarkan santri yang ditugaskan. Katalog Al-Qur’an menampilkan daftar surat dan pemilih rentang ayat yang terikat pada surat. Formulir target dibuka dan dibatalkan tanpa menulis data baru.
- Riwayat memperlihatkan setoran sintetis dan ulasan teks yang sudah **Disetujui**. Antrean moderasi tidak menampilkan ulasan tertunda pada sesi ini. Tidak ada unggahan audio/lampiran dan tidak ada catatan baru yang dibuat selama pemeriksaan Ustadz.
- Tab **Portal Wali Santri** tidak ditampilkan pada kandidat PR #320 untuk role Ustadz. Hal ini sesuai registry `visibleTahfidzTabs`, `isRolePermissionAllowed`, dan policy `tahfidz.tab.parent` yang hanya mengizinkan Walisantri.
- Target & Rapor menampilkan target sintetis dalam cakupan akun. Dua sesi Talaqqi/Munaqasyah bertanggal lampau masih berstatus **Terjadwal**; source menetapkan perubahan status secara manual. Ini perlu keputusan perilaku produk, tetapi belum terbukti sebagai kegagalan fungsi. Salah satu jadwal juga menaut ke santri yang telah diarsipkan.
- Tidak ada perubahan akun, permission, data, konfigurasi, migrasi, atau Production yang dibuat selama sesi Ustadz ini. Perubahan status ulasan sintetis yang tercatat pada bagian sebelumnya terjadi pada sesi UAT Admin terdahulu di VQE.

### UAT simpan-baca override izin per akun — 30 November 2026

- Admin membuka editor akun sintetis `UAT ERP4 2026-11-21 Ustadz Simulasi` pada preview PR #320 yang terhubung ke VQE staging.
- Izin tab **Tahfidz → Pencapaian Tahfidz** dibatasi untuk akun tersebut, disimpan, lalu editor dibuka ulang. UI memuat kembali status **16/17 izin aktif** dan **Dibatasi akun**.
- Izin dikembalikan melalui **Kembalikan ke bawaan peran**, disimpan, dan editor dibuka kembali. UI mengonfirmasi **17/17 izin aktif** dan **Ikut bawaan peran**. Tidak ada izin modul lain yang diubah.
- Ini membuktikan alur simpan-baca satu override tab pada UI Admin dan pemulihannya. Sesi Ustadz tidak digunakan untuk membuktikan tab benar-benar tersembunyi setelah login ulang; penolakan request API langsung dengan override, pengujian lintas tenant/role, serta seluruh izin lainnya masih belum terverifikasi. VQE tetap menyimpan data UAT lain yang sudah dicatat; Production tidak disentuh.

### Perbedaan penting antara staging utama dan PR #320

- Staging utama menampilkan tab administratif LMS **Kategori** dan **Pengajar**, serta tab Asrama **Penempatan kamar, Kedisiplinan, Kehadiran, dan Penugasan** kepada Santri. Beberapa tab kemudian menyatakan akses Admin saja. Di preview PR #320 tab yang terlihat sudah difilter: LMS tidak menampilkan Kategori/Pengajar; Asrama hanya menampilkan **Perizinan** dan **Fasilitas**.
- Staging utama mengembalikan pesan gagal pada Perpustakaan; preview PR #320 memuat katalog dan tab tanpa pesan itu.
- Preview PR #320 pada tab **Halaqah Saya** mengatakan tidak ada halaqah aktif, sedangkan tab **Pencapaian Tahfidz** dan rekaman setoran sintetis merujuk ke “Halaqah UAT Ziyadah dan Murajaah”. Pembacaan terarah pada data sintetis VQE membuktikan ada satu membership aktif (mulai 27 November 2026) dan satu setoran yang tertaut pada halaqah yang sama. Pemeriksaan source menemukan snapshot membangun filter daftar halaqah dari `halaqahCounts`, padahal RPC hanya menyertakan hitungan itu bila agregat dashboard diizinkan. Perbaikan lokal mengambil ID halaqah dari roster Santri/Wali yang sudah dibatasi RPC dan tidak mengirim daftar Halaqah bila tab akun ditolak. Regresi integrasi ditambahkan; lint/build lulus, tetapi tes API belum dapat dijalankan tanpa Supabase lokal dan perubahan belum ada di preview.
- Permohonan izin dan tiket fasilitas Santri tetap menjadi data sintetis VQE untuk UAT. Satu ulasan peer review sintetis telah disetujui Ustadz di staging utama dan tercatat pada riwayat; tampilan di preview kandidat belum diuji. Production tidak disentuh.

### Gerbang UAT yang tersisa

1. Verifikasi pada akun Santri tampilan ulasan yang sudah disetujui dan tab **Halaqah Saya** setelah perbaikan snapshot masuk ke preview. Pemeriksaan role Santri sebelumnya lulus untuk cakupan data sendiri, tetapi belum menguji setiap view terkait ulasan/halaqah pada build terbaru.
2. Tes negatif langsung untuk request API Ustadz yang menyebut ID santri/setoran di luar Halaqah dan tenant; CI API-auth/tenant lulus secara umum, tetapi bukti request negatif granular lintas halaqah belum dicatat dari UAT staging.
3. Wali belum dapat diuji menyeluruh karena fixture Wali aktif tertaut belum tersedia. Role petugas Koperasi, Laundry, ZIZWAF, HRIS, dan UKS belum dapat divalidasi hanya dengan akun baru; role/guard dan relasi operasional per bagian perlu tersedia terlebih dahulu.
4. Tentukan perilaku yang diharapkan untuk sesi Talaqqi/Munaqasyah bertanggal lampau yang tetap **Terjadwal**, serta tampilan jadwal historis santri yang diarsipkan. Ini merupakan keputusan produk, bukan bug yang sudah dikonfirmasi.

## Ringkasan

Permintaan UAT lintas-role belum dapat dipenuhi dengan sekadar menambah akun. Sistem saat ini mendukung lima role aplikasi (`SuperAdmin`, `Admin`, `Ustadz`, `Santri`, `Walisantri`); tidak ada role `Pegawai` atau role petugas per bagian. Hak akun hanya dapat dipersempit di bawah batas role dan modul. Karena itu pegawai Koperasi/Kantin, Laundry, Donasi/ZIZWAF, HRIS, dan UKS belum dapat diberi akses operasional khusus secara aman.

Admin, Santri, dan Ustadz/Staff sintetis sudah ada di VQE. Alur membuat Wali tersedia, tetapi daftar Wali aktif yang sudah terhubung ke santri dan belum memiliki akun kosong. Sistem meminta relasi kanonis tersebut sebelum menerbitkan undangan Wali. Addendum UAT di bagian atas mencatat sesi Santri, hasil lintas dua preview, dan record sintetis yang dibuat setelah pemeriksaan awal.

Pemeriksaan awal bersifat baca-saja. Setelahnya UAT secara eksplisit membuat satu permohonan izin, satu tiket fasilitas, dan satu ulasan peer yang semuanya bertanda sintetis; tidak ada akun, relasi, permission, migrasi, atau flag staging yang diubah pada UAT Santri. Production tidak disentuh.

## Bukti pada source

| Temuan | Bukti |
| --- | --- |
| Role aplikasi tidak memiliki `Pegawai` | `src/rbac.ts:5` mendefinisikan lima role sistem dan `Public`; `src/rbac.ts:22` memberi baseline modul per role. |
| Role database juga hanya mencakup lima role | `supabase/migrations/20261022000000_user_profiles.sql:27` dan `supabase/migrations/20261023000000_tenant_profile_foundation.sql:46`. |
| Form Admin hanya menawarkan Ustadz/Staff, Santri, dan Wali; Admin/SuperAdmin dinonaktifkan | `src/pages/UserManagementView.tsx:1130-1134`. |
| Akses modul tidak dapat melampaui baseline role | `src/rbac.ts` (`isModuleAccessible`, `getAllowedModulesForUser`); formulir akun memakai helper yang sama di `src/pages/UserManagementView.tsx`. |
| Izin HRIS tetap Admin/SuperAdmin | `src/rbac.ts:333-341`. |
| Izin Koperasi, Laundry, dan Donasi tetap Admin/SuperAdmin | `src/rbac.ts:395-401`, `src/rbac.ts:431-436`, `src/rbac.ts:487-491`. |
| Guard transaksi database ketiga area tersebut memeriksa Admin | `supabase/migrations/20261202000000_cooperative_runtime.sql:182`, `supabase/migrations/20261204000000_laundry_runtime.sql:65`, `supabase/migrations/20261126000000_donation_waqf_runtime.sql:137`. |
| Akun Wali mensyaratkan Wali aktif dan relasi santri | `src/server/identityStore.ts:668-700`; tabel kanonis `guardians` dan `guardian_students` dibuat di `supabase/migrations/20261030000000_master_data_onboarding.sql:97-123`. |
| Jalur onboarding PPDB yang membuat rekaman Santri, Wali, dan relasinya | `supabase/migrations/20261030000000_master_data_onboarding.sql:343-350`, `:484-527`. Fungsi ini mensyaratkan kandidat diterima serta validasi identitas, kelas, kamar, kapasitas, gender, dan reservasi NIS. |

## Inventaris dan status UAT

| Role / kelompok | Status fixture VQE | Yang sudah dibuktikan | Yang belum dibuktikan / batas |
| --- | --- | --- | --- |
| Admin tenant | Akun Admin UAT aktif | Login dan navigasi Admin pada preview; simpan-baca satu override tab Tahfidz (16/17), pulihkan ke bawaan peran, lalu verifikasi kembali (17/17) | Belum menjadi bukti akses API langsung, isolasi tenant, atau seluruh 430 izin. |
| Santri | Akun Santri sintetis aktif dan tertaut ke Santri | UAT 30 November membuktikan login, cakupan data sendiri, CBT selesai sebelumnya, simpan-baca permohonan izin dan tiket fasilitas, serta pengiriman ulasan peer ke moderasi. Preview PR #320 menyaring tab LMS/Asrama sesuai role dan Perpustakaan termuat tanpa error. | Tampilan ulasan yang disetujui belum diperiksa dari sisi Santri; beberapa modul belum memiliki record/penugasan untuk skenario penuh; penolakan endpoint lintas tenant perlu tetap dibuktikan melalui suite lokal. Halaqah Saya memiliki perbaikan source lokal yang belum dipromosikan dan dites di preview. |
| Ustadz/Staff | Satu akun sintetis aktif | Login dan ringkasan Tahfidz pada staging utama serta preview PR #320; 2 santri pada 1 Halaqah; leaderboard, roster, target, setoran, dan katalog surat/ayat dibatasi sesuai penugasan. Preview PR #320 tidak menampilkan Portal Wali dan memuat riwayat ulasan yang disetujui. | Penolakan endpoint langsung untuk ID di luar Halaqah/tenant belum diuji melalui sesi staging. Tampilan ulasan disetujui sebagai Santri belum diverifikasi pada build PR #320 terbaru. |
| Wali Santri | Belum ada akun | Form undangan dan verifikasi relasi tersedia di source | Dropdown akun menampilkan “Tidak ada Wali aktif tanpa akun”. Belum ada fixture Wali kanonis aktif pada VQE. |
| Pegawai Koperasi/Kantin | Role belum tersedia | Penolakan default tampak pada kebijakan role dan batas DB | Tidak boleh diberi modul dengan memaksa pilihan UI atau meminjam role Admin. Perlu role/izin operasi yang diselaraskan pada aplikasi, route, RPC, dan tenant scope. |
| Pegawai Laundry | Role belum tersedia | Penolakan default tampak pada kebijakan role dan `assert_tenant_laundry_admin` | Belum dapat menguji petugas Laundry sampai guard dan relasi penugasan pekerja tersedia. |
| Petugas ZIZWAF | Role belum tersedia | Penolakan default tampak pada kebijakan role dan `assert_donation_admin` | Belum dapat menguji petugas Donasi/Wakaf sampai hak kelola/transaksi dibedakan dan diselaraskan pada semua lapisan. |
| Pegawai HRIS / UKS | Role staf mandiri belum tersedia | Izin layar dan API saat ini Admin/SuperAdmin | Modul memuat data kepegawaian/medis; tidak boleh dibuka ke Ustadz generik tanpa kebutuhan dan row-scope yang jelas. |
| SuperAdmin platform | Tidak dibuat oleh Admin tenant | Source membatasi pengangkatan role platform | Tidak dibuat sebagai fixture tenant. Uji memerlukan akun pemilik platform khusus pada staging terisolasi atau test harness. |

## Arti hasil saat ini

- Pada 30 November, `npm run test:rbac-permissions`, `npm run test:api-route-auth-policy`, `npm run test:supabase-runtime-no-firebase`, `npm run test:supabase-quran-catalog`, `npm run test:tahfidz-leaderboard`, `npm run lint`, dan `npm run build` lulus pada kandidat lokal; regresi Halaqah yang baru ditambahkan belum dijalankan terhadap Supabase lokal.
- Preview PR #320 menampilkan tiga akun sintetis: Admin, Santri, dan Ustadz/Staff. Daftar itu membuktikan data akun staging yang tersedia, bukan kelulusan semua alur aplikasi.
- Santri UAT sudah diuji pada dua preview. Ustadz juga berhasil membuka dashboard dan antrean baca-saja pada staging utama VQE, tetapi PR #320 masih menampilkan sesi Santri. Record latihan yang dipertahankan di VQE belum membuktikan semua fitur, role, penugasan, atau penolakan akses.
- Konektor Supabase digunakan baca-saja untuk memverifikasi satu profil sintetis, membership aktif, dan setoran tertaut di VQE. Tidak ada operasi database atau perubahan pada Production.

## Rencana UAT aman dan berurutan

1. **Santri:** pengujian login, scope data, simpan-baca izin/fasilitas, dan pengiriman peer review telah berjalan sebagian; lanjutkan setelah perbaikan Halaqah tersedia dan lengkapi uji negatif endpoint.
2. **Ustadz/Staff yang sudah didukung:** moderasi ulasan sintetis pada staging utama sudah tersimpan dan terbaca kembali. Lanjutkan pada preview PR #320 dengan sesi Ustadz untuk memeriksa tab, cakupan Halaqah, status izin, dan tampilan ulasan dari sisi Santri. Siapkan penugasan unit/halaqah/kelas/asrama khusus VQE sebelum menguji scope. Jangan menguji Koperasi, Laundry, ZIZWAF, HRIS, atau UKS sebagai role ini.
3. **Wali:** gunakan fixture PPDB sintetis terpisah untuk menghasilkan Santri + `guardians` + `guardian_students` melalui onboarding yang didukung; lalu terbitkan undangan Wali. Pemilik akun menetapkan sandi sendiri. Jangan mengubah kandidat yang ada atau memakai data orang nyata hanya untuk membuat relasi uji.
4. **Pegawai per bagian:** sebelum membuat akun operasional, tentukan role `Pegawai` dan batas akses secara minimal per bagian. Pertahankan penugasan/relasi yang dibutuhkan, misalnya unit/kasir, pekerja/pesanan, pengelola kampanye/transaksi, dan pemilik data HR/medis. Implementasikan pengecekan yang sama pada UI, route, RPC/RLS, serta audit tenant; lalu buat akun sintetis VQE terpisah untuk setiap bagian.
5. **Uji negatif:** setiap role mencoba tab dan endpoint lintas-modul, ID tenant lain, relasi santri lain, dan tindakan di luar cakupan. Hasil yang benar adalah penolakan tanpa kebocoran isi data. Simpan-baca dan pemulihan satu override tab Ustadz sudah lulus di UI Admin; akses tab dari sesi Ustadz dan penolakan API langsung tetap perlu dibuktikan.
6. **Pembersihan:** catat ID setiap fixture sintetis dan bersihkan akun/record uji setelah bukti UAT disimpan. Jangan menyentuh Production.

## Gerbang sebelum membuat role baru

Penambahan role `Pegawai` adalah perubahan kontrak akses, bukan sekadar pembuatan akun. Sebelum akun Koperasi, Laundry, ZIZWAF, HRIS, atau UKS dibuat, implementasi perlu menentukan:

- apakah `Pegawai` satu role dengan izin modul/tindakan per akun, atau ada role/job profile khusus yang disediakan sebagai template;
- sumber otoritatif penugasan dan cakupan data untuk tiap bagian;
- penegakan izin di UI, API, RPC/database, dan query tenant;
- aturan pembuatan, perubahan jabatan, pencabutan akses, dan pemulihan akun;
- migrasi baru dan replay/test database sebelum staging.

Saat pemeriksaan, Supabase CLI tidak tersedia di PATH workspace sehingga replay migration lokal belum dapat dilakukan. Proyek Production PTSAS tidak digunakan untuk uji ini.

## Langkah langsung berikutnya

Tindakan manual berikutnya adalah beralih dari Santri ke akun Ustadz sintetis pada preview/VQE untuk memoderasi ulasan dan memproses izin. Akun Wali dan petugas bagian baru dibuat setelah relasi kanonis serta dukungan izin backend tersedia; membuat akun sebelum itu tidak menghasilkan skenario operasional yang valid.

## Addendum UAT Ustadz pada preview PR #320 — 30 November 2026

Addendum ini adalah catatan terbaru dan menggantikan status terdahulu yang menyebut preview PR #320 masih berada di halaman masuk atau UAT Ustadz belum dijalankan. Pemilik masuk sendiri; pemeriksaan dilakukan sebagai `UAT ERP4 2026-11-21 Ustadz Simulasi` pada preview PR #320, terhubung ke VQE staging.

| Area | Hasil terbaru |
| --- | --- |
| Navigasi dan tab Tahfidz | Hanya modul Tahfidz tampak pada navigasi Ustadz. Sembilan tab Tahfidz tersedia: Ringkasan Halaqah, Riwayat Setoran, Target & Rapor, Jadwal Talaqqi, Munaqasyah, Penilaian Antar-Santri, Al-Qur'an, Pencapaian Tahfidz, dan Manajemen Halaqah. Tab Portal Wali tidak ditampilkan. |
| Halaqah dan cakupan | Manajemen Halaqah memuat 1 halaqah aktif dan 2 santri yang ditugaskan. Pilihan santri pada input setoran dan Target & Rapor hanya menampilkan dua santri itu. Ringkasan menampilkan 2 santri, 1 halaqah, 1 setoran hari ini, 4 setoran dalam 7 hari, serta cakupan target 1/2. Ini membuktikan hasil UI pada akun uji; pengujian langsung endpoint lintas halaqah tetap belum dilakukan. |
| Riwayat dan katalog surat/ayat | Riwayat memuat 7 catatan; setoran sintetis Al-Fatihah ayat 1–5, penilaian A/A, yang dibuat pada langkah UAT terdahulu terlihat kembali. Pilihan surat berupa katalog bernomor; memilih Al-Fatihah menyediakan ayat 1–7 dan rentang akhir bergantung pada ayat mulai. Form dibatalkan tanpa mengirim catatan tambahan. |
| Target dan rapor | UAT Santri Uji belum memiliki target; Santri 02 mempunyai target ziyadah 2 halaman dan muroja'ah 0,25 halaman dengan kebijakan Strict. Form penyesuaian target dapat dibuka dan dibatalkan tanpa menyimpan. |
| Peer review | Antrean moderasi Ustadz kosong. Riwayat menampilkan satu penilaian sintetis berstatus **Disetujui** untuk setoran Al-Kahf ayat 21–25. Petunjuk layar membatasi masukan ke teks, tanpa audio/lampiran, dan menyatakan masukan pending saja yang dapat dimoderasi oleh Ustadz pengampu. |
| Pencapaian | Pencapaian termuat untuk dua santri halaqah: masing-masing 2 dan 3 catatan, 2 hari belajar. Santri Uji menunjukkan satu dari enam capaian dan progres sesuai jumlah catatan tersimpan. |
| Jadwal | Ada jadwal Talaqqi 25 Nov untuk Santri 01 yang kini berlabel **Diarsipkan**, tetapi status sesi tetap **Terjadwal**. Jadwal Munaqasyah 24 Nov untuk Santri 02 juga tetap **Terjadwal**. Source menunjukkan status dijaga manual melalui tindakan Selesaikan/Batalkan, bukan otomatis berubah saat waktunya lewat. Ini bukan bug yang sudah terbukti; perlu keputusan apakah sesi lampau tetap pending sampai ditutup manual dan apakah jadwal historis santri arsip tetap ditampilkan. Tidak ada tombol penyelesaian/pembatalan yang ditekan. |

Perilaku jadwal manual sesuai source `src/pages/SupabaseTahfidzSessions.tsx` (tombol hanya untuk status `scheduled`) dan `supabase/migrations/20261116000000_tahfidz_sessions_runtime.sql` (mutation hanya berpindah ke `completed`/`cancelled`). Daftar role Ustadz disaring oleh halaqah aktif di `src/server/supabaseTahfidz.ts`; jadwal historis dari halaqah itu dapat tetap menampilkan santri arsip. Ini perlu tinjauan kebijakan/UX, bukan bukti kebocoran tenant.

Pemeriksaan ini tidak menyimpan atau menghapus data, mengubah akun/izin, mengubah konfigurasi, atau menyentuh Production. Catatan setoran yang terlihat adalah fixture sintetis VQE yang dibuat pada langkah UAT sebelumnya. Bukti yang diperoleh mencakup alur UI dan pembacaan data dengan role Ustadz, bukan bukti penolakan route/RPC jika dipanggil di luar UI.

### Gerbang tersisa setelah UAT Ustadz

1. Santri: lihat penilaian peer yang sudah disetujui pada preview terbaru dan uji negatif endpoint untuk setoran/halaqah di luar relasinya.
2. Ustadz: tetapkan kebijakan status sesi lampau dan retensi jadwal santri arsip; uji penolakan API terhadap halaqah yang tidak ditugaskan melalui suite/integrasi yang sesuai.
3. Wali: masih membutuhkan relasi wali–santri sintetis kanonis sebelum membuat akun UAT.
4. Pegawai Koperasi/Kantin, Laundry, ZIZWAF, HRIS, dan UKS: role operasional terpisah belum didukung baseline saat ini; jangan menyamarkan akun sebagai Admin atau Ustadz untuk menandai UAT lulus.
5. UAT seluruh modul, role, tenant, simpan-baca, dan seluruh jalur API masih belum tuntas. UAT ini tidak membuktikan Production, backup/restore Production, atau paritas seluruh submodul.

### UAT simpan-baca setoran dan pembaruan leaderboard — preview PR #320 — 30 November 2026

- Sesi Ustadz sintetis pada preview PR #320 digunakan untuk menguji satu setoran baru di VQE. Catatan diberi penanda `UAT sintetis PR #320 — validasi setoran dan katalog ayat.`; tidak ada data Production yang digunakan.
- Form hanya menawarkan santri di halaqah yang ditugaskan. Surah dipilih dari katalog Al-Qur'an dan ayat akhir dibatasi menurut surah serta ayat awal.
- Setelah disimpan, setoran terbaca kembali di riwayat; ringkasan aktivitas diperbarui dan leaderboard menampilkan dua peserta dengan 25 ayat unik dibanding 5 ayat unik. Peringkat memakai ayat unik yang dihafal, bukan jumlah setoran.
- Tidak ada error konsol yang teramati pada alur ini. Bukti ini mencakup satu skenario simpan-baca Ustadz dalam satu tenant staging; belum membuktikan penolakan request langsung lintas halaqah atau tenant.
- Record sintetis sengaja dipertahankan di VQE untuk skenario UAT berikutnya; jangan salin ke Production. Tidak ada konfigurasi, izin, migrasi, atau data Production yang diubah.

