# Checkpoint V2 — riwayat permintaan cetak kartu

- Kartu santri, alumni, dan dompet meminta data kanonis dari server sebelum pratinjau cetak. Identitas lembaga mengikuti pengaturan tenant.
- Riwayat menyimpan waktu, pemohon, versi desain, referensi sumber, identitas kartu saat diminta, dan penanda penggunaan foto. Isi foto tidak disimpan.
- Izin cetak yang sudah ada tetap berlaku. Server membatasi riwayat menurut tenant dan jenis kartu. Permintaan berulang dengan ID yang sama mengembalikan catatan yang sama.
- Catatan menunjukkan permintaan cetak. Status cetak fisik tetap bergantung pada dialog dan printer pengguna.
- Migrasi dan pengujian pgTAP tersedia di source. Penerapan ke database live memerlukan proses rilis tersendiri.
- Verifikasi meliputi TypeScript, pengujian browser sintetis, kebijakan autentikasi API, inventaris migrasi, serta CI database. Hasil cetak fisik dan penggunaan foto berizin masih perlu diperiksa pengguna.
