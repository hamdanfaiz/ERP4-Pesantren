# Audit Statis Runtime Firebase — 29 November 2026

## Ringkasan

Pada source worktree ini, **graph runtime frontend dan server yang aktif lulus pemeriksaan tanpa Firebase SDK atau Firebase Admin**. Itu membuktikan aplikasi yang dibangun dari entry point saat ini memakai jalur Supabase; itu **belum membuktikan** staging dan Production menggunakan build/configuration yang sama, atau seluruh pohon source bebas referensi dan layar legacy.

Repository masih menyimpan layar/helper lama yang mengimpor Firebase, file shim yang menolak akses, serta istilah historis untuk asal data. File itu tidak tercapai dari graph runtime yang diuji. Tidak dihapus pada audit ini karena sebagian layar legacy dapat menjadi referensi kesetaraan fitur dan pengguna meminta seluruh fungsi tetap dipertahankan.

## Source dan cakupan pemeriksaan

- Checkout: `codex/rbac-user-feature-hierarchy-20261129`, HEAD `fd949888cbb98f93c6faea1cb01f875bc9f172b0`, worktree memiliki perubahan lokal yang belum di-commit.
- Uji runtime `npm run test:supabase-runtime-no-firebase` menelusuri graph import dari `src/main.tsx` dan `server.ts`; hasilnya 191 modul aktif diperiksa dan tidak ada Firebase package di graph atau manifest.
- Uji yang sama memastikan 26 route Supabase, 26 route impor lama yang ditutup, serta kebijakan browser persistence: tidak ada write aktif ke `localStorage`; `sessionStorage` dibatasi untuk sesi Supabase Auth dan kunci idempotensi sementara.
- `npm run build` sukses. `vite.config.ts` memeriksa browser bundle agar modul `firebase` atau `@firebase` tidak bisa masuk.
- `package.json` tidak mencantumkan dependency Firebase. `server.ts` tidak lagi memuat Firebase Admin, `initializeApp`, `getFirestore`, atau endpoint impor Firestore yang dapat dibuka dengan flag.

Pemeriksaan di atas adalah statis/lokal. Audit ini tidak menjalankan browser, login, query database, perubahan flag, migrasi, atau deployment.

## Sisa referensi di repository

| Kategori | Bukti source | Makna |
| --- | --- | --- |
| Shim/kompatibilitas yang menolak operasi | `src/firebase.ts`, `src/firebaseFirestoreDisabled.ts`, `src/firebaseUtils.ts`; alias Vite pada `vite.config.ts` | Ada referensi SDK dan jalur stub; graph guard memastikan entry point aplikasi tidak mencapainya. Alias Firestore menunjuk ke stub yang melempar error, bukan Firebase SDK. |
| Layar lama yang tersisa | `src/pages/*Legacy.tsx` | Sebagian file masih mengimpor Firebase. Uji graph aktif menunjukkan file itu tidak masuk runtime yang diuji. Port fitur yang masih diwajibkan sebelum memensiunkan halaman; jangan menjadikannya fallback. |
| Komponen Firebase yang tidak ditemukan pemakaiannya pada baseline HEAD | Versi baseline HEAD memuat `UnitHierarchyTree.tsx` dengan `onSnapshot(collection(db, 'units'))` dan `UnitRegistrationForm.tsx` dengan `getDocs`/`addDoc` untuk koleksi `units`; pencarian pemanggil tidak menemukan import aktif. Keduanya kini dihapus hanya pada worktree lokal. | Penghapusan menghilangkan kode dorman tanpa mengubah database. Kesetaraan perilaku hierarki unit belum diputuskan; jangan memulihkan komponen Firebase. |
| Service lama | `src/services/onboardingService.ts`, `src/services/ppdbIntegrationService.ts` | Masih berisi impor Firebase; tidak ditemukan pada graph aktif yang diuji. |
| Provenance/import historis | Migrasi dan helper Supabase memakai nilai seperti `legacy_firestore` atau menerima snapshot yang disiapkan sebelumnya | Ini metadata/adapter Supabase untuk kompatibilitas data historis, bukan koneksi live ke Firestore. Guard runtime memastikan endpoint impor lama tertutup. |
| Penjaga build dan kebijakan pesan | `vite.config.ts`, `scripts/test-supabase-runtime-no-firebase.mjs`, `.github/workflows/supabase-db-tests.yml`, regex sanitasi error | Referensi Firebase disengaja sebagai pemeriksaan larangan, bukan dependency aplikasi. |

