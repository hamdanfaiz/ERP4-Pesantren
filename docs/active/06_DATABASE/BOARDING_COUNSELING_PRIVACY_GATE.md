# Gerbang privasi konseling Asrama

Status: **CI lint, build, pgTAP, dan replay migrasi sintetis lulus pada head PR #623 `87c0a20034c1dfa1a0ab1cae150eec2f5745921c`; runtime tetap nonaktif; perubahan tambahan pada worktree lokal, UAT konseling, pemulihan kunci, serta alur portal belum selesai; belum siap untuk production**.

Kebijakan lembaga diperbarui pada 25 Desember 2026. Implementasi lokal kini mendukung dua cakupan akses yang dipilih per sesi oleh Ustadz/konselor yang ditugaskan. Fitur tetap nonaktif dan belum siap untuk production; beberapa keputusan kebijakan dan UAT masih terbuka.

Dokumen ini mencatat batas yang sudah diterapkan pada kode serta keputusan lembaga yang masih diperlukan. Isi catatan konseling dapat memuat informasi sangat pribadi; karena itu keberadaan komponen atau migrasi saja tidak berarti fitur layak digunakan.

## Perilaku implementasi saat ini

- UI dan API baru memakai flag `SUPABASE_BOARDING_COUNSELING_RUNTIME_ENABLED` serta `VITE_SUPABASE_BOARDING_COUNSELING_RUNTIME_ENABLED`. Keduanya `false` pada `.env.example`.
- Catatan dienkripsi server dengan AES-256-GCM sebelum dikirim ke database. Kunci enkripsi dan fingerprint memakai variabel server khusus `COUNSELING_ENCRYPTION_KEY` dan `COUNSELING_FINGERPRINT_KEY`, terpisah dari kunci identitas PII umum.
- Tabel mengaktifkan dan memaksa RLS. Tidak ada akses langsung dari `anon` atau `authenticated`; hanya API server tepercaya dapat memanggil RPC.
- Kebijakan lembaga menetapkan konselor yang ditugaskan, Admin, dan SuperAdmin sebagai pihak yang boleh mencatat atau membaca. Izin rinci per akun tetap diwajibkan; Admin/SuperAdmin dibatasi pada tenant profil aktif.
- Kolom `case_visibility` memakai default `restricted` agar data lama tidak meluas aksesnya. `restricted` hanya dapat dibaca pencatat, Admin, dan SuperAdmin. `assigned_counselors` memakai tabel `boarding_counseling_case_counselors`; hanya Ustadz aktif yang dipilih satu per satu untuk kasus itu dan masih memiliki izin rinci dapat membaca catatan. Admin/SuperAdmin tetap dibatasi ke tenant aktif. Penempatan kamar/gedung tidak memberi maupun membatasi akses catatan.
- Penambahan/pencabutan penerima dilakukan oleh konselor pencatat dengan izin terpisah `boarding.action.manage-counseling-assignees`. Kandidat adalah akun Ustadz aktif dalam tenant yang memiliki izin tab, identitas, dan catatan konseling; penempatan kamar bukan syarat untuk menerima penugasan eksplisit. Daftar santri untuk pencatatan hanya disediakan lewat endpoint yang mensyaratkan izin `record-counseling`; endpoint baca catatan tidak membawa seluruh roster ke konselor yang hanya diberi hak baca. RPC memeriksa ulang tenant, status, role dan izin saat penugasan disimpan serta setiap catatan dibaca. Cakupan bersama pada record lama dari draft berbasis penempatan kamar akan dipersempit menjadi `restricted`, karena tidak ada penerima eksplisit yang bisa dipertahankan. Pencabutan berlaku pada pembacaan berikutnya. Akses dari halaman yang sudah terbuka tidak dapat ditarik dari memori browser sebelum halaman ditutup/di-refresh; catatan tidak disimpan luring.
- Santri dan wali akan mendapat pemberitahuan/persetujuan serta ringkasan yang dipilih konselor; keduanya tidak mendapat catatan mentah. Pilihan kebijakan ini sudah diterima, tetapi alur pemberitahuan, persetujuan dan penerbitan ringkasan belum diimplementasikan. Sampai siap, aplikasi tidak menampilkan catatan atau ringkasan kepada mereka.
- Relasi portal yang dapat dipakai ulang sudah tersedia: identitas Santri memakai `profiles.linked_santri_id`; akun Wali memakai `guardian_user_accounts` dan `guardian_students`, diperiksa oleh `guardian_can_access_student`. Belum ada tabel/payload ringkasan atau catatan persetujuan khusus konseling. Gunakan relasi tepercaya yang ada dan jangan membuat salinan pemetaan wali–santri.
- Persetujuan di CRM saat ini adalah persetujuan pemasaran (`crm_contacts.marketing_consent`), bukan persetujuan konseling. Jangan memakai kolom itu untuk memutus akses atau persetujuan sesi konseling.
- Cakupan pilihan di atas memengaruhi pembaca staf. Pilihan per sesi untuk lampiran, luring, ekspor, cetak, serta koreksi/hapus belum tersedia; fungsi tersebut tidak boleh dianggap aktif hanya karena cakupan staf sudah dipilih.
- Ledger audit mencatat pembuatan sesi dan pembacaan sesi dengan metadata saja; isi catatan tidak disalin ke ledger.
- Database menyimpan identitas relasional, tanggal, topik, dan status tindak lanjut dalam kolom terpisah dari isi terenkripsi. Kolom metadata tersebut tetap dibatasi oleh RPC server dan cakupan tenant.
- Saat ini ada satu kunci enkripsi server tanpa key ring atau rotasi otomatis. Kehilangan atau mengganti kunci tanpa prosedur re-enkripsi akan membuat isi lama tidak dapat dibaca. Pemulihan kunci dan rancangan rotasi harus diuji sebelum data nyata disimpan.

