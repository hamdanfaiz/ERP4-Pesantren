# Konten beranda publik

SuperAdmin membuka Pengaturan Sistem → Profil Institusi → Konten halaman publik. Atur judul, pengantar, visibilitas dan deskripsi program. Pratinjau teks tersedia di editor. Centang publikasi lalu simpan pengaturan untuk menampilkan konten. Pilihan kontak memublikasikan alamat, telepon, dan email dari Profil Institusi.

Server membaca `PUBLIC_PORTAL_TENANT_ID` sebagai UUID tenant aktif yang ditetapkan untuk instalasi. Pengunjung tidak dapat memilih tenant melalui parameter URL. Pengaturan sistem Supabase dan kredensial server harus tersedia. Jika belum dikonfigurasi atau konten belum dipublikasikan, beranda menggunakan tampilan bawaan.

Endpoint publik hanya mengembalikan konten yang dipublikasikan, nama dan logo aman, serta kontak jika diizinkan. Integrasi, pengaturan internal, dan data santri tidak disertakan. Pengaturan ini tidak membuka pendaftaran PPDB. Ikuti konfigurasi PPDB publik yang terpisah.