### Pemeriksaan tambahan — 30 November 2026

- Snapshot awal pencarian literal terhadap pola import Firebase pada `src` menemukan 22 file; hasilnya berada pada kategori residu di atas (layar lama, komponen, service, dan helper). Angka itu mendahului penghapusan dua komponen unit yang tercatat pada pembaruan berikutnya.
- Pada snapshot tersebut, pencarian seluruh source untuk `UnitHierarchyTree` dan `UnitRegistrationForm` hanya menemukan deklarasi/isi kedua komponen, tanpa pemanggil lain. Keduanya mengakses Firestore dan kemudian dihapus dari worktree lokal; fitur hierarki organisasi yang pernah digambarkan di sana tetap perlu ditinjau secara terpisah.
- Setelah build lokal, pencarian literal pada `dist` tidak menemukan marker paket `firebase/firestore`, `firebase/auth`, `firebase-admin`, atau `@firebase/`. Pemeriksaan marker ini melengkapi graph test, tetapi tidak menggantikan pemeriksaan artifact deployment atau setiap jalur dinamis.
- Pemeriksaan tambahan ini bersifat baca-saja. Tidak ada source runtime, data, konfigurasi environment, atau deployment yang diubah.

Karena residu tersebut, klaim yang tepat adalah **runtime aktif lokal bebas Firebase**, bukan “seluruh repository tidak mengandung Firebase”.

## Status perpindahan per environment

- **Source lokal:** graph runtime Supabase-only dan build lulus pada checkout di atas.
- **VQE staging dan PTSAS Production:** audit ini tidak memeriksa artifact, env, URL, flag, atau runtime aktual. Snapshot migration Production pada dokumen rekonsiliasi tetap harus dibaca bersama bukti DDL dan runbook promosi; parity metadata sendiri bukan bukti parity DDL.
- **Uji integrasi lokal:** `npm run test:api:auth-tenant` tidak berjalan karena perintah `supabase` tidak tersedia di `PATH`; Docker CLI juga tidak ditemukan. PgTAP dan test HTTP yang memerlukan stack lokal belum dibuktikan dalam sesi audit ini.
- **Tidak ada perubahan cloud:** tidak ada query database, penulisan row, migrasi, aktivasi flag, commit, push, atau deployment.

## Tindak lanjut

1. Pertahankan test graph aktif, pemeriksaan package manifest, bundle guard, dan smoke test image produksi pada CI.
2. Cocokkan tiap layar `*Legacy` dengan tab/aksi pada halaman Supabase dan referensi AI Studio. Arsipkan atau hapus file legacy hanya setelah parity fitur dan route teruji; jangan memulihkan Firebase sebagai fallback.
3. Jalankan Supabase CLI + Docker pada lingkungan lokal terisolasi untuk pgTAP dan HTTP integration test. Uji harus memakai fixture sintetis dan cleanup yang terverifikasi.
4. Verifikasi artifact/config staging secara terpisah; sebelum promosi Production, backend owner tetap perlu merekonsiliasi DDL dan urutan migrasi serta menyerahkan bukti backup/restore yang dapat dipulihkan.

## Kesimpulan

Cutover **runtime source aktif** sudah terbukti oleh graph check, build, dan dependency guard pada lokal. Target yang lebih luas—menghapus semua source legacy tanpa kehilangan fitur, membuktikan deployment staging/Production, menjalankan integration/UAT menyeluruh, dan menyelesaikan gerbang Production—belum terpenuhi. Audit ini tidak menyatakan aplikasi siap Go Live.

### Pembaruan sumber residu — 30 November 2026

Pemeriksaan worktree lanjutan memperbarui beberapa catatan snapshot di atas:

