# Matriks Cakupan UAT Role dan Akun

Tanggal pemeriksaan: 30 November 2026
Lingkungan: preview Hostinger PR #320 dan staging utama Hostinger, keduanya terhubung ke tenant VQE staging (hasil diberi label per lingkungan)
Production: tidak dibuka dan tidak diubah

## Addendum pemeriksaan alur jabatan SDM — 13 Desember 2026

- Laporan UAT sebelumnya menyebut tombol **Tambah** jabatan tidak merespons dan jabatan baru tidak muncul pada formulir pegawai.
- Pada head PR #320 `26f5d49`, tombol `Tambah` terhubung ke `startCreate`, yang membuka formulir dan menggulirkannya ke tampilan (`src/components/SupabaseReferenceCatalogManager.tsx`). Pengiriman formulir menyimpan referensi melalui layanan tenant.
- Setelah referensi disimpan, layar SDM memuat ulang snapshot. Tombol **Tambah pegawai** juga memuat ulang snapshot sebelum membuka formulir; daftar jabatan diambil berdasarkan tenant dan domain `hris_job_title` dengan status aktif (`src/pages/SupabaseHrisManager.tsx`, `src/server/supabaseHris.ts`).
- Endpoint pegawai menyelesaikan ID referensi aktif di tenant yang sama menjadi nama jabatan sebelum menulis, dan menolak referensi yang tidak tersedia atau lintas tenant.
- Tes `scripts/test-supabase-hris-job-title.ts` memverifikasi alur simpan jabatan → snapshot pilihan formulir → penyimpanan pegawai dengan ID referensi, termasuk penolakan lintas tenant. GitHub Actions run `49094671190` lulus **3/3 job**, termasuk langkah `Verify HRIS job title catalog handoff to employee form`.
- Ini menutup pemeriksaan source dan regresi otomatis untuk alur tersebut. UAT visual pada deployment yang menyajikan head PR #320 tetap belum terkonfirmasi karena preview Hostinger terakhir yang diketahui masih tertinggal dari head. Production dan database staging tidak diubah.

## Addendum status source PR #320 — 11 Desember 2026

Addendum ini memperbarui status implementasi; tabel dan catatan UAT bertanggal 30 November di bawah tetap merupakan bukti historis pada build saat itu.

- Role `Pegawai / Staf Operasional` sekarang tersedia di source PR #320 dan pada formulir Manajemen Pengguna (`src/rbac.ts`, `src/pages/UserManagementView.tsx`). Pegawai dimulai tanpa modul aktif; Admin hanya dapat memberikan modul yang termasuk batas role, lalu memilih izin tab, tindakan, dan data yang diizinkan.
- Batas modul Pegawai saat ini hanya `hris`, `cooperative`, `laundry`, dan `donation`. Hak HRIS membatasi pegawai ke rekaman pegawai yang tertaut dan kehadiran miliknya. UKS/Healthcare, Keuangan, Master Data, Pengaturan, serta modul lain tetap di luar batas role.
- Perubahan kontrak database ada di `supabase/migrations/20270410000000_pegawai_operational_rbac.sql`; pengaitan akun ke pegawai HRIS dan kehadiran mandiri ada di `supabase/migrations/20270413000000_hris_employee_account_scope.sql`. Tes `supabase/tests/pegawai_operational_rbac.test.sql` menguji default-deny, batas modul, penolakan tipe grant yang tidak valid, status tenant/akun, dan privilege guard.
- Pada head PR #320 `655fc2e`, `npm run test:rbac-permissions`, `npm run test:hris-employee-account-scope`, dan `npm run test:supabase-runtime-no-firebase` lulus. CI run `48747205827` pada head tersebut sukses. Ini bukti source/CI, bukan UAT per bagian.
- Pembacaan metadata VQE menunjukkan batas role database sudah menerima `Pegawai`; fungsi pengaitan akun dan pencatatan kehadiran juga tersedia. Pada tenant UAT belum ada akun Pegawai aktif dan terdapat empat rekaman pegawai aktif yang belum tertaut. Belum ada tindakan tulis pada database untuk menyiapkan akun.
- `Pegawai` adalah satu role umum dengan izin per akun, bukan kumpulan role/jabatan per bagian. Akses staf Koperasi, Laundry, dan ZIZWAF pada build ini belum lulus UAT langsung. Batas row-level per unit/kasir/pengelola pada ketiga modul itu juga perlu diverifikasi sebelum dipakai akun operasional. Pegawai tidak mendapat akses UKS.
- Penguatan cakupan tes lokal (11 Desember): `scripts/test-rbac-permissions.ts` kini membandingkan batas modul Pegawai dengan migrasi SQL dan memastikan Pegawai tidak mendapat modul bawaan. `supabase/tests/pegawai_operational_rbac.test.sql` memiliki plan 70 assertion untuk guard HRIS, Koperasi, Laundry, Donasi, dan izin eksekusinya; jumlah assertion dan plan cocok. PgTAP belum dijalankan pada PostgreSQL karena Docker/Supabase CLI tidak tersedia.
- Kesimpulan: kemampuan source role Pegawai sudah diimplementasikan; validasi akun operasional di VQE dan cakupan data per bagian masih merupakan gerbang terbuka. PTSAS Production tidak disentuh.

