# Gerbang privasi konseling Asrama

Status: **implementasi lokal awal; runtime nonaktif; belum siap untuk production**.

Dokumen ini mencatat batas yang sudah diterapkan pada kode serta keputusan lembaga yang masih diperlukan. Isi catatan konseling dapat memuat informasi sangat pribadi; karena itu keberadaan komponen atau migrasi saja tidak berarti fitur layak digunakan.

## Perilaku implementasi saat ini

- UI dan API baru memakai flag `SUPABASE_BOARDING_COUNSELING_RUNTIME_ENABLED` serta `VITE_SUPABASE_BOARDING_COUNSELING_RUNTIME_ENABLED`. Keduanya `false` pada `.env.example`.
- Catatan dienkripsi server dengan AES-256-GCM sebelum dikirim ke database. Kunci enkripsi dan fingerprint memakai variabel server khusus `COUNSELING_ENCRYPTION_KEY` dan `COUNSELING_FINGERPRINT_KEY`, terpisah dari kunci identitas PII umum.
- Tabel mengaktifkan dan memaksa RLS. Tidak ada akses langsung dari `anon` atau `authenticated`; hanya API server tepercaya dapat memanggil RPC.
- Setiap peran harus memperoleh izin per akun untuk tab, tindakan pencatatan, identitas santri, dan isi catatan; hak Admin tidak otomatis membuka catatan rahasia. Admin dan SuperAdmin yang diberi izin dapat meninjau sesi pada tenant profil aktifnya. Ustadz yang diberi izin hanya dapat memilih santri dengan penugasan Asrama aktif dan membaca sesi yang ia catat sendiri.
- Santri dan wali tidak memperoleh akses. Perangkat luring, antrean lokal, ekspor, sunting, dan hapus belum disediakan.
- Ledger audit mencatat pembuatan sesi dan pembacaan sesi dengan metadata saja; isi catatan tidak disalin ke ledger.
- Database menyimpan identitas relasional, tanggal, topik, dan status tindak lanjut dalam kolom terpisah dari isi terenkripsi. Kolom metadata tersebut tetap dibatasi oleh RPC server dan cakupan tenant.
- Saat ini ada satu kunci enkripsi server tanpa key ring atau rotasi otomatis. Kehilangan atau mengganti kunci tanpa prosedur re-enkripsi akan membuat isi lama tidak dapat dibaca. Pemulihan kunci dan rancangan rotasi harus diuji sebelum data nyata disimpan.

## Keputusan lembaga sebelum aktivasi

1. Tetapkan akun mana yang boleh membuat, melihat, meninjau, dan menerima alih sesi. Implementasi mewajibkan izin per akun untuk semua peran; Ustadz juga dibatasi ke santri yang ditugaskan dan sesi buatannya sendiri, sedangkan Admin/SuperAdmin yang diberi izin dapat meninjau sesi tenant.
2. Tetapkan tujuan pengumpulan dan pemberitahuan/persetujuan yang sesuai untuk santri atau wali.
3. Tetapkan masa retensi, pemicu penghapusan, pengecualian perkara aktif, dan tata cara pemusnahan cadangan. Saat ini record bersifat append-only dan belum memiliki operasi retensi/penghapusan.
4. Tetapkan kapan rujukan atau eskalasi harus dibuat serta siapa penerimanya. Jenis kasus sensitif tidak boleh dimasukkan ke field bebas tanpa prosedur yang disetujui.
5. Tentukan penanggung jawab akses darurat, peninjauan audit akses, respons insiden, backup dan pemulihan kunci.
6. Tinjau persyaratan hukum/kebijakan lembaga yang berlaku sebelum menyimpan catatan nyata.

## Gerbang teknis berikutnya

1. Jalankan migrasi dan pgTAP hanya pada database lokal/tenant uji terisolasi; jangan menerapkan ke VQE atau PTSAS tanpa persetujuan terpisah.
2. Uji lint, RBAC, enkripsi/tamper, tenant isolation, penugasan, hak baca Ustadz, audit akses dan batas ukuran.
3. Periksa backup/restore terisolasi dan pemulihan kedua kunci khusus tanpa menampilkan nilai kunci.
4. Lakukan UAT dengan fixture sintetis, tanpa catatan pribadi nyata.
5. Aktifkan flag hanya setelah keputusan lembaga dan hasil UAT ditinjau.

## Yang belum boleh dinyatakan

Belum ada klaim bahwa retensi atau kepatuhan legal telah disetujui, bahwa alur penghapusan tersedia, bahwa hak akses telah diterima lembaga, atau bahwa fitur dapat diaktifkan pada instalasi mana pun. Tidak ada migrasi database staging/Production yang dilakukan oleh checkpoint ini.