- `src/components/UnitHierarchyTree.tsx` dan `src/components/UnitRegistrationForm.tsx` sudah dihapus dari worktree lokal setelah pencarian pemanggil tidak menemukan import lain. Penghapusan belum di-commit dan tidak mengubah database/data Firestore.
- Walaupun kedua komponen lama tidak dipakai, hierarki **organisasi** belum terbukti setara di Supabase. `public.organization_units` pada `supabase/migrations/20270126000000_tenant_enterprise_units.sql` hanya menyimpan kode, nama, jenis, lokasi, dan status; tidak ada kolom relasi induk-anak. Relasi Gedung → Kamar adalah hierarki referensi asrama yang terpisah melalui `parent_id` pada Master Data.
- Batas kebutuhan produk perlu dibedakan dari kemampuan lama: `AI_STUDIO_REFERENCE_PARITY_AUDIT_2026-10-31.md` dan `MODULE_OWNERSHIP_CHECKPOINT_2026-11-01.md` menempatkan Yayasan/unit pesantren-sekolah pada Manajemen Multi-Unit dan menyebut registri unit, tetapi tidak menetapkan aturan induk-anak atau pewarisan akses/data. Karena itu, hierarki organisasi berstatus **Unknown / Requires Verification**, bukan gap spesifikasi yang sudah disetujui.
- Kode lama membuktikan pernah ada pilihan “Parent Unit / Child / Sub-Unit” dan penyimpanan `parentUnitId` di `UnitRegistrationForm.tsx`; itu bukan bukti bahwa alurnya aman atau masih menjadi persyaratan. `UnitHierarchyTree.tsx` membaca `collection(db, 'units')` secara langsung dengan `onSnapshot` tanpa tenant filter. Jangan memulihkan kedua komponen Firebase sebagai solusi; bila kebutuhan hierarki dikonfirmasi, desain pengganti harus memakai relasi tenant-scoped, memvalidasi jenis unit induk/anak, mencegah siklus, dan menetapkan cakupan data/izin turunannya.
- Snapshot sebelum pembersihan menemukan **16 file dengan import langsung Firebase SDK/Admin** dan **20 file dengan referensi helper/adapter Firebase** di bawah `src`. Pencarian ulang setelah tiga komponen tidak terpakai dipensiunkan menemukan **13 file dengan import langsung** dan 30 file dengan string `firebase`/`firestore` (yang lebih luas juga menghitung shim, tes, komentar, provenance arsip, dan kontrak impor). Tidak satu pun dari 13 file langsung masuk graph runtime aktif yang diperiksa, tetapi residu ini berarti source tree belum sepenuhnya Firebase-free.
- Layar Supabase dengan nama modul serupa sudah ada, namun itu sendiri tidak membuktikan parity seluruh tab/aksi. PPDB, misalnya, masih memiliki gap jadwal wawancara yang didokumentasikan di `docs/active/00_PRODUCT/PPDB_SUPABASE_FEATURE_PARITY_AUDIT_2026-11-30.md`; beberapa submodul General Affairs juga belum dipindahkan menurut status runtime.
- Pemeriksaan ulang ini statis pada source lokal. `npm run test:supabase-runtime-no-firebase`, `npm run lint`, dan `npm run build` sebelumnya lulus setelah dua file tersebut dihapus. Tidak ada database, feature flag, staging, Production, commit, push, atau deployment yang diubah.

Dengan demikian, pernyataan yang dapat dipertahankan tetap **runtime aktif source lokal bebas Firebase**. Penghapusan total residu repository harus menunggu inventaris parity layar legacy, termasuk hierarki unit dan submodul yang belum tersedia.