## Pemeriksaan lanjutan tab Pencapaian Tahfidz — 30 November 2026

- Pemilik awalnya melaporkan tab **Pencapaian Tahfidz** tidak terlihat setelah masuk sebagai Ustadz sintetis `ustadz-uat-20261121@example.invalid` pada preview PR #320, lalu mengonfirmasi tab muncul setelah bar digulir ke kanan.
- Pembacaan terbatas pada profil sintetis VQE memastikan role `ustadz`, izin modul `tahfidz=true`, dan tidak adanya override `tahfidz.tab.badges`. Source PR memberi role Ustadz akses bawaan ke tab tersebut; override eksplisit `false` saja yang seharusnya menyembunyikannya.
- Aset `TahfidzManager` yang disajikan preview memiliki SHA-256 sama dengan hasil build lokal saat pemeriksaan.
- Komponen tab memakai pengguliran horizontal dan Pencapaian berada setelah tab Al-Qur’an. Konfirmasi pemilik bahwa tab tampil sesudah bar digulir membuktikan tab bawaan tersedia; tab hanya berada di luar viewport awal. **UAT visibilitas bawaan lulus.** Uji negatif bahwa override `false` menyembunyikan tab setelah Ustadz login ulang tetap belum dibuktikan pada UI.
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
- Pada build yang diperiksa, tab **Halaqah Saya** sempat mengatakan tidak ada halaqah aktif meskipun membership dan setoran sintetis VQE tertaut ke halaqah yang sama. Perbaikan sudah masuk ke source PR #320: `src/server/supabaseTahfidz.ts` mengambil ID halaqah Santri/Wali dari roster tenant-scoped saat agregat dasbor tidak diizinkan, dan tetap mengembalikan daftar kosong jika izin tab ditolak. `scripts/test-api-auth-tenant.mjs` sekarang menguji kedua hasil tersebut. Pada CI run 49089808710, rangkaian API/isolasi tenant lulus; ini bukti otomatis source, bukan konfirmasi visual pada preview terbaru.
- Permohonan izin dan tiket fasilitas Santri tetap menjadi data sintetis VQE untuk UAT. Satu ulasan peer review sintetis telah disetujui Ustadz di staging utama dan tercatat pada riwayat; tampilan di preview kandidat belum diuji. Production tidak disentuh.

### Gerbang UAT yang tersisa

1. Setelah preview Hostinger menyajikan head PR #320 terbaru, verifikasi secara visual tab **Halaqah Saya** dan ulasan yang sudah disetujui dari akun Santri. CI kini menguji snapshot Halaqah dengan dan tanpa izin tab, tetapi belum membuktikan tampilan UI pada deployment terbaru.
2. Tes negatif langsung untuk request API Ustadz yang menyebut ID santri/setoran di luar Halaqah dan tenant; CI API-auth/tenant lulus secara umum, tetapi bukti request negatif granular lintas halaqah belum dicatat dari UAT staging.
3. Wali belum dapat diuji menyeluruh karena fixture Wali aktif tertaut belum tersedia. Role petugas Koperasi, Laundry, ZIZWAF, HRIS, dan UKS belum dapat divalidasi hanya dengan akun baru; role/guard dan relasi operasional per bagian perlu tersedia terlebih dahulu.
4. Tentukan perilaku yang diharapkan untuk sesi Talaqqi/Munaqasyah bertanggal lampau yang tetap **Terjadwal**, serta tampilan jadwal historis santri yang diarsipkan. Ini merupakan keputusan produk, bukan bug yang sudah dikonfirmasi.

## Ringkasan

Pada snapshot 30 November, UAT lintas-role belum dapat dipenuhi dengan sekadar menambah akun: source snapshot saat itu belum memiliki role `Pegawai`. Status tersebut berubah pada head PR #320 yang dicatat dalam addendum di atas. Akses staf tetap dibatasi oleh role, izin tab/tindakan/data, dan scope tenant; ketersediaan role di source tidak menggantikan UAT per bagian.

