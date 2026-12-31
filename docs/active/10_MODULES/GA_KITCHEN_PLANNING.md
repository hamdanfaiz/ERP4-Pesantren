# Dapur dan Katering

Kitchen memiliki lingkup persediaan sendiri untuk bahan makanan dan barang habis pakai dapur. Persediaan itu tidak masuk ke saldo atau mutasi Facilities. Peralatan dapur dan barang habis pakai housekeeping tetap dikelola di Facilities. Migrasi mengklasifikasikan ulang bahan yang sudah dipakai resep; barang lain hanya berpindah melalui tindakan transfer yang ditinjau dan dikonfirmasi Admin. Transfer memerlukan izin kedua modul dan tidak didasarkan pada nama barang saja.

1. Pada **Resep**, pilih bahan dari persediaan Kitchen dan jumlah per satu resep. Gunakan satuan bulat yang sama dengan inventaris, misalnya gram atau buah. Isi hasil porsi per resep dan tandai alergen yang diketahui.
2. Pada **Rencana Menu**, pilih resep, tanggal, waktu makan, dan jumlah porsi. Resep yang diarsipkan tidak tersedia untuk rencana baru. Rencana lama tetap tersimpan.
3. Pada **Kebutuhan Bahan**, pilih rentang tanggal untuk melihat kebutuhan dari menu aktif, stok tersedia, kekurangan, dan rencana yang menyumbang kebutuhan. Bagian ini tidak mencadangkan atau mengubah stok.
4. Pada **Produksi & Pemakaian**, periksa kebutuhan bahan dan stok. Pencatatan produksi mengurangi stok sesuai jumlah resep utuh yang diperlukan. Jika stok kurang, seluruh perubahan ditolak. Rencana yang sudah diproduksi atau dibatalkan dikecualikan dari kebutuhan mendatang.
5. **Laporan Menu** menampilkan waktu makan, porsi, status dan ringkasan peninjauan alergen; **Laporan Pemakaian** membandingkan jumlah porsi dan bahan yang direncanakan dengan aktual. Keduanya dapat dicetak atau diekspor.

Kategori inventaris Kitchen dipisahkan dari kategori Facilities; satuan dan aturan penomoran menggunakan katalog tenant existing. Izin resep, rencana, produksi, transfer dan mutasi stok diatur terpisah. Pencatatan produksi memerlukan izin mutasi stok. Pengulangan permintaan yang sama tidak mengurangi stok dua kali. Stok tidak otomatis membentuk jurnal keuangan atau biaya resep.

Daftar alergen diisi dan ditinjau oleh petugas. Sistem belum memverifikasi kandungan bahan, kebutuhan diet, atau kontaminasi silang secara otomatis. Catatan alergen yang belum ditinjau ditandai pada menu dan laporan; ketiadaan alergen tercatat bukan bukti bahan aman.

Migrasi `20270803000000_ga_kitchen_planning.sql` menambahkan resep, rencana, produksi dan audit. Migrasi `20270815000000_separate_kitchen_consumables.sql` serta `20270817000000_kitchen_inventory_categories.sql` memisahkan persediaan dan kategori Kitchen dari Facilities dengan pemeriksaan relasi pengadaan terbuka. Migrasi pemisahan juga berhenti sebelum mengubah scope apabila barang yang dipakai resep mempunyai mutasi persediaan yang sudah tertaut ke jurnal Accounting; relasi historis harus direkonsiliasi terlebih dahulu agar daftar sumber jurnal tidak kehilangan barang yang diklasifikasikan ke Kitchen.

Endpoint transfer memeriksa izin Kitchen dan Facilities pada server (`ga.tab.kitchen`, `ga.action.manage-kitchen`, `ga.tab.inventory`, `ga.action.manage-inventory`). Barang tetap memakai ID stok yang sama, kuantitas tidak berubah, kategori tenant berpindah ke katalog Kitchen, dan event audit menyimpan referensi kategori sebelum/sesudah. Transfer ditolak ketika ada pengadaan aktif atau tautan jurnal Accounting.

Sumber pgTAP dan UAT HTTP sintetis tersedia; lingkungan lokal saat ini belum memiliki Supabase CLI/Docker sehingga replay migrasi, pgTAP, dan simpan-baca database belum terbukti pada worktree ini.
