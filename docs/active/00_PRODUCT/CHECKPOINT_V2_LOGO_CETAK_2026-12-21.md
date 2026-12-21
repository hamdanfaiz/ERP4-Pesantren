# Checkpoint V2 — logo dan templat cetakan

- Kop laporan, rapor, surat dan kuitansi memakai logo profil lembaga bila tersedia. Laporan badan hukum lain tetap memakai identitas badan hukum tersebut.
- Pratinjau kartu santri, alumni dan dompet menampilkan logo yang sama. Cetak kartu memakai gambar yang sudah disiapkan.
- Logo PNG/JPEG dibatasi 2 MB, diproses di browser dan dimuat tanpa kredensial untuk URL HTTPS. Kegagalan memuat logo menghentikan cetak atau ekspor agar identitas tidak hilang diam-diam.
- Templat surat lembaga dapat dibuat, diubah, dinonaktifkan, dan ditinjau riwayat versinya. Surat menyimpan referensi versi templat serta isi surat yang disesuaikan.
- Saat surat disetujui, nama akun pemberi persetujuan disimpan bersama versi surat dan dicantumkan pada cetak serta PDF. Persetujuan lama tanpa catatan ini tetap tidak menampilkan nama.
- Catatan persetujuan bukan tanda tangan elektronik tersertifikasi. Pemilihan penandatangan yang didelegasikan memerlukan kebijakan kewenangan tersendiri.
- Kop surat dapat dipilih dari unit organisasi aktif sesuai izin dan cakupan akun. Nama serta lokasi unit disimpan bersama versi surat. Kop unit tidak memakai logo lembaga induk secara otomatis karena registri unit belum menyimpan logo tersendiri.
- Migrasi `20270806000000_document_letter_unit_letterheads.sql` menambahkan snapshot kop per versi. Surat lama tetap memakai kop lembaga bila tidak memiliki snapshot unit.
- Migrasi tambahan `20270804000000_tenant_letter_templates.sql` menambahkan tabel versi dan relasi dengan RLS wajib serta RPC khusus server. Izin pengelolaan templat dibatasi melalui RBAC.
- Tidak ada migrasi live, perubahan data transaksi, atau perubahan konfigurasi lingkungan pada tahap ini.

## Verifikasi

- TypeScript dan uji Chrome dengan logo sintetis memeriksa kop pada dokumen cetak dan gambar pada PDF, serta logo kartu dan pemisahan badan hukum.
- Uji pgTAP mencakup pembatasan akses, versi, pengulangan permintaan, penonaktifan, dan isolasi tenant. Eksekusi database dilakukan melalui CI.
- Uji tambahan memeriksa riwayat nama pemberi persetujuan, pengulangan persetujuan, dan keluaran cetak/PDF.
- Uji kop unit mencakup batas cakupan akun, penolakan unit lain, pengulangan, dan kestabilan nama historis. Bukti SQL dijalankan melalui CI.
- Uji logo lembaga nyata, URL yang mengizinkan CORS, dan hasil cetak fisik tetap perlu dilakukan pada lingkungan lembaga.

## Sisa

- Terapkan migrasi yang telah ditinjau sebelum menjalankan aplikasi versi baru pada lingkungan tujuan.
- Lanjutkan validasi kebijakan laporan, tanda tangan, keluaran fisik dan gerbang UAT pada checkpoint penerimaan V2.