## Keputusan lembaga yang sudah diterima

- **Akses catatan mentah per kasus:** konselor pencatat dan konselor lain yang ditunjuk satu per satu pada kasus tersebut boleh membaca sesuai izin rinci. Jabatan, unit, atau kelompok konselor tidak memberi akses otomatis. Admin dan SuperAdmin tetap dapat membaca dalam tenant aktif jika memiliki izin rinci.
- **Eskalasi mendesak:** tidak ada akses darurat otomatis di aplikasi. Pimpinan lembaga tertinggi dan orang tua dihubungi melalui kanal eksternal.
- **Persetujuan penghapusan:** Admin dan SuperAdmin menyetujui penghapusan. Keputusan ini belum menetapkan kapan record memenuhi syarat dihapus.
- **Audit:** Admin dan SuperAdmin bertanggung jawab meninjau riwayat akses. Frekuensi peninjauan belum ditentukan.
- **Kunci:** Admin dan SuperAdmin bertanggung jawab atas cadangan dan pemulihan kunci. Kunci tetap rahasia server dan tidak boleh ditampilkan atau dikirim melalui aplikasi/chat. Rincian operator, lokasi backup, otorisasi pemulihan, dan latihan pemulihan belum ditentukan.
- **Klasifikasi kasus:** konselor pencatat memilih akses terbatas atau memilih satu per satu akun Ustadz lain yang berizin untuk kasus itu. Mode terbatas menjadi default. Penempatan kamar/gedung tidak memberi akses otomatis dan bukan syarat penugasan konselor kasus. Pengaturan ini tidak memberi akses kepada Santri/Wali dan belum mengizinkan lampiran, ekspor, cetak, atau luring.
- **Santri/Wali:** lembaga memilih pemberitahuan/persetujuan dan ringkasan yang ditulis/dipilih konselor untuk kasus yang boleh dibagikan. Catatan mentah tidak pernah dibuka melalui pilihan ini. Alur teknis dan izin portal belum diimplementasikan.
- **Retensi:** lembaga memilih mengikuti kebijakan lembaga. Durasi, titik awal perhitungan, pengecualian, dan penghapusan dari backup belum diberikan; penghapusan tetap nonaktif sampai ketentuan tersebut disepakati.

## Keputusan lembaga yang masih diperlukan sebelum implementasi lengkap

