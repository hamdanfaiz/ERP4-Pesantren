# Loket pembayaran

Di Keuangan dan Tagihan → Tagihan, petugas berizin dapat membuka Loket pembayaran.
Pilih santri atau calon santri, pilih hingga 25 tagihan yang belum lunas, lalu
masukkan uang tunai yang diterima. Loket menampilkan total dan kembalian.
Periksa nominal sebelum mencatat. Hasil menampilkan nomor kuitansi setiap tagihan.

Untuk pembayaran bertahap, pilih Bayar sebagian pada satu tagihan dan masukkan
nominal tunai yang diterima. Saldo berkurang sesuai pembayaran. Setelah sisa
nol, tagihan menjadi lunas. Riwayat menampilkan setiap penerimaan dan kuitansi
PDF. Terbitkan cicilan membuat beberapa tagihan dengan jatuh tempo terpisah.
Pembayaran sebagian mencatat penerimaan pada tagihan yang sama.

Tagihan yang menunggu verifikasi bukti atau memiliki pembayaran gateway aktif
perlu diselesaikan melalui alurnya terlebih dahulu. Jika riwayat penerimaan
tidak cocok dengan saldo lama, pencatatan ditolak untuk rekonsiliasi. Buku
yang ditutup menolak pencatatan. Pengulangan permintaan yang sama
mengembalikan hasil sebelumnya.

Izin mengikuti akses tab Tagihan, data tagihan, dan tindakan pemeriksaan
pembayaran. Setiap penerimaan masuk ke buku operasional dengan referensi
tagihan yang sama. Posting jurnal akuntansi mengikuti proses persetujuan
akuntansi yang berlaku. Migrasikan skema sebelum menjalankan versi aplikasi ini.

Bukti pengujian berada di `supabase/tests/finance_bill_installments.test.sql`,
`supabase/tests/finance_cashier_settlement.test.sql` dan
`scripts/test-finance-uat-http.mjs`.
