# Checkpoint V2 — logo dan templat cetakan

- Kop laporan, rapor, surat dan kuitansi memakai logo profil lembaga bila tersedia. Laporan badan hukum lain tetap memakai identitas badan hukum tersebut.
- Pratinjau kartu santri, alumni dan dompet menampilkan logo yang sama. Cetak kartu memakai gambar yang sudah disiapkan.
- Logo PNG/JPEG dibatasi 2 MB, diproses di browser dan dimuat tanpa kredensial untuk URL HTTPS. Kegagalan memuat logo menghentikan cetak atau ekspor agar identitas tidak hilang diam-diam.
- Templat surat lembaga dapat dibuat, diubah, dinonaktifkan, dan ditinjau riwayat versinya. Surat menyimpan referensi versi templat serta isi surat yang disesuaikan.
- Migrasi tambahan `20270804000000_tenant_letter_templates.sql` menambahkan tabel versi dan relasi dengan RLS wajib serta RPC khusus server. Izin pengelolaan templat dibatasi melalui RBAC.
- Tidak ada migrasi live, perubahan data transaksi, atau perubahan konfigurasi lingkungan pada tahap ini.

## Verifikasi

- TypeScript dan uji Chrome dengan logo sintetis memeriksa kop pada dokumen cetak dan gambar pada PDF, serta logo kartu dan pemisahan badan hukum.
- Uji pgTAP mencakup pembatasan akses, versi, pengulangan permintaan, penonaktifan, dan isolasi tenant. Eksekusi database dilakukan melalui CI.
- Uji logo lembaga nyata, URL yang mengizinkan CORS, dan hasil cetak fisik tetap perlu dilakukan pada lingkungan lembaga.

## Sisa

- Terapkan migrasi yang telah ditinjau sebelum menjalankan aplikasi versi baru pada lingkungan tujuan.
- Lanjutkan validasi kebijakan laporan, tanda tangan, keluaran fisik dan gerbang UAT pada checkpoint penerimaan V2.
