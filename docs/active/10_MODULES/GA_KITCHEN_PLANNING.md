# Dapur dan Katering

Bagian Dapur memakai inventaris Sarana & Prasarana yang sudah ada.

1. Pada **Resep & Bahan**, pilih bahan inventaris dan jumlah per satu resep. Gunakan satuan bulat yang sama dengan inventaris, misalnya gram atau buah. Isi hasil porsi per resep dan tandai alergen yang diketahui.
2. Pada **Rencana Menu**, pilih resep, tanggal, waktu makan, dan jumlah porsi. Resep yang diarsipkan tidak tersedia untuk rencana baru. Rencana lama tetap tersimpan.
3. Pada **Produksi & Pemakaian**, periksa kebutuhan bahan dan stok. Pencatatan produksi mengurangi stok sesuai jumlah resep utuh yang diperlukan. Jika stok kurang, seluruh perubahan ditolak.

Izin resep, rencana, produksi, dan mutasi stok diatur terpisah. Pencatatan produksi memerlukan izin mutasi stok. Pengulangan permintaan yang sama tidak mengurangi stok dua kali.

Daftar alergen diisi dan ditinjau oleh petugas. Sistem belum memverifikasi kandungan bahan atau kontaminasi silang secara otomatis. Pencatatan produksi belum membuat jurnal keuangan atau menghitung biaya resep.

Migrasi `20270803000000_ga_kitchen_planning.sql` menambahkan tabel dan fungsi tanpa mengubah transaksi inventaris lama. Uji menggunakan pgTAP dan UAT HTTP sintetis pada Supabase lokal terisolasi.