Admin, Santri, dan Ustadz/Staff sintetis sudah ada di VQE. Alur membuat Wali tersedia, tetapi daftar Wali aktif yang sudah terhubung ke santri dan belum memiliki akun kosong. Sistem meminta relasi kanonis tersebut sebelum menerbitkan undangan Wali. Addendum UAT di bagian atas mencatat sesi Santri, hasil lintas dua preview, dan record sintetis yang dibuat setelah pemeriksaan awal.

Pemeriksaan awal bersifat baca-saja. Setelahnya UAT secara eksplisit membuat satu permohonan izin, satu tiket fasilitas, dan satu ulasan peer yang semuanya bertanda sintetis; tidak ada akun, relasi, permission, migrasi, atau flag staging yang diubah pada UAT Santri. Production tidak disentuh.

## Bukti pada source

| Temuan | Bukti |
| --- | --- |
| Pada snapshot awal role aplikasi belum mencakup `Pegawai` | Migrasi dasar `20261022000000_user_profiles.sql` dan `20261023000000_tenant_profile_foundation.sql` berisi batas role sebelum perluasan pada PR #320; lihat migrasi `20270410000000_pegawai_operational_rbac.sql`. |
| Form pada snapshot audit 30 November hanya menawarkan Ustadz/Staff, Santri, dan Wali; Admin/SuperAdmin dinonaktifkan | Temuan ini bersifat historis. Form saat ini pada PR #320 juga mendukung role `Pegawai`; lihat perubahan `src/pages/UserManagementView.tsx` dan migrasi `20270410000000_pegawai_operational_rbac.sql`. |
| Akses modul tidak dapat melampaui baseline role | `src/rbac.ts` (`isModuleAccessible`, `getAllowedModulesForUser`); formulir akun memakai helper yang sama di `src/pages/UserManagementView.tsx`. |
| Pada snapshot 30 November, izin HRIS, Koperasi, Laundry, dan Donasi hanya untuk Admin/SuperAdmin | Temuan ini mendahului PR #320. Matriks terkini pada `src/rbac.ts` memberi role Pegawai izin terbatas; migration `20270410000000_pegawai_operational_rbac.sql` memperluas guard database Koperasi, Laundry, dan Donasi, sedangkan `20270413000000_hris_employee_account_scope.sql` membatasi kehadiran HRIS ke rekaman pegawai tertaut. |
| Akun Wali mensyaratkan Wali aktif dan relasi santri | `src/server/identityStore.ts:668-700`; tabel kanonis `guardians` dan `guardian_students` dibuat di `supabase/migrations/20261030000000_master_data_onboarding.sql:97-123`. |
| Jalur onboarding PPDB yang membuat rekaman Santri, Wali, dan relasinya | `supabase/migrations/20261030000000_master_data_onboarding.sql:343-350`, `:484-527`. Fungsi ini mensyaratkan kandidat diterima serta validasi identitas, kelas, kamar, kapasitas, gender, dan reservasi NIS. |

## Inventaris dan status UAT

