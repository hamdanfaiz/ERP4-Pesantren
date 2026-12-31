# Penitipan dan pemulihan kunci konseling

**Status:** prosedur operasional usulan; belum diuji pada hosting dan belum menjadi izin untuk mengaktifkan runtime konseling.

**Pemilik:** Admin dan SuperAdmin lembaga, sesuai keputusan kebijakan konseling.

## Tujuan dan batas

Isi catatan, ringkasan, dan lampiran konseling dienkripsi di server. Server membaca dua nilai rahasia dari environment:

- `COUNSELING_ENCRYPTION_KEY` untuk enkripsi dan dekripsi konten.
- `COUNSELING_FINGERPRINT_KEY` untuk fingerprint HMAC dan identitas replay.

Source mengharuskan masing-masing berupa 64 karakter heksadesimal, berbeda satu sama lain. Gunakan kunci terpisah untuk tiap environment. Jangan menaruh nilai pada `VITE_*`, browser, repository, issue, chat, email, log, atau screenshot.

Database backup dan file Storage berisi ciphertext tetap membutuhkan kedua nilai kunci yang cocok. Mengganti atau membuat kunci baru tidak dapat membuka ciphertext yang dibuat oleh kunci lama. Source saat ini belum memiliki key ring atau rotasi kunci operasional.

## Penitipan sebelum penggunaan data nyata

1. Admin dan SuperAdmin menetapkan siapa yang berwenang mengelola salinan pemulihan untuk setiap environment. Gunakan akun individual dan akses minimum.
2. Simpan nilai aktif pada environment **server** yang tepat. Catat metadata nonrahasia pada inventaris pemulihan: nama environment, nama variabel, versi/catatan perubahan, tanggal, dan penanggung jawab. Jangan catat nilainya.
3. Simpan salinan pemulihan yang sama di penyimpanan rahasia terenkripsi yang disetujui lembaga dan terpisah dari server aplikasi. Pastikan Admin/SuperAdmin yang berwenang dapat memulihkannya ketika server atau akun hosting tidak tersedia.
4. Jaga dua kunci sebagai satu set environment. Jangan menyamakan kunci staging, lokal, dan production. Jangan mengirim kunci melalui chat saat meminta bantuan.
5. Sebelum runtime diaktifkan atau data nyata dicatat, buktikan bahwa salinan dapat diambil dan uji pemulihan dengan fixture sintetis pada staging. Runtime tetap nonaktif sampai pengujian dan penerimaan lembaga selesai.

## Pemulihan environment

1. Pastikan nama environment dan proyek sebelum mengubah pengaturan. Batasi sementara penulisan konseling; jangan melakukan pemulihan kunci pada Production sebagai latihan.
2. Pulihkan **kedua nilai yang sama persis** dari salinan terlindungi ke environment server tujuan. Jangan menghasilkan pasangan pengganti untuk menggantikan kunci yang hilang.
3. Terapkan environment server dan mulai ulang layanan sesuai prosedur hosting. Jangan menampilkan nilai pada output terminal, log deployment, browser, atau tiket.
4. Di staging, jalankan pemeriksaan round-trip menggunakan fixture sintetis: enkripsi/dekripsi catatan, fingerprint lampiran, dan penolakan ciphertext bila kunci sengaja berbeda. Script `npm run test:counseling-attachment-crypto` memakai kunci fixture dan bukan bukti bahwa backup hosting berhasil dipulihkan.
5. Jika data dipulihkan, validasi akses tenant/role dan baca ciphertext uji yang memang dibuat sebelum backup. Jangan menyalin atau mencetak konten konseling nyata untuk membuktikan pemulihan.
6. Catat waktu, environment, pelaksana, hasil round-trip, dan referensi backup tanpa mencatat nilai kunci atau isi catatan. Admin/SuperAdmin meninjau catatan pemulihan.
7. Aktifkan kembali penulisan hanya setelah pemilik sistem menyetujui hasil dan akses baca tetap sesuai kebijakan tenant.

## Jika kunci tidak ditemukan atau perlu diganti

- Biarkan runtime konseling nonaktif dan hentikan penulisan baru. Catat kejadian sebagai insiden akses/pemulihan.
- Cari backup terdahulu melalui prosedur akses rahasia lembaga. Jangan menghapus ciphertext, menimpa variabel dengan kunci baru, atau menandai pemulihan sukses sebelum uji decrypt.
- Jika salinan kunci lama tidak ada, ciphertext lama tidak dapat dipulihkan oleh aplikasi. Eskalasikan kepada Admin/SuperAdmin dan pemilik kebijakan; jangan menjanjikan rekonstruksi.
- Jangan melakukan rotasi dengan sekadar mengganti environment variable. Rotasi memerlukan desain terpisah yang mengidentifikasi versi kunci, mengubah ciphertext secara terkendali, mempertahankan rollback, dan membuktikan hasil pada backup/restore sintetis.

## Bukti dan hal yang masih terbuka

Tes source `scripts/test-counseling-attachment-crypto.ts` membuktikan round-trip fixture kunci dalam proses lokal. `scripts/test-counseling-key-recovery.mjs` menambah pemeriksaan arsip terenkripsi: kunci arsip yang salah ditolak tanpa mengeluarkan plaintext parsial, dan kunci hasil restore membuka ciphertext catatan sintetis lama serta menghasilkan fingerprint lampiran yang sama. Kedua tes lulus pada CI PR #623; tes arsip lulus pada [run 52883516949](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52883516949). Bukti ini tidak membuktikan pengambilan salinan dari vault lembaga, pemulihan akun hosting, restart, atau dekripsi setelah backup environment dipulihkan. Prosedur belum dijalankan pada VQE/Hostinger. Retensi data konseling tetap tanpa penghapusan otomatis sampai lembaga menetapkan kebijakan.

Rujukan implementasi: `src/server/supabaseBoardingCounseling.ts`, `scripts/test-counseling-attachment-crypto.ts`, dan `docs/active/06_DATABASE/BOARDING_COUNSELING_PRIVACY_GATE.md`.
