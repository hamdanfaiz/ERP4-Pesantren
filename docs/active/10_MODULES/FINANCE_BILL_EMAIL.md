# Pengingat tagihan melalui email

Admin berizin membuka Keuangan → Tagihan → Pengingat tagihan melalui email. Pilih tagihan santri yang belum lunas dan memiliki jatuh tempo, lalu tentukan waktu menurut zona waktu pesantren. Jadwal dibuat untuk akun Wali aktif yang terhubung dan memiliki email terverifikasi. Tagihan calon santri tanpa relasi Wali tidak tercakup. Jadwal yang belum pernah dicoba dapat dibatalkan.

Untuk beberapa tagihan, pilih hingga 50 tagihan dan tentukan jumlah kiriman serta jaraknya. Seluruh jadwal harus berada dalam 30 hari. Tagihan yang sudah memiliki jadwal untuk tanggal jatuh tempo yang sama dilewati. Setiap tagihan dibatasi lima penerima dan empat kiriman. Rangkaian dapat dibatalkan untuk kiriman yang belum pernah dicoba. Jadwal yang dibatalkan tetap tercatat dan tidak dapat dibuat ulang untuk kombinasi yang sama.

## Konfigurasi server

Fitur nonaktif secara bawaan. Aktifkan hanya setelah penyedia dan kebijakan pengiriman disetujui.

- `BILL_EMAIL_ENABLED=true`
- `BILL_EMAIL_TENANTS` berisi UUID tenant yang diizinkan, dipisahkan koma.
- `RESEND_API_KEY` berisi kunci server penyedia Resend.
- `BILL_EMAIL_FROM` berisi alamat pengirim pada domain yang telah diverifikasi di penyedia.
- Runtime Keuangan dan koneksi Supabase server harus aktif. Simpan kunci hanya di lingkungan server.

Layanan memeriksa antrean setiap menit. Sebelum pengiriman, layanan memeriksa ulang status tagihan, relasi Wali, alamat terverifikasi, dan izin pemohon. Pesan hanya memuat pemberitahuan umum. Rincian tagihan tersedia di portal. Status Diterima penyedia menunjukkan penerimaan API, belum membuktikan email masuk ke kotak surat.

Percobaan ulang memakai kunci idempotensi yang sama. Setelah 23 jam atau perubahan alamat, jadwal ditandai Perlu ditinjau untuk menghindari pengiriman ganda. Gangguan penyedia dan penolakan permanen perlu ditinjau melalui prosedur operasional. Tidak ada pengiriman otomatis untuk seluruh tagihan tanpa penjadwalan Admin.

Bukti implementasi ada di `src/server/financeBillEmail.ts`, `src/components/FinanceBillEmailSchedule.tsx`, migrasi `20270621000000_scheduled_bill_email.sql` dan `20270629000000_finance_bill_email_series.sql`, serta pengujian `supabase/tests/finance_bill_email*.test.sql`. Pengujian menggunakan penyedia sintetis. Pengiriman nyata memerlukan verifikasi domain, kunci, dan pengujian penyedia.
