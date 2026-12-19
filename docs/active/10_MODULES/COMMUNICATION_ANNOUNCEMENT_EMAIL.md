# Pemberitahuan email pengumuman

Penerbit yang memiliki izin Pengumuman dan Kirim pemberitahuan email dapat memilih
pemberitahuan saat membuat pengumuman. Pilihan bawaan mati. Jadwal dan pengulangan
mengikuti penerbitan pengumuman. Email hanya mengarahkan penerima ke portal.

Administrator server perlu mengatur `COMMUNICATION_EMAIL_ENABLED=true`,
`COMMUNICATION_EMAIL_FROM` (pengirim yang disetujui penyedia),
`COMMUNICATION_EMAIL_TENANTS` (daftar UUID pesantren dipisahkan koma), dan
`RESEND_API_KEY` pada lingkungan server. Simpan key di pengelola secret. Mulai
ulang layanan setelah mengubah konfigurasi. Tanpa konfigurasi lengkap, pilihan
email tidak tersedia.

Antrean dibuat saat pengumuman terbit. Sebelum setiap pengiriman, server memeriksa
izin penerbit dan database memeriksa kembali keanggotaan penerima serta alamat
email terkonfirmasi. Penerima yang tidak lagi memenuhi syarat dibatalkan. Kunci
idempotensi dipertahankan saat mencoba ulang. Pengiriman yang belum pasti setelah
23 jam memerlukan peninjauan. Antrean yang berumur lebih dari 24 jam dibatalkan.
Alamat dan isi pengumuman tidak disalin ke catatan antrean. Pengujian otomatis
memakai penyedia sintetis. Pengiriman nyata memerlukan domain pengirim dan
konfigurasi penyedia yang sah.
