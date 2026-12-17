# Akuntansi dan perpajakan pesantren

## Cakupan

Akuntansi menggunakan buku besar berpasangan yang sudah ada. Jurnal operasional tetap menjadi sumber transaksi. Jurnal rancangan harus disetujui dan diposting oleh pengguna lain. Koreksi jurnal dilakukan melalui jurnal pembalik. Hak akses dan badan hukum diperiksa pada server dan fungsi basis data.

Laporan tersedia dalam PDF dan Excel dari menu Akuntansi. Pilih badan hukum dan periode yang tepat.

| Laporan | Sumber dan penggunaan |
| --- | --- |
| Neraca saldo, buku besar, jurnal | Jurnal terposting. Buku besar ditampilkan per halaman dan dapat diekspor untuk seluruh periode, maksimal 10.000 baris. |
| Posisi keuangan, kinerja, perubahan aset neto | Pemetaan akun dan pembatasan dana pada templat laporan yang disetujui. |
| Arus kas langsung | Klasifikasi arus kas operasi, investasi, dan pendanaan pada baris kas. |
| Catatan atas laporan keuangan | Catatan yang diisi penyusun. Paket nonlaba menghasilkan lembar Excel terpisah atau satu PDF. |
| Buku kas dan bank | Akun kas pada templat yang disetujui, termasuk saldo awal dan akhir. |
| Perbandingan laporan | Dua laporan yang telah disetujui dengan templat, unit, dan dana yang sama. |
| Pusat biaya dan proyek | Dimensi baris jurnal dan pembaliknya. |
| Dana, RKAT, aset tetap, utang pemasok, piutang SPP, pencocokan bank | Catatan dan jurnal dari alur terkait. Periksa cakupan dan tanggal batas laporan. |
| Penyajian PSAK 118 | Pemetaan kebijakan berversi untuk operasi, investasi, pendanaan, pajak penghasilan, operasi dihentikan, serta penghasilan komprehensif lain. Tersedia perbandingan periode. |
| Ukuran kinerja tetapan manajemen (UKTM) | Rekonsiliasi subtotal kebijakan dengan penyesuaian, alasan, pos laporan, dampak pajak, dan kepentingan nonpengendali. Pengungkapan periode tertutup disetujui pengguna lain dan dapat diekspor. |
| Register pajak | PPh 21, PPh 23, PPh final, PPh lain, PPN masukan dan keluaran, serta kategori lain. Catatan ditautkan ke baris jurnal terposting dan dapat direkonsiliasi dengan pelunasan. |

## Pengendalian dan penggunaan

1. Siapkan bagan akun, periode, unit, dana, pusat biaya, dan proyek sesuai kebutuhan badan hukum. Periksa klasifikasi dan dasar pembatasan dana.
2. Buat kebijakan penyajian dan templat laporan. Pengguna lain menyetujui kebijakan. Tinjau akun yang belum dipetakan dan arus kas yang belum diklasifikasikan.
3. Catat transaksi melalui modul operasional atau jurnal manual yang sah. Periksa keseimbangan debit dan kredit sebelum posting. Tutup periode setelah rekonsiliasi selesai.
4. Simpan dan mintakan persetujuan laporan periode tertutup. Bandingkan laporan yang disetujui. Tinjau catatan, angka pembanding, dan rekonsiliasi kas sebelum menerbitkan laporan.
5. Untuk pajak, tetapkan jenis, arah, masa berlaku, dan dasar hukum pada aturan. Penyetuju berbeda menyetujui aturan dan catatan. Hubungkan catatan dengan jurnal dan bukti, kemudian catat pelunasan. Koreksi catatan yang belum dilunasi melalui jurnal pembalik terposting dan persetujuan terpisah.
6. Bila UKTM digunakan dalam komunikasi publik, buat pengungkapan pada periode tertutup dengan kebijakan PSAK 118 yang disetujui. Masukkan penyesuaian bertanda, dampak pajak dan kepentingan nonpengendali, serta penjelasannya. Penyetuju lain memeriksa sumber sebelum menyetujui. Sertakan hasil ekspor dalam catatan laporan dan siapkan periode pembanding yang sesuai.

## Standar dan batas penggunaan

ISAK 335 merupakan penomoran baru ISAK 35 untuk penyajian laporan entitas berorientasi nonlaba. Penyajian PSAK 118 memerlukan penilaian klasifikasi berdasarkan kegiatan utama entitas. Siapkan pengungkapan, kebijakan, rekonsiliasi ukuran kinerja yang ditetapkan manajemen bila berlaku, dan informasi komparatif bersama penyusun laporan. Templat dan ekspor mendukung penyusunan laporan. Penilaian kepatuhan akhir memerlukan penelaahan akuntan atas substansi transaksi dan pengungkapan.

Register pajak mendukung pencatatan dan rekonsiliasi internal. Tarif dan dasar pengenaan ditetapkan dari dokumen serta aturan yang berlaku untuk jenis transaksi dan status badan. Perhitungan khusus seperti tarif efektif rata-rata PPh 21, perlakuan PPN, pembetulan SPT, dan pelaporan ke sistem DJP memerlukan verifikasi petugas pajak. Sistem belum mengirim SPT secara otomatis.

Referensi resmi

- [Pedoman Akuntansi Pesantren 2024](https://web.iaiglobal.or.id/assets/files/file_berita/Pedoman%20Pesantren%202024.pdf)
- [Pengesahan amendemen ISAK 335](https://web.iaiglobal.or.id/Berita-IAI/detail/pengesahan_amendemen_isak_335)
- [Pengesahan PSAK 118](https://web.iaiglobal.or.id/Berita-IAI/detail/pengesahan_psak_118_penyajian_dan_pengungkapan_dalam_laporan_keuangan)
- [Direktorat Jenderal Pajak](https://www.pajak.go.id/)

## Penerapan

Migrasi menambah tabel dan fungsi akuntansi. Jalankan pemeriksaan ledger dan dry-run pada target yang benar sebelum penerapan. Pertahankan cadangan yang dapat dipulihkan, uji pada staging, lalu tinjau hasil rekonsiliasi dengan penanggung jawab basis data. Tidak ada migrasi otomatis atau perubahan transaksi lama melalui ekspor laporan.

Pengujian mencakup transaksi sintetis, isolasi tenant, persetujuan terpisah, pembalikan, rekonsiliasi pajak, perbandingan laporan, dan unduhan PDF serta Excel. Gunakan `npm run test:accounting-report-export` untuk uji ekspor dan alur CI Supabase untuk uji skema.
