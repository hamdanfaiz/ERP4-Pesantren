# Checkpoint riwayat pengingat tagihan

- Riwayat email menampilkan halaman berurutan dengan penanda waktu dan ID. Filter status dan jumlah setiap status mencakup seluruh riwayat pesantren yang dapat diakses.
- API memeriksa izin tagihan dan pengingat. RPC baru memeriksa kembali aktor serta tenant, dengan eksekusi terbatas pada `service_role`.
- Penanda mempertahankan presisi waktu PostgreSQL. Pengurutan ID menangani beberapa entri dengan waktu yang sama.
- Tes sintetis mencakup filter, kelanjutan halaman, penolakan parameter dan isolasi tenant. CI menjalankan pgTAP dan Chrome.
- Migrasi `20270814000000_finance_bill_email_history.sql` perlu masuk proses rilis biasa. Tidak ada pengiriman email atau perubahan data Production dalam pengembangan ini.
