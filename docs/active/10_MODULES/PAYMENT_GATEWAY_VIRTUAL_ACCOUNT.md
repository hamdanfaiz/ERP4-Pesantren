# Gateway pembayaran Virtual Account

Adapter Midtrans dan simulator Virtual Account tersedia di source ERP4. Pembayaran melalui provider nyata dikeluarkan dari rilis awal dan tidak boleh diaktifkan sebagai bagian dari rilis tersebut. Integrasi tetap fail-closed kecuali lingkungan server sengaja dikonfigurasi; produksi juga memerlukan `MIDTRANS_ALLOW_PRODUCTION=true`. Jangan memasukkan kredensial merchant nyata ke lingkungan uji atau mengaktifkan provider tanpa keputusan tahap dan persetujuan terpisah. Simulator memakai nominal sintetis, tidak menyimpan pembayaran, tidak menghubungi bank, dan tidak memposting jurnal.

Pada tahap integrasi terpisah yang disetujui, Admin dengan izin tab gateway, tindakan gateway, tab tagihan, dan identitas tagihan dapat membuat serta memeriksa pembayaran. Langkah ini tidak tersedia pada rilis awal. Tagihan harus belum dibayar dan buku keuangan terbuka. Permintaan ulang memakai order yang sama selama pembayaran aktif. Setelah pembuatan VA atau verifikasi notifikasi, server membaca status langsung dari Midtrans menggunakan kunci server merchant terkait. Respons status dapat tidak memuat identitas merchant. Jika tersedia, identitas tersebut harus cocok. Order, bank dan nominal tetap diperiksa, serta mata uang IDR diwajibkan untuk pelunasan. Pelunasan produksi memakai alur pelunasan keuangan yang ada. Konflik dengan pembayaran manual atau buku tertutup memerlukan peninjauan. Sandbox tidak mengubah tagihan maupun buku besar.

## Konfigurasi server

Atur hanya pada lingkungan server. Nilai kunci tidak boleh masuk Git atau variabel klien.

| Variabel | Kegunaan |
| --- | --- |
| `MIDTRANS_ENABLED` | `true` untuk mengaktifkan integrasi penyedia |
| `MIDTRANS_IS_PRODUCTION` | `false` untuk sandbox |
| `MIDTRANS_ALLOW_PRODUCTION` | Persetujuan teknis tambahan, bawaan nonaktif |
| `MIDTRANS_TENANT_ID` | UUID tenant yang memiliki merchant ini |
| `MIDTRANS_MERCHANT_ID` | Identitas merchant untuk pencocokan bila tersedia pada respons status |
| `MIDTRANS_SERVER_KEY` | Server Key dengan izin Core API baca/tulis |
| `MIDTRANS_SIGNATURE_SECRET_KEY` | Signature Secret Key untuk notifikasi |

Untuk beberapa tenant, isi MIDTRANS_TENANT_CONFIGS_JSON hanya pada lingkungan server dengan larik objek berisi tenantId, merchantId, serverKey, signatureKey, dan production (boolean). Gunakan satu merchant dan satu kunci tanda tangan yang berbeda untuk setiap tenant. Maksimal 50 konfigurasi diterima. JSON tidak valid atau identitas ganda menonaktifkan seluruh konfigurasi. Jika variabel ini kosong, konfigurasi tunggal di atas tetap digunakan. Gunakan URL notifikasi HTTPS `/api/finance/gateway/midtrans/notification` pada pengaturan Midtrans. Pastikan akses Core API dan bank telah diaktifkan pada akun merchant. Uji sandbox dengan kunci sandbox, periksa notifikasi dan status berulang, lalu lakukan peninjauan sebelum mengaktifkan produksi. Perubahan konfigurasi tidak mengubah transaksi lama.

Migrasi `20270607000000_payment_gateway_virtual_accounts.sql` menambah catatan pembayaran dan fungsi terbatas untuk server. Uji SQL sintetis berada di `supabase/tests/finance_payment_gateway.test.sql`. Uji adaptor dan simulator berjalan melalui `npm run test:payment-gateway`. Permata menggunakan jenis pembayaran khusus dan nomor VA Permata pada respons. Status lunas memerlukan kode 200 dan mata uang IDR. Uji penyedia langsung memerlukan kredensial sandbox yang sah. Migrasi `20270619000000_midtrans_permata_virtual_accounts.sql` memperluas pilihan bank tanpa mengubah transaksi lama. Pengembalian dana dan penyelesaian kasus berstatus perlu ditinjau memerlukan rekonsiliasi petugas.

Notifikasi dipilih berdasarkan tanda tangan yang cocok, lalu order dicari pada tenant tersebut dan status diminta dari merchant terkait. Pemeriksaan berkala memutar kelompok tenant dengan batas empat tenant per putaran. Sebelum mengganti merchant, lingkungan, atau menghapus konfigurasi, selesaikan dan rekonsiliasi order terbuka milik konfigurasi lama. Perubahan konfigurasi tidak memigrasikan order.

## Pemeriksaan otomatis

Saat gateway diaktifkan, server memeriksa kembali status order yang masih diproses atau menunggu pembayaran setiap menit. Pemeriksaan mengambil maksimal empat order per kelompok dan membatasi jumlah kelompok per putaran. Beberapa server berbagi penguncian di database melalui migrasi `20270615000000_gateway_status_reconciliation.sql`. Kegagalan pemeriksaan dijadwalkan ulang dengan jeda bertingkat. Status terverifikasi memakai fungsi pelunasan yang sama dengan notifikasi. Pemeriksaan hanya membaca status penyedia dan tidak membuat pembayaran baru.

Pada daftar pembayaran, petugas dapat melihat waktu pemeriksaan terakhir dan pemberitahuan jika pemeriksaan perlu diulang. Kasus perlu ditinjau tetap memerlukan pemeriksaan petugas. Pemeriksaan otomatis memerlukan layanan server yang berjalan serta konfigurasi gateway yang sah.

Rujukan [integrasi bank transfer](https://docs.midtrans.com/docs/coreapi-core-api-bank-transfer-integration), [notifikasi](https://docs.midtrans.com/reference/handle-notifications), dan [kunci akses](https://docs.midtrans.com/docs/access-keys).
