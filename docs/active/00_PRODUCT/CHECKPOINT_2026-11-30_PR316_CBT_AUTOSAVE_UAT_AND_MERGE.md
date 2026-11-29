# Checkpoint — UAT CBT PR #316 (30 November 2026)

## Status

- PR [#316](https://github.com/hamdanfaiz/ERP4-Pesantren/pull/316) telah lulus UAT peserta, ditandai siap, lalu digabung ke `main`.
- Merge commit: `bde30d3d0ef57bc81361018f22e34cffb37ca11c`.
- Pada head PR `dcdd2f7c3f48968ed8595b1e77bfdf4639c8badd`, tiga job CI wajib lulus. Job Supabase Preview dilewati karena branch tidak terhubung ke Supabase Preview Branch.
- Hasil UAT dan batas cakupannya juga dicatat pada deskripsi PR.

## Bukti UAT peserta di VQE staging

Dilakukan pada preview PR #316 dengan akun Santri sintetis VQE:

1. Ujian `UAT PR316 Autosave 20261130` dimulai setelah jadwal disesuaikan.
2. Pada soal pertama, pilihan diubah cepat dua kali lalu peserta berpindah soal ketika status masih “Menunggu penyimpanan…”. Status berubah menjadi “Jawaban tersimpan”.
3. Pada soal kedua, pilihan diubah dan ujian langsung dikumpulkan saat penyimpanan berlangsung. Aplikasi menunggu sinkronisasi sebelum menyelesaikan pengumpulan.
4. Halaman hasil menampilkan **nilai 100 — Lulus**. Pembacaan database VQE mengonfirmasi attempt terkirim, 2 benar, 0 salah, 0 kosong, nilai 100, dan `passed=true`.

Ini memverifikasi autosave/perubahan cepat, perpindahan soal, sinkronisasi jawaban terakhir, dan pengumpulan dari sisi peserta pada preview yang diuji. Ini bukan pengujian seluruh modul atau seluruh kombinasi role/tenant.

## Pembersihan staging

- Jadwal ujian sintetis lama sementara disesuaikan untuk menghindari benturan dan telah dipulihkan ke **5 Desember 2026 pukul 20.00 WIB**.
- Sesi uji baru, penugasannya, attempt, dan relasi soal sesi telah dihapus.
- Pembacaan akhir memastikan jumlah sesi, penugasan, attempt, dan relasi soal sesi tersebut semuanya **0**.
- Akun Santri UAT yang sudah ada tetap tersedia untuk pengujian staging berikutnya. PTSAS Production tidak disentuh; tidak ada migrasi atau perubahan schema.

## Status publikasi

- hPanel menunjukkan situs staging `lightgreen-jay-425688.hostingersite.com` terhubung ke `hamdanfaiz/ERP4-Pesantren` branch `main`.
- Deployment merge commit `bde30d3d` di situs staging tersebut berstatus **Completed / Current**.
- Domain `erp4-pesantren.tlusur.com` tidak tampak dalam daftar situs hPanel yang tersedia pada sesi ini. Karena itu, jangan menganggap domain tersebut sudah diperbarui oleh merge ini; deployment pada domain tersebut belum dapat dibuktikan dari hPanel yang terhubung.

## Langkah berikutnya

- Lanjutkan audit interaksi dan izin rinci pada modul/role lain.
- Rekonsiliasi DDL dan urutan migrasi Production, serta buktikan backup dan restore melalui tim database sebelum perubahan database live.
- Pastikan deployment domain production secara terpisah jika domain itu tidak menggunakan deployment branch `main` yang sama.

