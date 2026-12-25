# Gerbang privasi konseling Asrama

Status: **implementasi lokal awal; runtime nonaktif; belum siap untuk production**.

Kebijakan awal dari lembaga diterima pada 25 Desember 2026. Jawaban ini mempersempit gerbang kebijakan, tetapi belum cukup untuk mengaktifkan fitur: batas akses santri/wali, masa retensi, koreksi, dan jadwal pemeriksaan audit masih perlu ditetapkan.

Dokumen ini mencatat batas yang sudah diterapkan pada kode serta keputusan lembaga yang masih diperlukan. Isi catatan konseling dapat memuat informasi sangat pribadi; karena itu keberadaan komponen atau migrasi saja tidak berarti fitur layak digunakan.

## Perilaku implementasi saat ini

- UI dan API baru memakai flag `SUPABASE_BOARDING_COUNSELING_RUNTIME_ENABLED` serta `VITE_SUPABASE_BOARDING_COUNSELING_RUNTIME_ENABLED`. Keduanya `false` pada `.env.example`.
- Catatan dienkripsi server dengan AES-256-GCM sebelum dikirim ke database. Kunci enkripsi dan fingerprint memakai variabel server khusus `COUNSELING_ENCRYPTION_KEY` dan `COUNSELING_FINGERPRINT_KEY`, terpisah dari kunci identitas PII umum.
- Tabel mengaktifkan dan memaksa RLS. Tidak ada akses langsung dari `anon` atau `authenticated`; hanya API server tepercaya dapat memanggil RPC.
- Kebijakan lembaga menetapkan konselor yang ditugaskan, Admin, dan SuperAdmin sebagai pihak yang boleh mencatat atau membaca. Implementasi tetap mensyaratkan izin rinci per akun; Admin/SuperAdmin dibatasi pada tenant profil aktif, sementara konselor dibatasi ke santri yang ditugaskan. Penerapan perbedaan akses untuk catatan umum dan catatan terbatas belum dibuat.
- Santri dan wali akan dilibatkan. Jawaban lembaga menyatakan “Ya” atas akses/pemberitahuan/persetujuan, tetapi belum membedakan apakah yang dimaksud adalah pemberitahuan dan persetujuan, salinan catatan lengkap, atau ringkasan yang disetujui konselor. Karena itu, saat ini Santri dan Wali tetap tidak dapat membaca data apa pun melalui aplikasi.
- Konselor yang ditugaskan memilih tingkat kerahasiaan kasus. Matriks dampak pilihan tersebut—siapa melihat isi, apakah Santri/Wali menerima pemberitahuan atau ringkasan, serta apakah lampiran, cetak, dan ekspor boleh digunakan—belum ditetapkan. Implementasi saat ini belum menyediakan tingkat kerahasiaan, lampiran, luring, ekspor, sunting, atau hapus.
- Ledger audit mencatat pembuatan sesi dan pembacaan sesi dengan metadata saja; isi catatan tidak disalin ke ledger.
- Database menyimpan identitas relasional, tanggal, topik, dan status tindak lanjut dalam kolom terpisah dari isi terenkripsi. Kolom metadata tersebut tetap dibatasi oleh RPC server dan cakupan tenant.
- Saat ini ada satu kunci enkripsi server tanpa key ring atau rotasi otomatis. Kehilangan atau mengganti kunci tanpa prosedur re-enkripsi akan membuat isi lama tidak dapat dibaca. Pemulihan kunci dan rancangan rotasi harus diuji sebelum data nyata disimpan.

## Keputusan lembaga yang sudah diterima

- **Akses staf:** konselor yang ditugaskan, Admin, dan SuperAdmin boleh mencatat/membaca, dibatasi tenant dan izin rinci per akun.
- **Eskalasi mendesak:** tidak ada akses darurat otomatis di aplikasi. Pimpinan lembaga tertinggi dan orang tua dihubungi melalui kanal eksternal.
- **Persetujuan penghapusan:** Admin dan SuperAdmin menyetujui penghapusan. Keputusan ini belum menetapkan kapan record memenuhi syarat dihapus.
- **Audit:** Admin dan SuperAdmin bertanggung jawab meninjau riwayat akses. Frekuensi peninjauan belum ditentukan.
- **Kunci:** Admin dan SuperAdmin bertanggung jawab atas cadangan dan pemulihan kunci. Kunci tetap rahasia server dan tidak boleh ditampilkan atau dikirim melalui aplikasi/chat. Rincian operator, lokasi backup, otorisasi pemulihan, dan latihan pemulihan belum ditentukan.
- **Klasifikasi kasus:** konselor yang ditugaskan memilih tingkat kerahasiaan per kasus; konsekuensi akses dan fasilitas untuk tiap pilihan belum ditentukan.

## Keputusan lembaga yang masih diperlukan sebelum implementasi lengkap

1. Tentukan secara eksplisit apakah Santri/Wali menerima (a) pemberitahuan dan persetujuan tanpa akses catatan, (b) ringkasan yang dipilih konselor, atau (c) catatan lengkap untuk kategori tertentu. Tentukan juga siapa yang menyetujui akses Wali.
2. Tentukan masa retensi, titik awal hitung, pengecualian kasus aktif, proses persetujuan penghapusan oleh Admin/SuperAdmin, serta bagaimana penghapusan menjangkau backup.
3. Tetapkan metode koreksi. Rekomendasi aman: catatan lama tidak ditimpa; koreksi dibuat sebagai entri tambahan berisi alasan, waktu, dan pelaku, dengan relasi ke catatan asal. Ini belum disetujui atau dibangun.
4. Tetapkan frekuensi peninjauan audit oleh Admin/SuperAdmin dan proses tindak lanjut bila akses tidak sesuai.
5. Untuk setiap tingkat kerahasiaan yang dipilih konselor, tetapkan apakah lampiran, cetak, dan ekspor dapat digunakan; siapa penerimanya; dan apakah Santri/Wali menerima pemberitahuan atau ringkasan. Fitur tersebut tetap nonaktif sampai matriks ini disepakati.
6. Tetapkan tujuan/pemberitahuan/persetujuan sebelum sesi menurut prosedur lembaga. Jawaban “Ya” yang diterima belum menguraikan tahap dan pihak yang memberi persetujuan.
7. Tinjau persyaratan hukum/kebijakan lembaga sebelum menyimpan catatan nyata.

## Gerbang teknis berikutnya

1. Jalankan migrasi dan pgTAP hanya pada database lokal/tenant uji terisolasi; jangan menerapkan ke VQE atau PTSAS tanpa persetujuan terpisah.
2. Uji lint, RBAC, enkripsi/tamper, tenant isolation, penugasan, hak baca Ustadz, audit akses dan batas ukuran.
3. Periksa backup/restore terisolasi dan pemulihan kedua kunci khusus tanpa menampilkan nilai kunci.
4. Lakukan UAT dengan fixture sintetis, tanpa catatan pribadi nyata.
5. Terapkan matriks kerahasiaan dan alur Santri/Wali setelah kebijakan lengkap, lalu uji semua kombinasi role, izin, tenant, klasifikasi, lampiran, cetak, dan ekspor.
6. Aktifkan flag hanya setelah keputusan lembaga dan hasil UAT ditinjau.

## Yang belum boleh dinyatakan

Belum ada klaim bahwa retensi atau kepatuhan legal telah disetujui, bahwa alur penghapusan tersedia, bahwa hak akses telah diterima lembaga, atau bahwa fitur dapat diaktifkan pada instalasi mana pun. Tidak ada migrasi database staging/Production yang dilakukan oleh checkpoint ini.

