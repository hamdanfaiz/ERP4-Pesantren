# Pengingat tagihan di portal Wali

Admin dengan izin **Menjadwalkan notifikasi portal tagihan** membuka Finance → Tagihan → Pengingat Tagihan. Pilih tagihan belum lunas, waktu menurut zona waktu pesantren, jarak, dan jumlah pengingat. Satu rangkaian dapat berisi hingga empat pengingat dalam 30 hari. Pengingat mendatang dapat dibatalkan melalui riwayat.

Notifikasi tersedia pada ikon lonceng akun Wali yang aktif dan terhubung dengan santri pada tagihan. Wali dapat menandainya sudah dibaca dan membuka Finance untuk rincian. Status tersedia berarti waktu jadwal telah tiba, bukan bukti Wali telah membacanya. Hubungan Wali, izin, dan status tagihan diperiksa kembali saat notifikasi dibaca. Tagihan yang sudah lunas atau berubah jatuh temponya tidak ditampilkan melalui jadwal lama.

Jalur ini tidak mengirim email atau pesan eksternal. Pengingat email tetap menggunakan konfigurasi dan prosedur pada FINANCE_BILL_EMAIL.md. Runtime Finance harus aktif. Migrasi 20270904000000 menambahkan penyimpanan dan RPC server dengan akses terbatas. Terapkan melalui proses migrasi yang ditinjau sebelum deployment.
