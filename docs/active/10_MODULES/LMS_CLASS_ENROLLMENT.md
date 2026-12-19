# Pendaftaran LMS per kelas

Admin dengan izin Kursus & Materi, pengelolaan pendaftaran, dan akses daftar
santri dapat memilih kursus terbit serta kelas aktif. Tekan **Tinjau pendaftaran**
untuk melihat jumlah peserta baru dan peserta yang sudah tercatat. Tekan
**Simpan pendaftaran** untuk menambahkan peserta baru. Jika anggota kelas
berubah, lakukan pratinjau lagi.

Untuk peserta yang masuk berikutnya, pilih kursus dan kelas, lalu tekan
**Periksa aturan** dan **Aktifkan**. Aturan berjalan setelah santri masuk atau
kembali aktif di kelas. Peserta yang sudah ada tetap perlu didaftarkan melalui
pratinjau. Gunakan **Nonaktifkan** untuk menghentikan pendaftaran otomatis.

Perpindahan kelas tidak menghapus pendaftaran lama. Riwayat selesai atau
keluar tetap dipertahankan. Periksa pendaftaran secara terpisah bila peserta
perlu keluar dari kursus. Batas pendaftaran sekaligus adalah 500 santri.

## Peninjauan status pendaftaran

Pada Kursus & Materi → Status pendaftaran kursus, Admin dengan izin daftar
santri dan pengelolaan pendaftaran dapat meninjau status per kursus.
Pendaftaran aktif dapat ditarik atau ditandai selesai dengan alasan.
Pendaftaran yang ditarik dapat diaktifkan kembali jika kursus terbit dan
santri masih aktif. Status selesai bersifat final. Sistem menyimpan petugas,
alasan, status lama dan baru. Jika data berubah setelah dibuka, muat ulang
sebelum menyimpan. Pengulangan permintaan yang sama tidak menggandakan catatan.

Pindah kelas tidak otomatis menarik pendaftaran. Admin meninjau keputusan
tersebut berdasarkan kebijakan lembaga. Pendaftaran manual yang diulang juga
tidak mengaktifkan kembali status selesai atau ditarik.

Sumbernya migrasi `20270718000000_lms_enrollment_lifecycle.sql` dan uji
`supabase/tests/lms_enrollment_lifecycle.test.sql`.

## Pengajar dari jadwal akademik

Pada Kursus & Materi, Admin dengan izin pengelolaan kursus dan jadwal
akademik dapat memilih jadwal sumber untuk kursus. Muat jadwal, pilih jadwal
yang memiliki pengajar aktif, lalu tekan **Hubungkan jadwal**. Pengajar kursus
akan mengikuti perubahan pengajar pada jadwal tersebut.

Satu kursus dapat dihubungkan ke satu jadwal. Hubungan dibuat secara eksplisit
dan tidak mengubah pendaftaran peserta. Jika jadwal dibatalkan atau pengajar
kursus diubah secara manual, hubungan ditandai untuk ditinjau dan pengajar
kursus dipertahankan. Admin dapat menghubungkan kembali atau melepaskannya.
Melepas hubungan mempertahankan pengajar kursus saat itu.

Sumbernya `supabase/migrations/20270720000000_lms_schedule_instructor_sync.sql`
dan `supabase/tests/lms_schedule_instructor_sync.test.sql`.
