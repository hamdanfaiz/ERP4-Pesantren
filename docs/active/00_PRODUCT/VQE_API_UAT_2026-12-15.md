# Hasil uji API VQE — 15 Desember 2026

## Cakupan

Pengujian memakai server lokal dari kode PR #320 dan Supabase staging VQE. Kode server, RBAC, serta skrip pengujian yang digunakan dibandingkan dengan head PR `bc96a8cf325c6f7ae3f59ee83f8cf00655540857` setelah normalisasi akhir baris. Flag diaktifkan hanya pada proses pengujian lokal. Production PTSAS tidak diubah.

- **38 dari 38** pemeriksaan baca API menghasilkan HTTP 200 dan JSON pada akun Admin sintetis. Cakupan meliputi Ringkasan, Data Induk, Pengguna, PPDB, Tahfidz, Asrama, Akademik, CBT, LMS, UKS, Sarana, Koperasi, Marketplace, pemesanan fasilitas, Donasi, Perpustakaan, Laundry, Keuangan, Anggaran, Multi-Unit, Komunikasi, HCM, Dokumen, Pengaturan, CRM dan Alumni. Tiga permintaan awal memerlukan parameter kategori atau tanggal dan berhasil setelah parameter dilengkapi.
- PPDB menguji pembuatan kandidat dengan penomoran otomatis, pengulangan idempoten, perubahan tahap dan pembacaan ulang, penolakan izin, serta isolasi tenant. ID pendaftaran manual ditolak sesuai aturan penomoran.
- Tahfidz menguji katalog, halaqah, anggota, setoran dengan relasi surah dan ayat, idempotensi, peringkat, cakupan Santri, penolakan tulis, dan isolasi tenant.
- Dokumen Digital dan Perpustakaan menguji unggah dan unduh privat, validasi isi, finalisasi idempoten, serta isolasi akses. Dokumen Digital juga menguji alur kerja dan jejak audit.
- Keuangan dan PPDB menguji bukti pembayaran, pendaftaran publik, identitas terenkripsi, dokumen privat, tagihan, penerimaan, serta onboarding atomik dengan relasi NIS, wali, kelas, dan kamar. Pengujian mencakup penolakan konflik dan batas akses.

## Data dan pemulihan

Pengujian membuat tenant dan akun sintetis khusus VQE. Sesudah uji, tenant dan profil disuspensi, serta akun Auth diblokir. Referensi audit yang bersifat append-only tetap tersimpan. Skrip penyimpanan membersihkan objek uji yang dibuatnya. Tidak ada undangan email atau perubahan Production.

## Bukti dan batas

- `scripts/test-tahfidz-runtime-http.mjs`
- `scripts/test-document-center-http.mjs`
- `scripts/test-library-storage-http.mjs`
- `scripts/test-finance-storage-http.mjs`
- `scripts/smoke-module-reads.mjs` menyediakan pemeriksaan baca dengan token sesi pada origin loopback. Token tidak dicetak. Opsi `--self-test` menggunakan server tiruan.

Hasil baca API memakai tenant uji dan tidak membuktikan semua aksi tulis, semua variasi izin per role, atau tampilan pada deployment hosting terbaru. UAT antarmuka dan rehearsal migrasi Production masih diperlukan.