| Jalur lama di source | Halaman/runtime Supabase aktif yang memegang modul | Status parity pada audit ini |
| --- | --- | --- |
| `AcademicManagerLegacy.tsx` | `SupabaseAcademicManager.tsx`, `SupabaseAcademicPortal.tsx` | Pengganti aktif ada; setiap subtab/tindakan legacy belum dibandingkan satu per satu. |
| `AlumniManagerLegacy.tsx` | `SupabaseAlumniManager.tsx` | Pengganti aktif ada; kegiatan/fitur lama perlu pemeriksaan parity per aksi. |
| `BoardingManagerLegacy.tsx` | `SupabaseBoardingManager.tsx` dan layar submodul Asrama | Pengganti aktif ada; keberadaan layar tidak menyatakan semua operasi legacy tersedia. |
| `CBTStudentDashboardLegacy.tsx` | `SupabaseCBTStudentDashboard.tsx` | Portal aktif ada; alur peserta tetap memerlukan UAT browser simpan–kumpulkan–hasil. |
| `CommunicationHubLegacy.tsx` | `SupabaseCommunicationHub.tsx` | Pengganti aktif ada; cakupan notifikasi/pengiriman eksternal harus dibedakan dari pencatatan internal. |
| `DashboardLegacy.tsx` | `SupabaseDashboardOverview.tsx` | Ringkasan aktif ada; agregat tenant bukan pengganti setiap widget lama tanpa pembandingan sumber. |
| `DonationManagerLegacy.tsx` | `SupabaseDonationManager.tsx` | Pengganti operasional ada; pembayaran publik/berulang dan posting jurnal belum menjadi runtime. |
| `FinanceManagerLegacy.tsx` | `SupabaseFinanceManager.tsx`, `SupabaseFinanceBudgetManager.tsx` | Pengganti operasional ada; GL double-entry belum ditemukan pada assessment Finance V1.1. |
| `GeneralAffairManagerLegacy.tsx` | `SupabaseGeneralAffairManager.tsx`, `SupabaseGeneralAffairsAssets.tsx` | Parsial: procurement, armada, housekeeping, dapur, dan beberapa alur GA lain belum memiliki runtime yang dibuktikan. |
| `HealthcareManagerLegacy.tsx` | `SupabaseHealthcareManager.tsx` | Pengganti UKS ada; UAT dan seluruh lintasan akses tenant tetap terpisah. |
| `LibraryManagerLegacy.tsx` | `SupabaseLibraryManager.tsx` | Pengganti aktif ada; statistik/media contoh lama tidak otomatis menjadi data nyata yang sudah dimigrasikan. |
| `LMSManagerLegacy.tsx` | `SupabaseLMSManager.tsx` | Pengganti aktif ada; peer review lama dengan identitas contoh tidak dipindahkan sebagai catatan nyata. |
| `MarketplaceManagerLegacy.tsx` | `SupabaseMarketplaceManager.tsx` | Pengganti aktif ada; checkout/provider eksternal tidak boleh dianggap aktif dari UI legacy. |
| `PPDBManagerLegacy.tsx` | `SupabasePpdbManager.tsx` melalui `src/App.tsx` | Parsial: papan wawancara/penugasan pewawancara belum tersedia; audit PPDB juga mencatat keterbatasan status WhatsApp dan bukti kuitansi. |

Tabel ini adalah daftar prioritas pembandingan, bukan sertifikat parity. `BulkOperationsModal.tsx`, `CRUD/GenericCRUD.tsx`, dan `FacilityBookingLegacy.tsx` pada awalnya tidak memiliki caller aplikasi selain ekspor/deklarasi. Ketiganya sudah dipensiunkan setelah pencarian seluruh repository dan pembuktian pengganti Supabase untuk pemesanan fasilitas. Service onboarding/PPDB lama tetap berada pada jalur halaman/modal legacy. Untuk residu lain, tinjau aksi yang benar-benar dipakai dan tandai `Already Implemented`, `Needs Optimization`, `Needs Integration`, `Needs Extension`, atau `Unknown` berdasarkan bukti kode/test—bukan nama modul saja.

### Inventaris eksplisit seluruh import Firebase langsung — 30 November 2026

Pencarian `rg -l 'firebase/|firebase-admin|@firebase/' src` setelah pembersihan menemukan 13 file. Graph aktif dari `src/main.tsx` dan `server.ts` tetap lulus guard tanpa satu pun file tersebut. Inventaris ini memisahkan adanya kode legacy dari pemakaian runtime:

| File dengan import langsung | Pengganti/pemilik aktif atau hubungan pemakaian | Tindak lanjut sebelum residu dihapus |
|---|---|---|
| `src/firebaseUtils.ts` | Helper operasional Firestore yang dipakai oleh halaman legacy. | Hapus setelah semua importer lama sudah dipensiunkan dan pemeriksaan source-tree memastikan tidak ada caller tersisa. |
| `src/pages/AlumniManagerLegacy.tsx` | `src/pages/SupabaseAlumniManager.tsx`. | Bandingkan aksi/kegiatan alumni lama dengan pengganti, lalu pastikan seluruh operasi yang dipertahankan punya API tenant Supabase. |
| `src/pages/CBTStudentDashboardLegacy.tsx` | `src/pages/SupabaseCBTStudentDashboard.tsx`. | Selesaikan UAT peserta (mulai, autosave, kumpulkan, hasil) sebelum menutup referensi lama. |
| `src/services/onboardingService.ts` | Diimpor `src/utils/syncData.ts` dan `PPDBOnboardingModal.tsx`, yang berada di alur legacy PPDB; PPDB Supabase menjadi pemilik alur onboarding aktif. | Bandingkan pemindahan kandidat diterima, relasi keluarga, penempatan, serta idempotensi terhadap transaksi Supabase; hapus utilitas lama setelah caller legacy tidak ada. |
| `src/pages/DashboardLegacy.tsx` | `src/pages/SupabaseDashboardOverview.tsx`. | Cocokkan sumber metrik dan cakupan role/tenant; jangan mempertahankan agregasi Firestore di produk. |
| `src/services/ppdbIntegrationService.ts` | Diimpor halaman/modal PPDB legacy dan `PPDBReceiptModal.tsx`; PPDB Supabase dan Finance Supabase memegang fungsi operasional aktif. | Audit satu per satu sinkronisasi CBT, tagihan/pembayaran, kuitansi, asesmen agama, dan undangan; fitur yang belum ada dicatat sebagai gap sebelum service dihapus. |
| `src/pages/DonationManagerLegacy.tsx` | `src/pages/SupabaseDonationManager.tsx`. | Verifikasi lifecycle donasi/wakaf serta hubungan Finance pada pengganti, termasuk batas antara pencatatan donasi dan posting GL. |
| `src/pages/FinanceManagerLegacy.tsx` | `src/pages/SupabaseFinanceManager.tsx` dan `src/pages/SupabaseFinanceBudgetManager.tsx`. | Finance operasional aktif; audit assessment terpisah menyatakan belum ada double-entry GL. Jangan mem-port ledger Firestore atau mengganti `finance_ledger`. |
| `src/pages/GeneralAffairManagerLegacy.tsx` | `src/pages/SupabaseGeneralAffairManager.tsx` dan `src/pages/SupabaseGeneralAffairsAssets.tsx`. | Parity masih parsial untuk procurement, armada, housekeeping, dapur, dan alur GA lain; pertahankan sebagai referensi sampai pemetaan per aksi selesai. |
| `src/pages/LibraryManagerLegacy.tsx` | `src/pages/SupabaseLibraryManager.tsx`. | Pastikan peminjaman, pengembalian, denda, inventaris, dan lampiran yang tetap diperlukan sudah tenant-scoped di Supabase. |
| `src/pages/LMSManagerLegacy.tsx` | `src/pages/SupabaseLMSManager.tsx`. | Cocokkan pembelajaran, tugas, nilai, diskusi/peer review, serta hak akses; identitas dan data contoh lama bukan bukti migrasi. |
| `src/pages/MarketplaceManagerLegacy.tsx` | `src/pages/SupabaseMarketplaceManager.tsx`. | Audit stok, pesanan, pembayaran dan fulfillment; integrasi provider eksternal tidak boleh dianggap siap hanya karena UI legacy memilikinya. |
| `src/pages/PPDBManagerLegacy.tsx` | `src/pages/SupabasePpdbManager.tsx`. | Parity audit sudah mencatat gap wawancara/pewawancara serta keterbatasan WhatsApp/kuitansi; port atau putuskan tiap gap sebelum penghapusan. |

Pencarian seluruh repository pada 30 November menunjukkan `BulkOperationsModal` hanya memiliki deklarasi; `GenericCRUD` hanya memiliki deklarasi dan ekspor barrel; dan `FacilityBookingLegacy` hanya memiliki deklarasi. Tidak ditemukan caller atau string import di luar file-file itu. Ketiganya telah dihapus dari worktree: dua komponen generik tidak dipakai produk aktif, sedangkan pemesanan aktif dimuat lewat `src/components/FacilityBooking.tsx` → `SupabaseFacilityBooking.tsx`, dengan create/update/cancel, referensi fasilitas, konflik jadwal, dan API tenant. Penghapusan ini tidak mengubah perilaku runtime aktif. Dua service PPDB masih punya caller internal, tetapi seluruh caller yang ditemukan berada pada halaman/modal/utilitas legacy.

**Langkah penyelesaian:** jangan menghapus sisa 13 file sekaligus. Graph aplikasi yang aktif sudah Supabase-only, tetapi fitur legacy yang belum dipetakan perlu direkonsiliasi terhadap referensi produk dan diberi status capability. Setelah pembandingan per aksi selesai, hapus file yang benar-benar tidak terpakai dan port capability yang tetap dibutuhkan ke API Supabase tenant-scoped; jangan menambahkan Firebase sebagai kompatibilitas runtime. Karena source ini bukan package library yang dipublikasikan, pencarian lintas repo menjadi catatan risiko, bukan alasan untuk menahan seluruh cutover.

### Verifikasi ulang — 30 November 2026