| Role / kelompok | Status fixture VQE | Yang sudah dibuktikan | Yang belum dibuktikan / batas |
| --- | --- | --- | --- |
| Admin tenant | Akun Admin UAT aktif | Login dan navigasi Admin pada preview; simpan-baca satu override tab Tahfidz (16/17), pulihkan ke bawaan peran, lalu verifikasi kembali (17/17) | Belum menjadi bukti akses API langsung, isolasi tenant, atau seluruh 430 izin. |
| Santri | Akun Santri sintetis aktif dan tertaut ke Santri | UAT 30 November membuktikan login, cakupan data sendiri, CBT selesai sebelumnya, simpan-baca permohonan izin dan tiket fasilitas, serta pengiriman ulasan peer ke moderasi. Preview PR #320 menyaring tab LMS/Asrama sesuai role dan Perpustakaan termuat tanpa error. | Tampilan ulasan yang disetujui belum diperiksa dari sisi Santri; beberapa modul belum memiliki record/penugasan untuk skenario penuh; penolakan endpoint lintas tenant perlu tetap dibuktikan melalui suite lokal. Perbaikan Halaqah Saya sudah ada di source PR #320 dan memiliki regresi API di CI; pemeriksaan visual pada preview terbaru masih terbuka. |
| Ustadz/Staff | Satu akun sintetis aktif | Login dan ringkasan Tahfidz pada staging utama serta preview PR #320; 2 santri pada 1 Halaqah; leaderboard, roster, target, setoran, dan katalog surat/ayat dibatasi sesuai penugasan. Preview PR #320 tidak menampilkan Portal Wali dan memuat riwayat ulasan yang disetujui. | Penolakan endpoint langsung untuk ID di luar Halaqah/tenant belum diuji melalui sesi staging. Tampilan ulasan disetujui sebagai Santri belum diverifikasi pada build PR #320 terbaru. |
| Wali Santri | Belum ada akun | Form undangan dan verifikasi relasi tersedia di source | Dropdown akun menampilkan “Tidak ada Wali aktif tanpa akun”. Belum ada fixture Wali kanonis aktif pada VQE. |
| Pegawai Koperasi/Kantin | Belum ada akun UAT terpisah | Source PR #320 menyediakan izin eksplisit per akun, tab POS, dan proses penjualan; guard DB memiliki batas role Pegawai | Belum dibuktikan melalui login per bagian, transaksi staging, atau batas kasir/unit; UKS tetap di luar cakupan Pegawai. |
| Pegawai Laundry | Belum ada akun UAT terpisah | Source PR #320 membatasi tab/aksi dan migration memperbarui `assert_tenant_laundry_admin` | Belum dibuktikan melalui login, pembuatan/perubahan pesanan staging, atau batas pekerja/unit. |
| Petugas ZIZWAF | Belum ada akun UAT terpisah | Source PR #320 membatasi pencatatan transaksi, identitas, nilai, dan tanda terima; migration memperbarui `assert_donation_admin` | Belum dibuktikan melalui login dan pencatatan transaksi staging; pengelolaan kampanye/asset tetap di luar izin Pegawai. |
| Pegawai HRIS / UKS | Belum ada akun Pegawai aktif pada VQE; empat rekaman pegawai belum tertaut saat pemeriksaan 11 Desember | Source PR #320 memberi akses Pegawai yang terbatas ke daftar pegawai dan presensi diri; UKS/Healthcare tetap Admin/SuperAdmin | Belum dibuktikan simpan-baca presensi dengan akun tertaut, penolakan rekaman pegawai lain, atau alur staf UKS (yang memang di luar cakupan role). |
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
4. **Pegawai per bagian:** role generik `Pegawai` dan izin minimal per akun sudah ada di source PR #320. Buat akun sintetis VQE terpisah untuk HRIS, Koperasi, Laundry, dan ZIZWAF; tautkan relasi yang diperlukan, lalu verifikasi simpan-baca, penolakan lintas rekaman, serta batas tindakan pada UI, route, RPC/RLS, dan tenant. Jangan menganggap batas tenant sebagai batas kasir/unit; UKS tidak termasuk cakupan role ini.
5. **Uji negatif:** setiap role mencoba tab dan endpoint lintas-modul, ID tenant lain, relasi santri lain, dan tindakan di luar cakupan. Hasil yang benar adalah penolakan tanpa kebocoran isi data. Simpan-baca dan pemulihan satu override tab Ustadz sudah lulus di UI Admin; akses tab dari sesi Ustadz dan penolakan API langsung tetap perlu dibuktikan.
6. **Pembersihan:** catat ID setiap fixture sintetis dan bersihkan akun/record uji setelah bukti UAT disimpan. Jangan menyentuh Production.

## Gerbang UAT role Pegawai per bagian

Role `Pegawai` sudah menjadi bagian dari source PR #320 dengan akses default-deny. Sebelum menandai UAT operasionalnya selesai:

- buat akun sintetis VQE dengan satu modul yang diperlukan saja, lalu verifikasi simpan-baca izin setelah login ulang;
- tautkan akun HRIS ke satu rekaman pegawai sintetis sebelum menguji data HRIS/kehadiran; pastikan akun tidak tertaut gagal-aman dan hanya dapat mencatat kehadirannya sendiri;
- uji izin API/RPC secara langsung untuk setiap modul, tindakan, dan kelompok data yang diberikan serta ditolak;
- buktikan batas data dan pencabutan akses untuk Koperasi, Laundry, dan ZIZWAF; jangan menganggap batas tenant sama dengan batas kasir atau unit;
- jangan memberi akses Pegawai ke UKS/Healthcare melalui konfigurasi karena modul itu berada di luar batas role pada source ini.

Saat pemeriksaan, Supabase CLI tidak tersedia di PATH workspace sehingga replay migration lokal belum dapat dilakukan. Proyek Production PTSAS tidak digunakan untuk uji ini.

## Langkah langsung berikutnya