1. Implementasikan pemberitahuan dan persetujuan sebelum sesi serta ringkasan pilihan konselor bagi Santri/Wali. Tentukan siapa yang memberi persetujuan untuk Santri dan Wali, bagaimana persetujuan dicatat/dicabut, dan bagaimana tautan wali dibatasi ke anak terkait. Catatan mentah tetap tidak dapat diakses.
2. Tentukan durasi retensi, titik awal hitung, pengecualian kasus aktif, proses persetujuan penghapusan oleh Admin/SuperAdmin, serta bagaimana penghapusan menjangkau backup. Jawaban saat ini menunjuk ke kebijakan lembaga, tetapi belum menetapkan durasi atau proses; penghapusan tetap nonaktif.
3. Tetapkan metode koreksi. Rekomendasi aman: catatan lama tidak ditimpa; koreksi dibuat sebagai entri tambahan berisi alasan, waktu, dan pelaku, dengan relasi ke catatan asal. Ini belum disetujui atau dibangun.
4. Tetapkan frekuensi peninjauan audit oleh Admin/SuperAdmin dan proses tindak lanjut bila akses tidak sesuai.
5. Lembaga meminta pilihan per kasus oleh konselor yang ditugaskan untuk lampiran, cetak, ekspor dan luring. Definisikan penerima serta jejak audit tiap fungsi; semuanya belum tersedia dan tetap dinonaktifkan.
6. Tinjau persyaratan hukum/kebijakan lembaga sebelum menyimpan catatan nyata.

## Rancangan minimal untuk alur Santri/Wali

- Pakai relasi Santri dan Wali yang sudah ada. Jangan menduplikasi pemetaan wali–santri atau menganggap hubungan keluarga sebagai persetujuan.
- Ringkasan konselor harus disimpan sebagai konten terpisah dari catatan mentah dan mempunyai pemeriksaan akses server sendiri. Endpoint Santri/Wali hanya boleh mengembalikan ringkasan yang sudah dipilih/publikasi; tidak boleh mengembalikan ciphertext catatan mentah.
- Catat permintaan pemberitahuan, persetujuan/penolakan/pencabutan, versi teks persetujuan, penerima, waktu dan aktor sebagai metadata audit. Jangan menyimpulkan persetujuan dari role, tautan akun, atau dibukanya halaman.
- Default ringkasan tidak dipublikasikan sebelum pihak yang diwajibkan oleh kebijakan menyetujui. Pihak dan aturan persetujuan itu masih harus ditentukan oleh lembaga; jangan menebak kewajiban Santri versus Wali.
- Perubahan persetujuan mengatur akses ke depan. Koreksi catatan dan retensi mengikuti gerbang tersendiri; jangan menghapus atau menimpa isi mentah secara otomatis.

## Gerbang teknis berikutnya

1. Migrasi, pgTAP, dan replay pada data sintetis terisolasi lulus pada head PR #623 `87c0a20034c1dfa1a0ab1cae150eec2f5745921c`: [CI database run 4167](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51758653900) dan [CI replay run 346](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/51758653895). Ini bukan penerapan ke VQE/PTSAS atau bukti pemulihan Production.
2. Tes tambahan yang ada di worktree aktif sesudah head tersebut perlu dijalankan terhadap cabang tersinkron; runtime staging dan UAT lembaga belum terverifikasi.
3. Periksa backup/restore terisolasi dan pemulihan kedua kunci khusus tanpa menampilkan nilai kunci.
4. Lakukan UAT dengan fixture sintetis, tanpa catatan pribadi nyata.
5. Terapkan alur Santri/Wali setelah kebijakan lengkap; uji semua kombinasi role, izin, tenant, dan klasifikasi. Lampiran/cetak/ekspor perlu implementasi terpisah dengan kontrol per kasus sebelum dapat diuji.
6. Aktifkan flag hanya setelah keputusan lembaga dan hasil UAT ditinjau.

## Yang belum boleh dinyatakan

Belum ada klaim bahwa retensi atau kepatuhan legal telah disetujui, bahwa alur penghapusan tersedia, bahwa hak akses telah diterima lembaga, atau bahwa fitur dapat diaktifkan pada instalasi mana pun. Tidak ada migrasi database staging/Production yang dilakukan oleh checkpoint ini.
