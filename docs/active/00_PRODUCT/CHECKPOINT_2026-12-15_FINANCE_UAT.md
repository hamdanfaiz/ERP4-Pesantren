# UAT API Keuangan pada VQE — 15 Desember 2026

## Hasil

[Uji otomatis](../../../scripts/test-finance-uat-http.mjs) lulus terhadap server lokal dari kode PR #320 dengan Supabase staging VQE.

- Penerbitan tagihan dengan referensi jenis tagihan dan santri, pengulangan idempoten, penolakan perubahan dengan kunci sama dan penolakan lintas tenant.
- Pelunasan tagihan dan pembacaan kembali satu entri pendapatan pada `finance_ledger`.
- Pengajuan pengeluaran dengan unit dan kategori, larangan menyetujui pengajuan sendiri, persetujuan oleh Admin kedua, serta satu entri pengeluaran dengan unit yang sesuai.
- Penutupan dan pembukaan buku, penolakan penulisan ketika buku ditutup, dan isolasi data antar tenant.

Pengujian memerlukan `ERP4_ALLOW_STAGING_MUTATIONS=true` dan konfigurasi staging privat. Tenant dan profil sintetis ditangguhkan serta akun Auth diblokir pada blok `finally`. Referensi audit append-only tetap disimpan.

## Batas verifikasi

Buku operasional yang diuji menyimpan entri pendapatan dan pengeluaran. Hasil ini belum membuktikan General Ledger berpasangan, rekonsiliasi akuntansi penuh, atau kesiapan Production. Pengujian tidak mengubah flag persisten maupun Production.
