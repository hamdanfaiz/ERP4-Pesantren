# Gerbang privasi konseling Asrama

Status: **implementasi lokal awal; runtime nonaktif; belum siap untuk production**.

Kebijakan lembaga diperbarui pada 25 Desember 2026. Implementasi lokal kini mendukung dua cakupan akses yang dipilih per sesi oleh Ustadz/konselor yang ditugaskan. Fitur tetap nonaktif dan belum siap untuk production; beberapa keputusan kebijakan dan UAT masih terbuka.

Dokumen ini mencatat batas yang sudah diterapkan pada kode serta keputusan lembaga yang masih diperlukan. Isi catatan konseling dapat memuat informasi sangat pribadi; karena itu keberadaan komponen atau migrasi saja tidak berarti fitur layak digunakan.

## Perilaku implementasi saat ini

- UI dan API baru memakai flag `SUPABASE_BOARDING_COUNSELING_RUNTIME_ENABLED` serta `VITE_SUPABASE_BOARDING_COUNSELING_RUNTIME_ENABLED`. Keduanya `false` pada `.env.example`.
- Catatan dienkripsi server dengan AES-256-GCM sebelum dikirim ke database. Kunci enkripsi dan fingerprint memakai variabel server khusus `COUNSELING_ENCRYPTION_KEY` dan `COUNSELING_FINGERPRINT_KEY`, terpisah dari kunci identitas PII umum.
- Tabel mengaktifkan dan memaksa RLS. Tidak ada akses langsung dari `anon` atau `authenticated`; hanya API server tepercaya dapat memanggil RPC.
- Kebijakan lembaga menetapkan konselor yang ditugaskan, Admin, dan SuperAdmin sebagai pihak yang boleh mencatat atau membaca. Izin rinci per akun tetap diwajibkan; Admin/SuperAdmin dibatasi pada tenant profil aktif.
- Kolom `case_visibility` memakai default `restricted` agar akses data lama tidak meluas. `restricted` hanya dapat dibaca pencatat, Admin, dan SuperAdmin. Saat ini `assigned_counselors` dapat dibaca Ustadz lain yang lolos izin rinci `boarding.field.counseling-notes` dan memiliki penugasan Asrama aktif ke santri tersebut; Admin/SuperAdmin tetap dibatasi ke tenant aktif. RPC menegakkan klasifikasi serta tenant.
- **Batas penugasan konselor perlu diperketat atau dikonfirmasi.** `boarding_staff_assignments` menugaskan staf ke kamar/gedung, bukan secara eksplisit menunjuk konselor untuk kasus. Cakupan `assigned_counselors` dapat mencakup Ustadz yang ditugaskan melalui kamar/gedung meski bukan konselor yang ditunjuk khusus. Default tetap `restricted` dan runtime nonaktif. Jangan memakai cakupan yang lebih luas sebelum lembaga mengonfirmasi bahwa penugasan Asrama juga merupakan penugasan konselor atau sistem memakai relasi penugasan konselor yang eksplisit.
- Santri dan wali akan menerima pemberitahuan/persetujuan serta ringkasan yang dipilih konselor; keduanya tidak mendapat catatan mentah. Pilihan ini sudah diterima, tetapi alur pemberitahuan, persetujuan, dan ringkasan belum diimplementasikan. Sampai siap, aplikasi tidak menampilkan catatan atau ringkasan kepada mereka.
- Cakupan pilihan di atas memengaruhi pembaca staf. Pilihan per sesi untuk lampiran, luring, ekspor, cetak, serta koreksi/hapus belum tersedia; fungsi tersebut tidak boleh dianggap aktif hanya karena cakupan staf sudah dipilih.
- Ledger audit mencatat pembuatan sesi dan pembacaan sesi dengan metadata saja; isi catatan tidak disalin ke ledger.
- Database menyimpan identitas relasional, tanggal, topik, dan status tindak lanjut dalam kolom terpisah dari isi terenkripsi. Kolom metadata tersebut tetap dibatasi oleh RPC server dan cakupan tenant.
- Saat ini ada satu kunci enkripsi server tanpa key ring atau rotasi otomatis. Kehilangan atau mengganti kunci tanpa prosedur re-enkripsi akan membuat isi lama tidak dapat dibaca. Pemulihan kunci dan rancangan rotasi harus diuji sebelum data nyata disimpan.

## Keputusan lembaga yang sudah diterima

