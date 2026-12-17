# Uji navigasi browser VQE, 17 Desember 2026

Uji browser pada runtime lokal dengan Supabase VQE lulus untuk 25 modul dan 125 tab standar yang terlihat. Akun Admin dan tenant dibuat khusus untuk uji, kemudian profil dan tenant disuspensi serta akun Auth diblokir oleh prosedur isolasi fixture. Jejak audit dipertahankan.

Uji menyalakan flag tampilan dan runtime pada proses lokal saja. Pendaftaran publik dinonaktifkan. Hasil ini membuktikan navigasi dan pemeriksaan kegagalan API pada konfigurasi uji, belum membuktikan seluruh aksi, semua peran, atau konfigurasi hosting. Pengaturan platform SuperAdmin diuji pada jalur lokal terisolasi dan tidak dipromosikan di VQE.

Uji pada hosting VQE sebelum perbaikan menemukan permintaan daftar santri berulang pada Data Induk. Efek React bergantung pada array tab baru setiap render. Dependensi diganti dengan nilai visibilitas tab yang stabil dan perubahan izin pengguna. Uji lokal dengan VQE lulus setelah perbaikan, termasuk pemeriksaan frekuensi permintaan. Setelah build baru diterapkan, sidik sumber dan target VQE terverifikasi. Uji browser pada hosting VQE lulus untuk 25 modul dan 125 tab standar, termasuk pemeriksaan frekuensi permintaan daftar santri.

Jalankan pengujian lokal terisolasi dengan `node scripts/test-module-navigation-browser-uat.mjs`. Untuk VQE, gunakan konfigurasi rahasia lokal yang sudah disetujui, Chrome, `ERP4_SUPABASE_TEST_TARGET=staging`, dan `ERP4_ALLOW_STAGING_MUTATIONS=true`. Penjaga target menolak proyek selain VQE. Jangan gunakan konfigurasi Production.

Untuk menguji hosting VQE, tambahkan `ERP4_NAVIGATION_HOSTED=true`. Skrip memeriksa sidik build dan target VQE sebelum membuat fixture. Pengujian hosting tidak mengubah konfigurasi flag.


## Perluasan pemeriksaan peran

Uji browser kini memeriksa menu yang terlihat saat login untuk tujuh lingkup sintetis, yaitu Ustadz, Santri, Wali Santri, serta Pegawai dengan akses terbatas ke SDM, Koperasi, Laundry, dan Donasi. Hasil lulus pada runtime lokal dengan VQE dan pada hosting staging VQE. Profil dan tenant uji disuspensi serta akun Auth diblokir setelah uji. Pemeriksaan menu ini melengkapi pengujian izin rinci yang terpisah dan belum membuktikan setiap tindakan di setiap modul.