Langkah UAT role berikutnya adalah membuat akun Pegawai sintetis di VQE untuk HRIS dan mengaitkannya ke salah satu rekaman pegawai sintetis yang belum tertaut. Setelah alur HRIS lulus, lakukan UAT terpisah untuk Koperasi/Kantin, Laundry, dan ZIZWAF. Jangan menandai role Pegawai siap UKS; aksesnya memang tidak termasuk batas role PR #320.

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
4. Pada snapshot 30 November, role Pegawai belum tersedia. Per 11 Desember role Pegawai sudah ada di source PR #320; UAT per bagian dan verifikasi scope masih belum selesai. UKS/Healthcare tetap di luar batas role Pegawai.
5. UAT seluruh modul, role, tenant, simpan-baca, dan seluruh jalur API masih belum tuntas. UAT ini tidak membuktikan Production, backup/restore Production, atau paritas seluruh submodul.

### UAT simpan-baca setoran dan pembaruan leaderboard — preview PR #320 — 30 November 2026

- Sesi Ustadz sintetis pada preview PR #320 digunakan untuk menguji satu setoran baru di VQE. Catatan diberi penanda `UAT sintetis PR #320 — validasi setoran dan katalog ayat.`; tidak ada data Production yang digunakan.
- Form hanya menawarkan santri di halaqah yang ditugaskan. Surah dipilih dari katalog Al-Qur'an dan ayat akhir dibatasi menurut surah serta ayat awal.
- Setelah disimpan, setoran terbaca kembali di riwayat; ringkasan aktivitas diperbarui dan leaderboard menampilkan dua peserta dengan 25 ayat unik dibanding 5 ayat unik. Peringkat memakai ayat unik yang dihafal, bukan jumlah setoran.
- Tidak ada error konsol yang teramati pada alur ini. Bukti ini mencakup satu skenario simpan-baca Ustadz dalam satu tenant staging; belum membuktikan penolakan request langsung lintas halaqah atau tenant.
- Record sintetis sengaja dipertahankan di VQE untuk skenario UAT berikutnya; jangan salin ke Production. Tidak ada konfigurasi, izin, migrasi, atau data Production yang diubah.



### UAT pembatasan tab Tahfidz setelah login ulang — 13 Desember 2026

Catatan ini memperbarui gerbang UAT yang pada addendum sebelumnya menyebut visibilitas tab setelah login ulang belum dibuktikan.

| Langkah | Hasil |
| --- | --- |
| Admin pada preview PR #320 menyimpan pembatasan Tahfidz → Pencapaian Tahfidz untuk akun Ustadz sintetis. | Editor izin memuat ulang keadaan tersimpan: 16/17 izin aktif dan tab ditandai dibatasi untuk akun tersebut. |
| Sesi Ustadz yang sudah terbuka diperiksa, lalu akun keluar dan masuk kembali pada preview yang sama. | Sebelum sesi diperbarui, tab masih terlihat saat digulir. Setelah login ulang, tab Pencapaian Tahfidz tidak tampil. Ini menunjukkan perubahan terlihat pada sesi baru; jangan mengandalkan tampilan tab sebagai satu-satunya lapisan keamanan. |
| Admin menghapus override uji dan mengembalikan izin ke bawaan peran. | Override tab sementara dipulihkan. Pemeriksaan baca-saja setelahnya tidak menemukan override tahfidz.tab.badges; pembatasan field tahfidz.field.recorded-by=false tetap merupakan keadaan awal yang dipertahankan. |

UAT ini membuktikan satu siklus simpan-baca, pemutakhiran sesi Ustadz setelah login ulang, dan pemulihan override pada satu akun di VQE staging. Ini belum membuktikan penolakan endpoint ketika dipanggil langsung, seluruh izin, modul/role lain, isolasi tenant lintas akun, atau kesiapan Production. Tidak ada perubahan Production. Bukti CI untuk matriks izin dan route/API tetap terpisah dari UAT antarmuka ini.

### Revalidasi Halaqah Saya — 13 Desember 2026

Pada head PR #320 `913a473d51829a184dc172e7f2891b73931c22d8`, regression test pada `scripts/test-api-auth-tenant.mjs` membuktikan akun Santri menerima halaqah aktif dari roster yang sudah dibatasi ketika agregat dasbor tidak tersedia, dan tidak menerima daftar halaqah saat izin tab ditolak. [CI run 49089808710](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49089808710) lulus 3/3 job, termasuk tes API/tenant. UAT browser pada deployment Hostinger terbaru belum dijalankan. Tidak ada perubahan database VQE atau PTSAS.
