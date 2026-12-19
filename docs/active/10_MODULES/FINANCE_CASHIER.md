# Loket pembayaran

Di Keuangan dan Tagihan → Tagihan, petugas berizin dapat membuka Loket pembayaran.
Pilih santri atau calon santri, pilih hingga 25 tagihan yang belum lunas, lalu
masukkan uang tunai yang diterima. Loket menampilkan total dan kembalian.
Periksa nominal sebelum mencatat. Hasil menampilkan nomor kuitansi setiap tagihan.

Loket melunasi seluruh sisa masing-masing tagihan dalam satu transaksi.
Pembayaran sebagian baru dan tagihan yang sedang menunggu verifikasi bukti
belum diproses melalui loket ini. Jika saldo berubah sebelum pencatatan,
muat ulang daftar dan periksa kembali pilihan. Buku yang ditutup menolak
pencatatan. Pengulangan permintaan yang sama mengembalikan hasil sebelumnya.

Izin mengikuti akses tab Tagihan, data tagihan, dan tindakan pemeriksaan
pembayaran. Pencatatan memakai jalur pelunasan, kuitansi, dan buku operasional
yang sudah ada. Posting jurnal akuntansi mengikuti proses persetujuan
akuntansi yang berlaku.

Bukti pengujian berada di `supabase/tests/finance_cashier_settlement.test.sql`
dan `scripts/test-finance-uat-http.mjs`.
