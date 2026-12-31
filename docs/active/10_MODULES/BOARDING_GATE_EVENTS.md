# Panduan operasional log gerbang

## Cakupan

Log gerbang menyimpan hasil pindai masuk/keluar yang diimpor dari perangkat. Log tersebut tidak otomatis membuat atau mengubah status Kehadiran Malam. Integrasi perangkat berjalan melalui berkas CSV; protokol koneksi langsung ke perangkat belum tersedia.

Perangkat dan impor dikelola Admin atau SuperAdmin tenant dengan izin tab dan tindakan Asrama yang sesuai. Membaca riwayat juga membutuhkan izin bidang identitas santri. Semua permintaan dibatasi ke tenant aktif.

## Menyiapkan perangkat

1. Buka **Asrama → Log gerbang**.
2. Daftarkan nama perangkat, lokasi, dan zona waktu perangkat dengan nama zona IANA, misalnya `Asia/Jakarta`.
3. Gunakan perangkat berstatus Aktif untuk mengimpor log. Menonaktifkan perangkat mencegah impor baru; log lama tetap menjadi riwayat.

## Format CSV

Unduh template dari bagian **Impor log dari CSV**. Berkas harus UTF-8 dan memiliki tepat empat kolom dengan urutan berikut:

```csv
event_id,student_nis,direction,occurred_at
SCAN-0001,2027000001,entry,2027-01-10T08:15:00+07:00
```

- `event_id`: ID peristiwa yang stabil dan unik dari sumber perangkat, maksimal 180 karakter.
- `student_nis`: NIS santri aktif pada tenant ini, maksimal 80 karakter.
- `direction`: `entry` untuk masuk atau `exit` untuk keluar.
- `occurred_at`: waktu ISO 8601 yang valid beserta zona waktu, misalnya `2027-01-10T08:15:00+07:00` atau `2027-01-10T01:15:00Z`.

Berkas dibatasi 2 MB dan 1.000 baris data. Waktu tanpa `Z` atau offset tidak diterima. ID peristiwa ganda di dalam berkas ditolak.

## Pratinjau dan penyimpanan

1. Pilih perangkat Aktif dan berkas CSV.
2. Tekan **Buat pratinjau**. Periksa jumlah baris, kecocokan santri, duplikasi, dan baris yang perlu diperbaiki.
3. Jika sumber berubah setelah pratinjau, pilih kembali berkas dan buat pratinjau baru.
4. Tekan **Simpan log terpilih** hanya setelah hasil pratinjau sesuai.

Pengulangan dengan ID perangkat dan isi peristiwa yang sama aman dan idempoten. ID peristiwa yang sama dengan NIS, arah, atau waktu berbeda ditolak sebagai konflik; log yang tersimpan tidak dapat diedit atau dihapus. Jika data sumber yang salah sudah tersimpan, jangan kirim ulang dengan ID baru untuk menyamarkan koreksi. Alur koreksi belum tersedia; laporkan kepada Admin tenant dan pertahankan catatan asli sampai lembaga menetapkan prosedur koreksi.

## Meninjau riwayat

Gunakan rentang tanggal maksimal 31 hari dan, bila perlu, pilih perangkat tertentu. Waktu ditampilkan menurut zona waktu perangkat; tanpa perangkat tertentu, daftar memakai `Asia/Jakarta`. Izin identitas menentukan apakah nama dan NIS santri dapat ditampilkan.

## Batas penting

Log pindai adalah jejak perangkat, bukan keputusan kehadiran. Petugas tetap menggunakan alur kehadiran yang berlaku. CSV, pratinjau, dan penyimpanan tidak mengubah catatan Kehadiran Malam.

Perilaku teknis: `src/utils/boardingGateCsv.ts`, `src/server/supabaseBoardingGateEvents.ts`, migration `20270922000000_boarding_gate_event_import.sql`, dan `supabase/tests/boarding_gate_event_import.test.sql`.