`npm run test:supabase-runtime-no-firebase` dijalankan kembali pada HEAD `fd949888cbb98f93c6faea1cb01f875bc9f172b0` dan lulus. Output memverifikasi 191 modul dari entry frontend `src/main.tsx` dan `server.ts`, 26 route Supabase, 26 route impor lama tertutup, tidak adanya dependency Firebase pada manifest, serta kebijakan persistence browser. Hasil ini memperkuat klaim **runtime aktif lokal bebas Firebase** saja; ia tidak membuktikan ketiadaan semua referensi Firebase di seluruh source, parity fitur legacy, atau konfigurasi/runtime staging dan Production.

### Pengetatan guard impor source — 30 November 2026

- Tiga belas file legacy/helper yang sebelumnya mengimpor langsung paket `firebase/firestore` sekarang menunjuk ke `src/firebaseFirestoreDisabled.ts`, shim yang selalu menolak operasi. `update_ga_imports.py` juga diperbarui agar tidak menambahkan kembali impor paket Firestore.
- `scripts/test-supabase-runtime-no-firebase.mjs` kini memindai seluruh 273 file source dan menolak import/require/dynamic import dari `firebase`, `firebase-admin`, atau `@firebase`, selain memeriksa graph runtime aktif. Hasil terbaru: 191 modul aktif; semua 273 berkas bebas dari impor paket Firebase; manifest tidak memasang paket Firebase; alias Vite untuk `firebase/firestore` telah dihapus; 26 route Supabase dan 26 route legacy tetap tertutup.
- `npm run lint`, `npm run build`, `npm run test:supabase-runtime-no-firebase`, dan `git diff --check` lulus. Build lokal tetap memberi peringatan chunk `react-pdf.browser` sekitar 1,46 MB dan komentar anotasi Zod.
- Ini menghapus ketergantungan pada **paket SDK Firebase**, tetapi belum menghapus seluruh istilah/adapter/kode legacy berbentuk Firestore: `src/firebase.ts`, `src/firebaseFirestoreDisabled.ts`, `src/firebaseUtils.ts`, `src/tenantDataContracts.ts`, dan layar `*Legacy` masih ada. Kode itu berada di luar graph runtime aktif dan tidak menyediakan koneksi Firebase yang berfungsi. Fitur layar legacy perlu ditutup melalui pemetaan parity dan pengujian sebelum kode tersebut dipensiunkan; perubahan ini tidak boleh disebut sebagai parity seluruh fitur.
- Browser staging utama terlihat masuk sebagai Ustadz UAT dan menyatakan peer review sintetis telah disetujui. Preview PR #320 yang sedang menjadi kandidat UAT masih menampilkan halaman login; UAT Santri pada preview tersebut belum terbukti. Tidak ada database, fixture, Production, feature flag, deployment, PR, commit, atau push yang diubah pada pekerjaan lokal ini.

### Revalidasi otomatis pada PR #320 — 13 Desember 2026

Pada head PR `4f5aa2c111b400344f339a96fa4dcc735c63875d`, [CI run 49088035875](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49088035875) lulus 3/3 job. Uji `scripts/test-supabase-runtime-no-firebase.mjs` yang dijalankan CI memindai semua berkas JavaScript/TypeScript di bawah `src/` dan memastikan: tidak ada import/export/require/dynamic import paket `firebase`, `firebase-admin`, atau `@firebase`; tidak ada URL endpoint layanan Firebase di source; tidak ada paket tersebut pada `dependencies` atau `devDependencies`; dan entry runtime frontend/server tidak mencapai shim Firebase maupun halaman `*Legacy`. Berkas konfigurasi dan aturan Firebase di root juga tidak ada. Smoke test produksi terpasang dan uji instalasi pelanggan pada run yang sama lulus.

Dengan demikian, hitungan 13 file dengan import langsung yang dicatat pada snapshot 30 November bersifat historis dan sudah tidak berlaku untuk head ini: **import paket Firebase saat ini 0 menurut guard source CI**. Repository masih memiliki nama file/istilah historis dan shim fail-closed seperti `src/firebase.ts`, `src/firebaseFirestoreDisabled.ts`, dan `src/firebaseUtils.ts`; itu bukan SDK atau koneksi aktif. Audit ini tidak membuktikan paritas seluruh fitur legacy, konfigurasi/artifact VQE atau Production, maupun kesetaraan schema Production.