# Validasi PR #320 — 10 Desember 2026

Dokumen ini mencatat pemeriksaan ulang terhadap source PR #320 pada commit `2e3b79a7451d8c4ba7b63789d8f5cba8c6950210`. Hasilnya tidak menyatakan aplikasi siap Go Live.

## Hasil validasi source

Instalasi bersih dari `package-lock.json` berhasil menambahkan 662 paket. Validasi pada source commit yang sama menghasilkan:

- `npm run lint` — lulus.
- `npm run build` — lulus; server bundle juga berhasil dibuat.
- `npm run test:rbac-permissions` — lulus untuk batas role serta izin modul, tab, tindakan, dan kolom.
- `npm run test:auth-recovery-redirect` — lulus; origin callback dibatasi pada origin yang dikonfigurasi atau diizinkan secara eksplisit.
- `npm run test:supabase-runtime-no-firebase` — lulus: 194 modul aktif diperiksa, 276 file source tidak mengimpor paket Firebase, 26 route Supabase aktif, 26 route migrasi lama tertutup, dan penyimpanan browser tidak memakai jalur persistensi Firebase.
- `npm run test:api-route-auth-policy` — lulus: 232 route API privat memerlukan autentikasi, 9 route publik dan 3 route deny-only tercantum eksplisit.
- `npm run test:ui-copy` dan `npm run test:ci-coverage` — lulus; 86 skrip uji paket tercakup dalam workflow database CI.
- CI PR #320 pada head tersebut: 3/3 job lulus.

Build memberi dua peringatan upstream yang tidak menggagalkan hasil: anotasi komentar Zod tidak dibaca Rollup dan chunk `react-pdf.browser` sekitar 1,46 MB melewati ambang 500 KB. Ukuran chunk layak dioptimalkan terpisah, tetapi bukan penghalang fungsi build saat ini.

## Cakupan izin dan batas data

Katalog serta batas peran berada di `src/rbac.ts`; editor per pengguna berada di `src/components/RoleFeaturePermissionEditor.tsx`; proyeksi snapshot HRIS berada di `src/lib/hrisPermissions.ts`; endpoint HRIS berada di `server.ts`. Uji unit dan API mencakup grant khusus, pembacaan kembali profil, penolakan grant di luar batas role, masking kontak, dan penolakan tindakan Admin-only.

HRIS membatasi query ke tenant aktif dan memproyeksikan kolom berdasarkan izin. Namun, cakupan datanya masih **seluruh direktori tenant** untuk pengguna yang diberi izin direktori. Kolom `hris_employees.linked_user_id` tersedia pada migration `supabase/migrations/20261129000000_hris_core_runtime.sql`, tetapi tidak ada jalur aplikasi saat ini yang mengisi atau memakai relasi itu. Jadi, izin HRIS pada level tab/kolom belum berarti pembatasan record ke pegawai pemilik akun. Ini tidak menunjukkan kebocoran lintas tenant; ini batas kebijakan dalam tenant yang perlu ditetapkan sebelum memberikan HRIS kepada pegawai biasa. Jangan menganggap izin direktori cocok untuk seluruh staf tanpa tinjauan peran.

## Lingkungan dan gerbang rilis

- Runtime aktif terverifikasi memakai Supabase; guard menolak jalur persistensi Firebase. Klaim ini berlaku untuk runtime aktif yang diuji, bukan penghapusan seluruh artefak historis dari repo.
- VQE staging memiliki 174/174 pasangan versi/nama migration yang cocok dengan source saat pemeriksaan baca-saja.
- PTSAS Production memiliki 100 entri ledger dibanding 174 versi source: 74 versi source belum tercatat dan 3 entri Production tidak memiliki nama. Ledger berbeda tidak membuktikan DDL Production belum diterapkan manual.
- Perbandingan DDL Production secara penuh, urutan dependency migration, serta bukti backup Production berhasil direstore belum tersedia. Tidak aman menjalankan `db push` massal hanya untuk menyamakan ledger.
- Hostinger staging utama masih menyajikan `main` pada commit `f07d362e`; preview Hostinger yang stabil untuk head PR #320 belum tersedia. Karena itu UAT antarmuka pada build yang persis sama dengan commit ini belum terbukti.

## Progress dan pekerjaan berikutnya

- **Source/runtime: 86%.** Build, lint, guard Firebase, dan validasi RBAC pada source PR telah lulus.
- **UAT, handoff, dan cutover: 62%.** Angka ini tetap karena UAT pada head yang sama dan gerbang Production belum tertutup.

Urutan kerja berikutnya:

1. Jalankan UAT simpan-baca izin dan penolakan API pada preview yang menyajikan head PR #320, untuk Admin dan role sintetis yang terdampak.
2. Tentukan kebijakan data HRIS untuk pegawai: apakah izin direktori berarti akses tenant-wide bagi staf HR, atau perlu relasi pegawai-akun dan cakupan record sendiri. Bila perlu cakupan sendiri, gunakan kolom `linked_user_id` yang tersedia setelah jalur pengelolaannya dirancang dan diuji; jangan menyimpulkan bahwa fitur itu sudah aktif.
3. Tim database menyelesaikan diff DDL Production, memeriksa urutan migration pada salinan yang mewakili Production, dan membuktikan backup/restore sebelum perubahan live.
4. Setelah gerbang di atas lulus, tinjau status PR dan rencana promosi satu per satu. Tidak ada migrasi Production, perubahan feature flag, atau deployment yang dilakukan dalam validasi ini.
