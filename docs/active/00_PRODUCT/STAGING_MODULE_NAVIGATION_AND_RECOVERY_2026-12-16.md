# Pemeriksaan navigasi dan pemulihan versi 16 Desember 2026

## Temuan staging

- Pada sesi Admin UAT VQE, setelah memuat ulang halaman, 25 menu utama termasuk Ringkasan dapat dibuka. Sebanyak 143 pilihan tab yang terdeteksi dapat dipilih, termasuk tab pada panel referensi yang dibuka. Tidak ditemukan pesan modul tidak tersedia selama navigasi ini. Beberapa layar seperti Penerimaan Santri dan Manajemen Pengguna menggunakan kontrol selain tab yang diperiksa. Pemeriksaan ini belum membuktikan seluruh aksi simpan atau semua peran.
- Tab browser yang telah memuat versi lama mengalami kegagalan impor modul Asrama. Permintaan berkas lama memperoleh HTML aplikasi dengan status 200. Setelah halaman dimuat ulang, Asrama terbuka pada versi terkini.
- Sebagian tab referensi bersarang baru terlihat setelah tab induknya dipilih. Pemeriksaan hanya menghitung tab yang benar-benar tersedia pada layar terkait.

## Perbaikan kandidat

- `src/server/staticApplication.ts` memberikan `no-cache` pada halaman aplikasi, cache immutable pada aset dengan nama ber-hash, dan 404 tanpa cache untuk aset yang sudah tidak tersedia.
- `src/components/moduleLoadError.ts` membedakan kegagalan pemuatan modul. `src/components/ModuleErrorBoundary.tsx` menawarkan pemuatan ulang dengan peringatan perubahan yang belum disimpan. Tidak ada pemuatan ulang otomatis.
- `scripts/test-static-module-recovery.ts` memeriksa klasifikasi error dan respons HTTP dengan aplikasi Express lokal serta berkas sintetis. Tes tercakup dalam workflow CI.

## Validasi dan batas

- Lulus lokal: `test:static-module-recovery`, `test:ci-coverage` (98 skrip), `test:supabase-runtime-no-firebase`, `test:rbac-permissions`, `lint`, `build`, dan `git diff --check`.
- Hostinger staging melayani commit dd08536. Sidik build cocok dengan build lokal. Respons HTML memakai no-cache dan aset yang tidak ada mengembalikan 404 no-store. Asrama terbuka setelah pemuatan ulang. Pemeriksaan ulang pada build terbaru mencakup 25 menu dan 143 pilihan tab tanpa pesan modul tidak tersedia. Production tidak diubah.
- UAT seluruh peran, seluruh aksi tulis dan tab, serta kesiapan pemulihan Production tetap memerlukan bukti terpisah.
## Uji sintetis VQE

- Uji ulang terhadap runtime lokal dari checkout kandidat dan database VQE lulus 19/19 rangkaian, termasuk RBAC, alur simpan-baca, dan Storage. Skrip mengisolasi fixture sintetis pada akhir uji. Ini mencakup skenario yang terdaftar dalam runner, belum seluruh kombinasi fitur dan peran.
- [CI aplikasi](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49608646210) lulus 3/3 pekerjaan dan [diagnostik replay](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49608646228) lulus pada head dd08536.
