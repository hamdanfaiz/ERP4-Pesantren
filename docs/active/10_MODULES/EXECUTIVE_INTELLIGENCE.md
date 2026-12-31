# Pusat Analitik Eksekutif

**Status:** spesifikasi kemampuan yang direncanakan; bukan daftar fitur siap pakai.

## Kondisi kemampuan saat ini

Halaman `src/pages/IntelligenceManager.tsx` menunjukkan status kemampuan yang belum tersedia atau baru tersedia sebagian. Halaman itu tidak lagi menampilkan angka, prediksi, dokumen contoh, hasil pencarian, atau status sinkronisasi buatan. Ringkasan dan tren yang telah tersambung ke data berada di Dashboard serta laporan modul sumber, termasuk `src/server/supabaseDashboard.ts` dan `src/utils/dashboardFinanceTrend.ts`.

Prediksi lintas modul, scoring audio Tahfidz, gudang data, dan pencarian dokumen berbantuan AI belum dibuktikan sebagai layanan operasional pada runtime terkini. Dokumen ini mempertahankan kebutuhan tersebut sebagai sasaran produk, bukan klaim kemampuan yang sudah tersedia. Matriks penerimaan per area ada di [Register V2](../00_PRODUCT/V2_ACCEPTANCE_REGISTER.md), bagian Analitik dan AI.

## Sasaran kemampuan yang direncanakan

### 1. Analitik eksekutif lintas modul

- Gabungkan indikator keuangan, akademik, Tahfidz, PPDB dan asrama dari sumber yang memiliki kontrak agregat serta pembatasan akses yang disetujui.
- Sajikan KPI dan peringatan berbasis rentang waktu, cakupan unit dan definisi metrik yang dapat ditelusuri ke laporan sumber.
- Tandai data tidak lengkap, belum dimuat atau tidak cukup untuk membentuk indikator; jangan mengisi angka contoh sebagai nilai aktual.

### 2. Analitik Tahfidz

- Gunakan catatan setoran dan asesmen yang sah untuk memperlihatkan pola capaian.
- Scoring suara, analisis tajwid/makhraj, sinyal murajaah dan prediksi target memerlukan evaluasi model, persetujuan penggunaan suara, penjelasan batas hasil, kebijakan retensi dan hak akses sebelum dikembangkan.
- Setoran tidak boleh dianggap bukti hafal Juz tanpa asesmen yang ditetapkan lembaga.

### 3. Prediksi dan rekomendasi

- Proyeksi pendaftaran, risiko tunggakan dan optimalisasi sumber daya hanya dapat disajikan setelah sumber, periode historis, metode, validasi, bias, batas keyakinan dan aturan tindakan ditetapkan.
- Hasil prediksi harus memisahkan nilai aktual dari estimasi dan memuat tanggal data, cakupan, metode serta keterbatasannya.
- Rekomendasi tidak menjalankan perubahan transaksi atau keputusan disiplin secara otomatis.

### 4. Gudang data dan pencarian pengetahuan

- Lapisan data gabungan dan indeks pencarian dokumen perlu memakai sumber serta akses tenant yang dapat diaudit.
- Status volume, kesehatan koneksi, latensi, integrasi dan jumlah dokumen hanya berasal dari observasi layanan nyata.
- Pencarian jawaban harus mengembalikan sumber yang dapat diperiksa dan menolak hasil jika tidak ada rujukan memadai. Query SQL bebas tidak disediakan kepada pengguna produk.

## Gerbang sebelum kemampuan diaktifkan

1. Petakan sumber data, pemilik, makna setiap metrik, cakupan tenant/unit dan izin field/tindakan.
2. Tetapkan persetujuan, retensi, minimisasi data, audit akses dan penanganan permintaan koreksi/hapus sesuai jenis data.
3. Uji agregasi dan model pada data sintetis serta lingkungan uji terisolasi; ukur hasil, kesalahan, beban dan perilaku saat sumber gagal.
4. Uji penolakan akses lintas role, tenant dan unit; buktikan hasil tetap mengikuti sumber terotorisasi.
5. Lakukan UAT pemilik proses untuk definisi indikator dan cara penyajian ketidakpastian.

## Batas implementasi

Gunakan kembali Dashboard, tren keuangan, laporan modul dan sumber transaksi existing. Jangan membuat angka contoh, tabel analytics baru, layanan ETL, model AI, atau integrasi eksternal tanpa spesifikasi, persetujuan produk dan strategi kompatibilitas. Status halaman saat ini dapat berubah hanya setelah kemampuan pengganti memiliki bukti source, tes dan UAT sesuai gerbang V2.
