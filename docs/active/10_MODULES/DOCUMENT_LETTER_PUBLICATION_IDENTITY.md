# Kop surat saat persetujuan

Surat keluar yang disetujui setelah migrasi `20270818000000_document_letter_published_letterhead.sql` menyimpan salinan kop pada catatan persetujuan versi surat. Kop unit yang dipilih mengikuti salinan unit pada versi tersebut. Kop lembaga memakai profil organisasi tenant saat persetujuan, dengan nama tenant sebagai cadangan.

Pratinjau, cetak dan PDF memakai salinan persetujuan. Surat lama tanpa salinan tetap dapat dicetak menggunakan kop unit tersimpan atau profil lembaga saat ini. Antarmuka menandai penggunaan profil saat ini untuk surat lama.

Logo disimpan sebagai referensi URL. Perubahan isi berkas pada URL yang sama dapat memengaruhi cetakan ulang. Penyimpanan berkas logo yang tidak dapat diubah memerlukan kebijakan retensi tersendiri.

Pengujian sumber mencakup isolasi tenant, nama dan logo lembaga, pilihan unit, serta perubahan profil setelah persetujuan dalam `supabase/tests/document_letter_approval_imprints.test.sql` dan `supabase/tests/document_letter_unit_letterheads.test.sql`. Penerapan migrasi pada lingkungan tujuan mengikuti proses rilis yang disetujui.