- **Akses staf:** konselor yang ditugaskan, Admin, dan SuperAdmin boleh mencatat/membaca, dibatasi tenant dan izin rinci per akun.
- **Eskalasi mendesak:** tidak ada akses darurat otomatis di aplikasi. Pimpinan lembaga tertinggi dan orang tua dihubungi melalui kanal eksternal.
- **Persetujuan penghapusan:** Admin dan SuperAdmin menyetujui penghapusan. Keputusan ini belum menetapkan kapan record memenuhi syarat dihapus.
- **Audit:** Admin dan SuperAdmin bertanggung jawab meninjau riwayat akses. Frekuensi peninjauan belum ditentukan.
- **Kunci:** Admin dan SuperAdmin bertanggung jawab atas cadangan dan pemulihan kunci. Kunci tetap rahasia server dan tidak boleh ditampilkan atau dikirim melalui aplikasi/chat. Rincian operator, lokasi backup, otorisasi pemulihan, dan latihan pemulihan belum ditentukan.
- **Klasifikasi kasus:** konselor yang ditugaskan memilih akses terbatas atau akses untuk konselor lain yang berizin dan memiliki penugasan santri. Mode terbatas menjadi default. Pengaturan ini tidak memberi akses kepada Santri/Wali dan belum mengizinkan lampiran, ekspor, cetak, atau luring.
- **Santri/Wali:** pemberitahuan/persetujuan dan ringkasan yang dipilih konselor; catatan mentah tidak dibuka. Alur teknis belum tersedia.
- **Retensi:** mengikuti kebijakan lembaga; durasi, titik awal, pengecualian, dan penghapusan dari backup belum ditentukan. Penghapusan tetap nonaktif.

## Keputusan lembaga yang masih diperlukan sebelum implementasi lengkap

1. Implementasikan pemberitahuan dan persetujuan sebelum sesi serta ringkasan pilihan konselor bagi Santri/Wali. Tentukan siapa yang memberi persetujuan, cara mencatat/mencabutnya, dan bagaimana tautan Wali dibatasi ke anak terkait. Catatan mentah tetap tidak dapat diakses.
2. Tentukan durasi retensi, titik awal, pengecualian kasus aktif, proses persetujuan penghapusan oleh Admin/SuperAdmin, serta cara penghapusan menjangkau backup. Jawaban saat ini menunjuk kebijakan lembaga, tetapi belum menentukan durasi/proses; penghapusan tetap nonaktif.
3. Pastikan apakah penugasan Ustadz ke kamar/gedung sudah cukup untuk dianggap sebagai penugasan konselor. Jika tidak, batasi berbagi catatan sampai ada relasi penugasan konselor yang eksplisit.
4. Tetapkan metode koreksi. Rekomendasi aman: jangan menimpa catatan lama; buat entri koreksi yang menyimpan alasan, waktu, pelaku, dan relasi ke catatan asal.
5. Tetapkan frekuensi tinjauan audit dan tindak lanjut bila akses tidak sesuai.
6. Untuk lampiran, cetak, ekspor, dan luring, definisikan penerima dan audit per kasus. Lembaga meminta pilihan per kasus oleh konselor yang ditugaskan; fiturnya belum tersedia.
7. Tinjau persyaratan hukum/kebijakan lembaga sebelum menyimpan catatan nyata.

## Gerbang teknis berikutnya

1. Jalankan migrasi dan pgTAP hanya pada database lokal/tenant uji terisolasi; jangan menerapkan ke VQE atau PTSAS tanpa persetujuan terpisah.
2. Uji lint, RBAC, enkripsi/tamper, tenant isolation, penugasan, kedua cakupan baca Ustadz, audit akses, dan batas ukuran.
3. Periksa backup/restore terisolasi dan pemulihan kedua kunci khusus tanpa menampilkan nilai kunci.
4. Lakukan UAT dengan fixture sintetis, tanpa catatan pribadi nyata.
5. Terapkan alur Santri/Wali setelah kebijakan lengkap; uji semua kombinasi role, izin, tenant, dan klasifikasi. Lampiran/cetak/ekspor perlu implementasi terpisah dengan kontrol per kasus sebelum dapat diuji.
6. Aktifkan flag hanya setelah keputusan lembaga dan hasil UAT ditinjau.

## Yang belum boleh dinyatakan

Belum ada klaim bahwa retensi atau kepatuhan legal telah disetujui, bahwa alur penghapusan tersedia, bahwa hak akses telah diterima lembaga, atau bahwa fitur dapat diaktifkan pada instalasi mana pun. Tidak ada migrasi database staging/Production yang dilakukan oleh checkpoint ini.
