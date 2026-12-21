# Checkpoint V2 — visualisasi laporan keuangan

## Cakupan

- Mengacu pada [Goal V2](GOAL_V2_COMPETITIVE_ADVANCEMENT.md) dan [PRD V2](../02_PRODUCT/PRD_V2_COMPETITIVE_GAP.md).
- Pratinjau laporan menampilkan posisi keuangan dan kinerja periode dari hasil API laporan yang sama. Angka tetap berupa rupiah integer dan mendukung saldo negatif.
- Pratinjau aktif diperbarui setiap 30 detik saat tab terlihat, serta dapat diperbarui manual. Waktu baca terakhir ditampilkan. Laporan tersimpan tetap memakai snapshot.
- Tidak ada perubahan skema, jurnal, data, flag runtime, atau konfigurasi lingkungan.

## Verifikasi

- `npm run lint`, `npm run test:accounting-report-export`, dan `npm run build` dijalankan secara lokal.
- Pengujian mencakup angka besar, nilai negatif, nilai nol, input tidak valid, render ringkasan dan keadaan tanpa akun.
- UAT browser dengan akun dan data staging masih diperlukan untuk memeriksa izin, filter, perubahan setelah posting, serta keterbacaan tampilan. Hasil lokal belum membuktikan alur database staging.

## Kelanjutan

1. Verifikasi pratinjau dengan jurnal sintetis terposting dan pembalikan pada lingkungan uji yang disetujui. Pastikan laporan tersimpan tetap stabil.
2. Periksa kesesuaian visual PDF/Excel, identitas lembaga dan templat cetak terhadap Goal V2.
3. Lanjutkan rapor, surat, kartu dan gap operasional berdasarkan bukti yang tercatat. Pertahankan konsumen `finance_ledger` dan transaksi lama.
4. Catat hasil CI dan UAT per tahap sebelum menyatakan goal selesai.
