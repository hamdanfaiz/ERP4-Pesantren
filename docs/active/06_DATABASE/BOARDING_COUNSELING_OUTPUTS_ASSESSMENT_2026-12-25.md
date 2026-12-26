# Assessment kapabilitas keluaran konseling

Tanggal: 25 Desember 2026
Status: keputusan privasi telah diterjemahkan menjadi implementasi untuk pilihan cetak/ekspor dan lampiran privat per kasus. Source, migrasi, dan pgTAP tercakup di PR #623 (draft); uji unit enkripsi lampiran lulus lokal, sedangkan replay database terisolasi masih menunggu CI. Runtime tetap nonaktif.

## Keputusan dan prinsip

Lembaga memilih konselor lain secara eksplisit untuk setiap kasus. Hanya konselor pencatat dan konselor yang ditugaskan pada kasus itu yang dapat membaca catatan mentah, setelah izin akun dan tenant lolos pemeriksaan ulang. Admin dan SuperAdmin dapat meninjau dalam tenant aktif dengan izin rinci. Default kasus tetap terbatas.

Lembaga juga meminta pilihan per kasus untuk kapabilitas tambahan. Pilihan harus dibuat oleh konselor yang bertanggung jawab atas kasus; pilihan tidak mengubah daftar pembaca catatan mentah. Ini berarti mengizinkan sebuah keluaran tidak otomatis mengizinkan Santri, Wali, atau staf lain membaca catatan.

## Existing system analysis

Dasar privasi sudah berada pada tiga migrasi konseling:

- `supabase/migrations/20270909000000_boarding_counseling_confidential_sessions.sql` menyimpan ciphertext catatan, metadata sesi, dan audit baca/tulis. Tabel memaksa RLS dan akses browser langsung ditolak.
- `supabase/migrations/20270910000000_boarding_counseling_case_access_scope.sql` menambahkan cakupan `restricted` atau `assigned_counselors`.
- `supabase/migrations/20270911000000_boarding_counseling_explicit_case_counselors.sql` mengganti akses berdasarkan penempatan kamar dengan daftar konselor eksplisit per sesi, mencatat penugasan/pencabutan, dan memeriksa izin saat baca.

Layanan server mengenkripsi/mendekripsi catatan di `src/server/supabaseBoardingCounseling.ts`. Route terautentikasi ada di `server.ts`; kontrak browser ada di `src/services/boardingCounselingApi.ts`; antarmuka ada di `src/pages/SupabaseBoardingCounselingManager.tsx`; katalog izin ada di `src/rbac.ts`. Runtime konseling tetap nonaktif pada `.env.example`.

Pola file privat yang bisa dipakai sebagai referensi teknis ada di `src/server/supabaseDocuments.ts`, `src/server/supabaseLibraryAssets.ts`, dan `supabase/migrations/20270117000000_document_center_core.sql`. Pola tersebut memberi reservasi unggah terikat path, verifikasi ukuran/hash, dan unduhan lewat server.

## Capability mapping

| Kapabilitas | Status | Pendekatan aman |
| --- | --- | --- |
| Catatan mentah dan pembaca kasus | Already Implemented | Pertahankan pilihan kasus terbatas atau konselor yang ditunjuk eksplisit; tetap periksa izin dan tenant pada setiap baca. |
| Lampiran kasus | Implemented locally; validation pending | Metadata ber-tenant/RLS dan bucket privat. Konselor Ustadz pencatat atau penerima eksplisit dapat memilih aktif/nonaktif per kasus dan mengunggah PDF/PNG/JPEG ≤10 MB. Server mengenkripsi bytes AES-256-GCM sebelum Storage; Admin/SuperAdmin atau konselor hanya dapat membaca dengan izin aksi, field catatan, tenant, dan cakupan kasus. Setiap unduh memeriksa ulang akses. Default mati; Santri/Wali tidak mendapat bytes mentah. |
| Cetak catatan | Implemented locally; validation pending | Default mati per kasus. UI meminta otorisasi server dan audit sebelum menyiapkan lembar cetak satu kasus. Izin aksi terpisah. Salinan kertas tidak dapat ditarik kembali. |
| Ekspor catatan | Implemented locally; validation pending | Default mati per kasus. UI meminta otorisasi server dan audit sebelum ekspor CSV satu kasus. Izin aksi terpisah. File unduhan tidak dapat dicabut setelah tersimpan di perangkat. |
| Akses luring | Deferred / tidak untuk rilis awal | Tetap tidak tersedia. Pencabutan akses server tidak dapat menghapus cache pada perangkat yang sedang luring; aplikasi juga belum memiliki penyimpanan lokal terenkripsi dan prosedur pencabutan kunci perangkat yang diuji. |
| Koreksi catatan | Unknown / Requires Verification | Jangan menimpa atau menghapus isi lama. Rekomendasi awal adalah addendum terenkripsi yang menunjuk catatan asal, menyimpan alasan/pelaku/waktu, dan masuk audit. Perlu persetujuan metode koreksi lembaga sebelum skema/API dibangun. |
| Hapus dan retensi | Unknown / Requires Verification | Tidak aktif. Durasi, tanggal mulai hitung, pengecualian, approval Admin/SuperAdmin, dan penghapusan dari backup belum ditetapkan. |
| Ringkasan Santri/Wali | Needs Integration, implementation pending | Keputusan lembaga: Santri dan Wali menerima pemberitahuan/persetujuan serta ringkasan yang dipilih konselor, tanpa catatan mentah. Gunakan relasi portal yang sudah ada; implementasikan ringkasan terpisah. Alur persetujuan, pencabutan, serta kondisi jika akun/relasi Wali tidak tersedia masih perlu dirinci. |

