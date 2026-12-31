# Data Uji Sintetis dan Demo Data

## Status

Petunjuk lama tentang tombol **Inject Demo** di PPDB/CBT dan penulisan `writeBatch` ke Firestore sudah usang. Petunjuk tersebut tidak menggambarkan aplikasi aktif dan jangan digunakan untuk mengisi tenant.

- `src/pages/PPDBManager.tsx` meneruskan layar PPDB ke `SupabasePpdbManager`.
- `src/pages/CBTManager.tsx` meneruskan layar CBT ke `SupabaseCBTManager`.
- `src/firebaseFirestoreDisabled.ts` menolak seluruh operasi database Firestore, termasuk `writeBatch`.
- `src/data/mockDataFactory.ts` adalah generator lama yang tidak dipakai oleh layar PPDB/CBT aktif. Jangan menghubungkannya ke database aktif.

Saat ini belum ada tombol produk untuk mengisi demo data lintas modul secara massal. Uji otomatis menyiapkan data sintetisnya sendiri pada Supabase lokal yang terisolasi; data tersebut tidak otomatis muncul di preview Hostinger atau tenant lain.

## Uji otomatis lokal

Runner integrasi pada `.github/workflows/supabase-db-tests.yml` menjalankan migrasi dan skenario HTTP terhadap Supabase lokal. Runner membuat tenant dan pengguna sintetis, memeriksa simpan-baca, izin, isolasi tenant, serta alur modul yang dicakup. `scripts/synthetic-tenant-fixture.mjs` mengisolasi fixture pengguna/tenant setelah pengujian bila jejak audit append-only membuat penghapusan fisik tidak aman.

Daftar cakupan dan batas bukti terbaru ada di [Register penerimaan Goal V2](active/00_PRODUCT/V2_ACCEPTANCE_REGISTER.md). CI hijau membuktikan hanya skenario yang dijalankan pada database lokal; CI bukan seed untuk penggunaan manual dan tidak membuktikan UAT pada Hostinger.

## Data untuk UAT manual

Untuk membuat data terlihat pada preview, gunakan formulir dan alur modul yang sudah tersedia setelah versi aplikasi serta migrasi database cocok. Data harus sintetis, memakai identitas `example.invalid`, berada di tenant UAT yang ditetapkan, dan tidak mengandung data pribadi sungguhan. Jangan menjalankan skrip fixture otomatis dengan URL staging atau Production.

Dataset lintas modul untuk UAT manual belum tersedia sebagai satu paket yang teruji. Sebelum paket tersebut dibuat, tiap relasi harus dibuat melalui alur resmi modul agar foreign key, nomor otomatis, audit, dan izin tetap berlaku. Catat siapa yang membuat fixture, skenario yang dicakup, dan cara menonaktifkannya. Jangan menghapus fixture dengan SQL langsung jika ada relasi atau jejak audit.

## Syarat paket demo lintas modul

Paket demo baru hanya boleh ditambahkan setelah cakupan tenant, peran pembuat, modul yang diisi, relasi, idempotensi, dan pembersihan/isolasi ditentukan. Pelaksanaannya harus:

1. menolak target selain Supabase lokal atau tenant UAT yang secara eksplisit diizinkan;
2. memakai API tenant-scoped dan aturan validasi aplikasi, bukan menulis tabel sembarang;
3. memakai namespace serta identitas sintetis yang mudah dikenali dan tidak bertabrakan dengan data lain;
4. dapat diulang tanpa menggandakan record atau saldo;
5. memverifikasi relasi, akses lintas tenant, dan efek transaksi sebelum menyatakan berhasil; dan
6. menonaktifkan fixture dengan aman bila penghapusan akan merusak audit atau referensi.

Sampai seluruh syarat tersebut diuji, tidak ada injeksi demo massal ke VQE maupun Production.

