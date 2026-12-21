# Checkpoint V2 — surat keluar

## Cakupan

- Dokumen Digital menyediakan penyusunan surat keluar dengan templat pemberitahuan, undangan, surat tugas, dan isi bebas.
- Isi tersimpan sebagai versi berurutan pada dokumen dan tenant yang sama. Penyimpanan memeriksa status, versi terakhir, dan ID permintaan untuk mencegah pengulangan.
- Surat yang disetujui dapat dicetak atau diunduh sebagai PDF dengan kop profil lembaga. Surat lama tanpa isi tersimpan tetap dipertahankan.
- API memeriksa sesi, tenant, izin tab, bidang korespondensi, ringkasan dan tindakan pembuatan. Tabel versi memakai RLS paksa dan akses langsung terbatas ke server.

## Verifikasi

- Pemeriksaan TypeScript, build, pengujian ekspor, serta cetak dan PDF sintetis pada Chrome terisolasi lulus lokal.
- Pengujian pgTAP ditambahkan untuk akses, isolasi tenant, versi, pengulangan dan penguncian saat telaah. Hasil migrasi dan pgTAP harus dikonfirmasi melalui CI Supabase sebelum merge.
- Migrasi hanya ditambahkan ke sumber. Tidak ada migrasi cloud, perubahan data, atau aktivasi flag.
- Inventaris dan urutan simulasi terisolasi diperbarui ke r78. Seluruh langkah r77 dipertahankan dan satu migrasi surat ditambahkan sebelum bridge penutup. Snapshot bukti Production tetap sama dan tidak memberi izin penerapan.

## Kelanjutan

1. Uji alur surat pada staging terisolasi dengan akun berizin, termasuk penolakan akses dan pencocokan hasil cetak.
2. Lengkapi pengelolaan templat lembaga, logo, pilihan pengirim dan penandatangan sesuai kewenangan, serta jejak versi templat.
3. Lanjutkan kartu santri, alumni dan dompet, kemudian gerbang operasional dan regresi Goal V2.

## Kop unit sesuai profil pengguna

- Untuk surat yang belum memiliki versi, pilihan awal kop mengikuti unit aktif pada profil pengguna jika akun memiliki izin memilih kop dan unit tersebut termasuk daftar yang diizinkan.
- Pengguna dapat memilih kop lembaga atau unit lain yang diizinkan. Surat yang sudah memiliki versi mempertahankan kop tersimpan.
- Pengujian mencakup pilihan awal, surat lama, pembatasan tenant dan izin endpoint. Penyimpanan tetap memakai pemeriksaan unit pada server.
