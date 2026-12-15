# Checkpoint ERP4-Pesantren — 15 Desember 2026

## Status dan batas bukti

- [PR #320](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/320) masih terbuka sebagai Draft, belum digabung ke `main`. Branch `codex/rbac-screen-field-20261128` berada pada `511beac1a3b53ac84e0233c5a5f84d2918a5dccb` sebelum checkpoint ini.
- Estimasi kerja source dan runtime sekitar **87%**. Kesiapan keseluruhan termasuk UAT, rekonsiliasi dan promosi sekitar **68%**. Angka merupakan estimasi berbasis gerbang pekerjaan, belum merupakan sertifikasi rilis.
- Tidak ada perubahan data, konfigurasi, Auth, Storage, flag, atau migrasi pada VQE maupun PTSAS selama pekerjaan checkpoint ini.
- Halaman publik staging dapat dibuka. UAT antarmuka dengan sesi terautentikasi pada head terbaru belum terbukti.

## Perubahan dan pemeriksaan

- PPDB memiliki papan tahap dan perubahan tahap massal melalui endpoint kandidat yang sudah dijaga. Perubahan memerlukan konfirmasi, dibatasi 100 kandidat dan empat permintaan bersamaan. Permintaan yang belum terkonfirmasi tidak diulang otomatis.
- Tes lokal TypeScript, build, RBAC, ekspor CSV PPDB, perubahan tahap, pemeriksaan runtime tanpa Firebase, dan pemeriksaan kebijakan autentikasi route lulus. Pemeriksaan API dengan database lokal memerlukan CLI Supabase yang tidak tersedia di lingkungan lokal ini.
- [CI pada head sebelum checkpoint](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49447285519) sedang berjalan saat dokumen ini ditulis. Build dan instalasi NPM lulus. Periksa hasil akhir job migrasi, API, dan pgTAP pada run tersebut serta run commit checkpoint.
- [Audit katalog](../06_DATABASE/PTSAS_VQE_CATALOG_COMPARISON_2026-12-15.md) mencatat 177 versi VQE dan 100 versi PTSAS. Dari 77 versi source yang belum tercatat di PTSAS, 49 berada sebelum atau pada batas versi tertinggi Production.
- [Audit kontrak RPC](../06_DATABASE/PTSAS_RPC_CONTRACT_AUDIT_2026-12-15.md) menemukan 39 lokasi panggilan dengan nama fungsi yang belum tersedia dan tiga ketidakcocokan argumen LMS di PTSAS. Pada VQE, nama dan bentuk argumen statis cocok. Empat penerus dinamis masih perlu ditinjau.
- [Preflight agregat](../06_DATABASE/RESTORED_PTSAS_BACKFILL_PREFLIGHT_READ_ONLY.sql) telah diperiksa pada VQE. Hasilnya belum mewakili data PTSAS. Jalankan pada salinan PTSAS yang dipulihkan setelah prasyarat tersedia.

## Gerbang sebelum promosi

1. Pastikan seluruh CI head terbaru lulus, termasuk migrasi pada database sintetis, API, dan pgTAP.
2. Uji preview VQE pada head yang sama untuk alur simpan-baca PPDB, izin tab/tindakan/kolom, akses langsung API, dan isolasi tenant dengan akun sintetis. Catat hasil per role dan pulihkan fixture uji sesuai persetujuan.
3. Buktikan backup dan restore PTSAS pada lingkungan terisolasi. Tinjau urutan 77 migrasi, termasuk 49 versi sebelum batas ledger, perubahan RPC, backfill, dampak lock, dan kompatibilitas consumer lama.
4. Lakukan rehearsal pada salinan, bandingkan katalog hasil dengan VQE, dan siapkan prosedur pemulihan. Promosi PTSAS hanya setelah seluruh gerbang lokal dan VQE terpenuhi serta prosedur Production tervalidasi.
5. Pertahankan `finance_ledger` dan consumer existing. [Assessment Accounting v1.1](../06_DATABASE/FINANCE_ACCOUNTING_CAPABILITY_ASSESSMENT_V1_1.md) tetap menunggu keputusan atas rekomendasi sebelum implementasi tambahan.

## Catatan worktree

Worktree lokal memiliki perubahan lama yang belum dikomit. Jangan menjalankan reset, clean, atau mengikutkan seluruh perubahan itu ke commit. Perubahan PR dikirim secara terpilih ke branch dengan pemeriksaan head. Tidak ada secret dalam checkpoint ini.
