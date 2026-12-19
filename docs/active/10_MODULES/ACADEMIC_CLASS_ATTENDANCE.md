# Kehadiran kelas

Akademik Formal → Kehadiran Kelas mencatat Hadir, Sakit, Izin, Alfa, dan
Terlambat per santri, kelas, dan tanggal. Kehadiran kelas terpisah dari
kehadiran asrama dan jumlah kehadiran pada jurnal KBM.

1. Pilih tanggal dan kelas. Wali kelas melihat kelas yang ditugaskan pada
   semester aktif yang mencakup tanggal tersebut.
2. Tandai santri yang belum dicatat sebagai Hadir bila sesuai, lalu sesuaikan
   status masing-masing dan simpan. Koreksi status tersimpan memerlukan alasan.
3. Admin berizin dapat mengunci setelah seluruh santri aktif dicatat.
   Membuka kunci memerlukan alasan. Jika data berubah di perangkat lain, muat
   ulang sebelum menyimpan.
4. Petugas dengan izin ekspor dapat mengunduh rekap PDF atau Excel untuk
   kelas dan tanggal terpilih. Rekap hanya memuat jumlah per status.

Izin tab, daftar santri, pencatatan dan penguncian dapat diatur per akun.
Akun dengan pengaturan Akademik yang sudah dikustomisasi perlu mengaktifkan
tab dan izin ekspor baru secara eksplisit. Wali kelas memerlukan penugasan semester dan unit
yang sesuai. Pada perangkat tepercaya, kelas dan tanggal terakhir dapat
digunakan untuk mencatat santri yang belum ditandai melalui salinan luring.
Koreksi dan penguncian memerlukan koneksi. Lihat
[mode luring](../05_ARCHITECTURE/OFFLINE_RESILIENCE.md).

Kontrak database berada pada migrasi `20270707000000_academic_class_attendance.sql`
dan `20270708000000_academic_attendance_permission_opt_in.sql`. Perubahan
memakai revisi dan ID permintaan untuk menolak konflik dan mengulang permintaan
yang sama secara aman. Riwayat perubahan disimpan pada tabel peristiwa.
Uji transaksi dan isolasi tersedia di
`supabase/tests/academic_class_attendance.test.sql`.

### Tren lintas tanggal

Pilih kelas, lalu tentukan rentang hingga 31 hari pada Tren Kehadiran Kelas.
Persentase menghitung Hadir dan Terlambat terhadap seluruh status yang tercatat.
Hari tanpa catatan tidak dianggap alfa. Ekspor PDF dan Excel tersedia bagi
pengguna dengan izin ekspor. Wali kelas hanya dapat membaca kelas dan unit yang
diizinkan pada setiap tanggal dalam rentang.

API: `GET /api/academic/class-attendance-trend`. Kontrak dan pengujian isolasi
tersedia di `supabase/migrations/20270714000000_academic_class_attendance_trends.sql`
dan `supabase/tests/academic_class_attendance_trends.test.sql`.
