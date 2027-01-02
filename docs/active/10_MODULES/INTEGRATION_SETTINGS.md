# Pengaturan Integrasi Layanan

Dokumen ini menjelaskan pengaturan yang tersedia pada **Pengaturan Sistem → Integrasi Layanan**. UI menampilkan status untuk tenant aktif dan menyimpan alamat OpenWA tenant. Kredensial penyedia tidak disimpan pada browser atau `tenant_settings`; rahasia hanya berada pada environment server/secret manager.

## WhatsApp

ERP4 saat ini memakai OpenWA Easy API untuk pengiriman WhatsApp yang sudah memiliki persetujuan penerima. Endpoint dapat diatur pada halaman Integrasi Layanan per tenant; operator juga dapat menetapkan `WA_GATEWAY_ENDPOINT` pada environment server sebagai fallback. `WA_GATEWAY_API_KEY` tetap hanya pada environment server. Kunci dan endpoint tidak boleh dipasang pada variabel `VITE_*`.

Status “Terkonfigurasi” menunjukkan bahwa endpoint dan API key tersedia. Status tersebut tidak membuktikan koneksi atau keberhasilan pengiriman. Jangan mencatat pesan berhasil hanya karena tautan WhatsApp dibuka. Integrasi komunikasi yang memakai OpenWA juga harus tetap menghormati persetujuan penerima dan batas tenant.

## Email

Email pengumuman dan pengingat tagihan memakai Resend. Keduanya memiliki enable flag, alamat pengirim, dan daftar tenant tersendiri; keduanya memakai `RESEND_API_KEY` server-side yang sama. Variabel yang didukung:

- `RESEND_API_KEY`
- `COMMUNICATION_EMAIL_ENABLED`, `COMMUNICATION_EMAIL_FROM`, `COMMUNICATION_EMAIL_TENANTS`
- `BILL_EMAIL_ENABLED`, `BILL_EMAIL_FROM`, `BILL_EMAIL_TENANTS`
- `BILL_EMAIL_RESEND_WEBHOOK_SECRET` untuk webhook delivery tagihan

Masukkan hanya UUID tenant yang memang diizinkan pada daftar tenant setiap queue. Status email “Terkonfigurasi” berarti tenant ada di allowlist dan konfigurasi wajib tersedia; itu bukan bukti bahwa domain pengirim sudah diverifikasi atau provider menerima pesan. Uji provider dan webhook pada sandbox/nonproduction sebelum membuka pengiriman nyata.

SMTP Supabase Auth adalah konfigurasi terpisah di Supabase Dashboard → Authentication → SMTP Settings. Nilai itu tidak mengaktifkan queue email aplikasi ERP4.

## Pembayaran Virtual Account

Runtime ERP4 mengintegrasikan Midtrans Core API untuk BCA, BNI, BRI, CIMB, dan Permata, serta Xendit Payments API v3 untuk VA BSI. Kunci server, callback token, tenant, dan mode sandbox/production hanya disimpan pada environment server. Settlement terverifikasi tetap memakai RPC Finance yang sama; Midtrans dan Xendit dipisahkan berdasarkan provider, bank, tenant, serta environment.

Midtrans memakai `MIDTRANS_ENABLED`, `MIDTRANS_TENANT_CONFIGS_JSON` atau variabel tunggal lama, dan gate `MIDTRANS_ALLOW_PRODUCTION=true`. Format JSON per tenant mengikuti `paymentGateway.ts` dan `midtransVirtualAccount.ts`.

Xendit memakai:

- `XENDIT_ENABLED=true`
- `XENDIT_TENANT_CONFIGS_JSON` berisi array objek server-side dengan `tenantId`, `secretKey`, `callbackToken`, `displayName`, dan boolean `production`
- `XENDIT_ALLOW_PRODUCTION=true` hanya untuk konfigurasi merchant live setelah persetujuan rilis

Konfigurasi `production=false` menerima secret key berprefix `xnd_development_`, sedangkan `production=true` menerima `xnd_production_` dan tetap memerlukan gate server `XENDIT_ALLOW_PRODUCTION=true`. Prefix dan gate ini mencegah salah konfigurasi mode test/live.

Contoh bentuk konfigurasi tanpa kredensial:

```json
[{"tenantId":"<tenant-uuid>","secretKey":"<Xendit-test-secret-key>","callbackToken":"<Xendit-test-callback-token>","displayName":"Pesantren","production":false}]
```

Adapter membuat `PAY` request IDR pada `BSI_VIRTUAL_ACCOUNT`, dengan expiry 48 jam. Webhook memverifikasi `x-callback-token`, lalu membaca status otoritatif dari Xendit sebelum memanggil jalur posting Finance. Pembuatan dan rekonsiliasi latar belakang memakai lease database agar permintaan serentak tidak membuat VA ganda; referensi yang sama dicari lebih dulu saat percobaan ulang setelah koneksi terputus. Xendit API key dan callback token tidak boleh masuk ke browser, pengaturan tenant, log, Git, atau variabel `VITE_*`.

Adapter Xendit/BSI sekarang tersedia pada source, tetapi belum diaktifkan atau diuji terhadap kredensial merchant nyata. Mulai dengan key test dan tenant staging. Jangan aktifkan `production`/`XENDIT_ALLOW_PRODUCTION` sebelum merchant, callback URL, status settlement, rekonsiliasi, dan posting Finance lulus UAT. Dukungan provider luar ERP4 bukan bukti konfigurasi tenant sudah siap.

## Batas keamanan

- Jangan menaruh API key, callback token, atau server key pada `tenant_settings`, UI, Git, atau variabel `VITE_*`.
- Jangan memakai simulator sebagai bukti transaksi nyata. Simulator tidak membuat pembayaran, tidak menghubungi bank, dan tidak memposting jurnal.
- Jangan mengaktifkan payment provider production dari halaman pengaturan. Rilis provider memerlukan kredensial merchant yang sah, uji sandbox, validasi callback, rekonsiliasi status, dan pemeriksaan posting Finance.
- Perubahan environment berlaku setelah layanan host dimuat ulang sesuai prosedur hosting.

## Bukti kode dan pengujian

- UI/status: `src/pages/SettingsManager.tsx`, `/api/system/integration-status` di `server.ts`.
- WhatsApp: `src/server/openWaGateway.ts`.
- Email: `src/server/communicationEmail.ts`, `src/server/financeBillEmail.ts`.
- Midtrans: `src/server/midtransVirtualAccount.ts`, `src/server/financePaymentGateway.ts`, dan `src/lib/paymentGateway.ts`.
- Xendit/BSI: `src/server/xenditVirtualAccount.ts`, `src/server/financePaymentGateway.ts`, dan `supabase/migrations/20271008000000_xendit_bsi_virtual_account.sql`.
- Uji sintetis: `npm run test:payment-gateway`, `npm run test:communication-email`, dan `npm run test:finance-bill-email`.

Dokumentasi provider: [Midtrans BSI VA](https://docs.midtrans.com/reference/bsi-virtual-account), [Xendit BSI VA](https://docs.xendit.co/docs/bsi-virtual-account), dan [keamanan webhook Xendit](https://docs.xendit.co/docs/integration-security).