## Rancangan minimal yang direkomendasikan

1. Increment lokal menambahkan pilihan terpisah untuk cetak, ekspor, dan lampiran. Semuanya mulai `false` pada data baru dan lama. Konselor Ustadz pencatat atau penerima eksplisit mengubah cetak/ekspor dengan izin `manage-counseling-output` dan lampiran dengan `manage-counseling-attachments`. Admin/SuperAdmin dapat membaca lampiran dengan `read-counseling-attachments`. Semua akses tetap memerlukan izin field catatan dan cakupan kasus terkini.
2. Gunakan kolom terstruktur pada `boarding_counseling_sessions` untuk pilihan boolean; jangan menyimpan kebijakan otorisasi dalam teks bebas. Keluaran hanya tersedia jika pilihan kasus aktif, izin aksi akun aktif, dan pembaca masih lolos cakupan kasus.
3. Catat perubahan pilihan dan permintaan cetak/ekspor sebagai metadata audit baru. Audit tidak memuat catatan, file, isi ringkasan, token, maupun fingerprint isi.
4. Untuk lampiran, gunakan bucket privat baru yang tidak memberi izin browser langsung. Jangan mengirim URL bertanda tangan berumur panjang kepada pengguna kasus. Supabase menyatakan permintaan melalui signed URL melewati pemeriksaan policy sampai URL kedaluwarsa dan URL individual tidak dapat dicabut; karena penugasan konselor dapat dicabut, unduhan konseling sebaiknya melalui route server yang memeriksa ulang akses sebelum mengirim bytes. Referensi: [kontrol akses Storage](https://supabase.com/docs/guides/storage/security/access-control), [unduhan Storage privat](https://supabase.com/docs/guides/storage/serving/downloads).
5. Lampiran lokal memakai validasi signature, batas ukuran, hash ciphertext, AES-256-GCM dengan AAD tenant/kasus/ID/tipe, bucket privat, serta unduhan terotorisasi tanpa signed URL. pgTAP dan replay migrasi tambahan perlu lulus; uji pemulihan kunci serta UAT staging sintetis juga masih diperlukan. Tahap selanjutnya adalah addendum koreksi setelah metode disetujui. Akses luring tetap ditunda.
6. Pertahankan flag runtime `false` sampai migrasi, pgTAP, autentikasi route, isolasi tenant, audit, pemulihan kunci, dan UAT sintetis lulus. Implementasi lokal saat ini tidak mengaktifkan fitur pada VQE atau PTSAS.

## Risiko dan batas

- Opt-in per kasus memberi kontrol alur aplikasi; bukan pencegahan screenshot, salin-tempel, foto layar, atau penyebaran dokumen setelah diunduh.
- Mematikan pilihan mencegah permintaan berikutnya tetapi tidak dapat menarik salinan yang sudah dicetak/diunduh. Karena itu setiap tindakan tetap memerlukan hak aksi individual dan audit.
- Signed URL privat tetap dapat digunakan sampai kedaluwarsa, walaupun penugasan dicabut. Proksi server memperkecil jendela tersebut dengan memeriksa ulang role, izin, tenant, assignment, dan flag kasus pada setiap unduhan.
- Catatan terenkripsi masih bergantung pada `COUNSELING_ENCRYPTION_KEY` tunggal. Pemulihan dan rotasi kunci harus diuji sebelum catatan nyata disimpan.

## Keputusan yang sudah cukup untuk langkah berikutnya

- Pembaca catatan mentah dipilih eksplisit per kasus; tidak diwarisi dari kamar, unit, jabatan, atau kelompok.
- Konselor pencatat atau konselor penerima yang ditugaskan eksplisit dapat mengubah pilihan cetak/ekspor jika izin rinci tambahan aktif.
- Cetak, ekspor, dan lampiran dimulai tertutup dan tidak membuka catatan mentah atau lampiran ke Santri/Wali.
- Santri dan Wali harus menerima pemberitahuan/persetujuan serta hanya ringkasan yang dipilih konselor; keputusan ini belum memiliki alur teknis. Catatan mentah tetap tertutup.
- Akses luring tidak dibuat untuk rilis awal.

## Keputusan yang masih terbuka

- Metode addendum koreksi dan siapa yang boleh membuat, menyetujui, serta melihat koreksi.
- Cara mencatat dan mencabut pemberitahuan/persetujuan sebelum sesi; apakah persetujuan Santri dan Wali sama-sama wajib; serta tindakan jika salah satu pihak atau akun Wali tidak tersedia.
- Durasi dan proses retensi/penghapusan, termasuk backup.
- Periode audit akses dan siapa yang menerima tindak lanjut dari temuan audit.
- Identitas akun yang memenuhi syarat menjadi konselor selain role Ustadz yang digunakan implementasi saat ini.

Assessment ini tidak mengubah database live atau runtime. Migrasi dan kode cetak/ekspor/lampiran hanya berada di worktree lokal dan menunggu validasi.
