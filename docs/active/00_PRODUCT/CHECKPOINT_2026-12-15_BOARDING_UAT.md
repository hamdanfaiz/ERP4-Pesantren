# UAT API Asrama pada VQE — 15 Desember 2026

## Hasil

Pengujian HTTP terhadap server lokal dari kode PR #320 lulus dengan Supabase staging VQE. Tidak ada perubahan Production, konfigurasi hosting, atau flag persisten.

- Penempatan kamar, riwayat penempatan, dan penolakan perubahan oleh Santri atau Admin dari tenant lain.
- Pengajuan izin oleh Santri, pengulangan idempoten, penolakan akses ke santri lain, urutan persetujuan, dan pembacaan izin sesuai akun.
- Pencatatan dan pembacaan kehadiran, pengulangan permintaan, serta penolakan pencatatan oleh Santri.
- Pembuatan dan penyelesaian catatan kedisiplinan, pembacaan kembali, dan pembatasan peran.
- Pelaporan tiket fasilitas oleh Santri untuk kamarnya, penolakan kamar yang tidak terkait, penyelesaian oleh Admin, audit kebersihan, dan isolasi tenant.

[Uji otomatis](../../../scripts/test-boarding-uat-http.mjs) memerlukan lingkungan staging yang disetujui dan `ERP4_ALLOW_STAGING_MUTATIONS=true`. Pengujian membuat tenant dan akun sintetis, lalu menangguhkan tenant dan profil serta memblokir login akun pada blok `finally`. Referensi audit yang bersifat append-only dipertahankan. Jalankan dari root repository dengan kredensial staging yang tersedia secara privat.

## Batas verifikasi

Hasil ini membuktikan alur API dan penyimpanan untuk skenario di atas. Antarmuka visual, penugasan petugas Ustadz, dan seluruh kombinasi override RBAC masih memerlukan pengujian tersendiri. Tidak ada bukti backup dan pemulihan penuh Production dalam pengujian ini.
