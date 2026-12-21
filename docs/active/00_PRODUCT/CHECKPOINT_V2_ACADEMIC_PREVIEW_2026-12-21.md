# Pratinjau E-Rapor V2

- E-Rapor menyediakan pratinjau sebelum penerbitan dari nilai semester dan catatan wali kelas yang tersimpan.
- Rapor terbit memakai rincian yang dibekukan saat penerbitan. Pratinjau draf diberi penanda dan tidak membuka jalur ekspor resmi.
- API memeriksa izin tab dan data santri. Cakupan kelas mengikuti penugasan wali kelas yang sudah digunakan oleh ruang rapor. Nomor santri disaring menurut izin identitas.
- Uji browser sintetis memeriksa tampilan draf dan penolakan ekspor draf. UAT API terisolasi mencakup draf, validasi, penerbitan serta penolakan akses.
- Tidak ada migrasi, perubahan data Production, atau penerbitan otomatis. Format rapor lembaga dan hasil cetak fisik tetap memerlukan UAT.
