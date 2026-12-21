# Checkpoint V2 · Izin cetak dan ekspor akuntansi

- Izin `erp.action.export-accounting-reports` mengatur tombol cetak, PDF, Excel dan CSV pada laporan keuangan, termasuk perbandingan dan penyajian nonlaba. Izin bergantung pada tab akuntansi dan akses nominal.
- Laporan aset tetap, penggunaan dana dan rekonsiliasi donasi memakai izin yang terdaftar. Rekonsiliasi donasi tetap memerlukan izin ekspor donasi.
- Pengaturan izin pengguna menampilkan pilihan baru. Hak bawaan Admin dan SuperAdmin mengikuti kebijakan RBAC yang ada.
- Uji TypeScript, RBAC, pemeriksaan runtime, build dan Chrome lokal mencakup izin aktif, ditolak, serta pemulihan tampilan setelah izin dikembalikan.
- Ekspor dibuat di browser dari data yang sudah boleh dibaca. Pembatasan tombol tidak mencegah penyalinan data yang sudah diterima pengguna.
- Tidak ada perubahan skema, data, flag atau konfigurasi Production. UAT hasil cetak fisik dan kebijakan akses lembaga tetap memerlukan peninjauan.
