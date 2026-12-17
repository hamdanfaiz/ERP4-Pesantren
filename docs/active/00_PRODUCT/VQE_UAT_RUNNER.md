# Menjalankan rangkaian UAT VQE

Runner `npm run uat:vqe` menjalankan uji API dan browser RBAC secara berurutan pada VQE. Chrome perlu tersedia atau `CHROME_BIN` menunjuk ke instalasinya. Gunakan lingkungan privat yang memiliki konfigurasi server VQE. Jangan menyalin kunci ke Git atau log.

```powershell
$env:ERP4_SUPABASE_TEST_TARGET = 'staging'
$env:ERP4_ALLOW_STAGING_MUTATIONS = 'true'
# Bila .env berada di tempat lain, arahkan ke file privat tersebut.
# $env:DOTENV_CONFIG_PATH = 'C:\path\to\private\.env'
npm run uat:vqe -- --list
npm run uat:vqe -- --only tahfidz --only rbac-browser
npm run uat:vqe
```

Runner menolak target selain VQE yang telah ditetapkan dan memerlukan kedua variabel opt-in di atas. Setiap uji memakai fixture sintetis. Uji menonaktifkan tenant dan profil serta memblokir akun uji setelah selesai. Catatan audit permanen dapat tetap tersimpan. Uji berkas membersihkan objek Storage yang dibuatnya.

Runner berhenti pada kegagalan pertama dan tidak mencetak keluaran mentah proses uji. Jalankan skrip terkait secara terpisah pada lingkungan privat untuk diagnosis. Jika proses terhenti mendadak, periksa isolasi fixture sebelum menjalankan ulang. Kelulusan runner memverifikasi runtime lokal terhadap VQE dan belum membuktikan build pada hosting atau pemulihan Production.

## Hasil verifikasi 15 Desember 2026

Sembilan belas skrip dalam daftar runner lulus saat diuji terhadap VQE. Uji Tahfidz dan RBAC juga dijalankan melalui runner. Percobaan awal RBAC melalui runner gagal setelah menunggu browser, lalu uji langsung dan percobaan runner berikutnya lulus. Penyebab kegagalan sementara belum dipastikan. Seluruh rangkaian 19 uji belum dijalankan dalam satu eksekusi runner.