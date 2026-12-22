# Laporan keuangan mengikuti pilihan cakupan

Pratinjau laporan dimuat setelah pengguna memilih templat yang disetujui dan periode. Perubahan unit atau dana memuat ulang cakupan terpilih setelah jeda singkat. Pratinjau aktif tetap diperbarui setiap 30 detik selama halaman terlihat. Tombol pembaruan tersedia untuk percobaan ulang.

Laporan tersimpan tetap memakai snapshot penerbitan. Memilih laporan tersimpan membatalkan permintaan pratinjau otomatis yang belum dimulai. Jika pembaruan gagal, pencetakan, ekspor, dan penyimpanan pratinjau dibatasi sampai pembacaan berhasil.

`scripts/fixtures/financial-report-freshness.tsx` menguji pemuatan otomatis, perubahan unit, kegagalan, pemulihan, arsip dan izin ekspor pada browser sintetis. Tidak ada perubahan skema atau data Production.
