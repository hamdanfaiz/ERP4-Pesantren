# Pembaruan bukti Goal V2 — 28 Desember 2026

## Cakupan pemeriksaan

Dokumen ini bersifat kronologis. Bagian-bagian sebelumnya merekam CI pada source head `a9f1446a823eaaf7d6c517109b3a218bebad029d` serta pembacaan metadata ledger VQE pada tanggal yang sama. Status gerbang terbaru setelahnya dicatat di bagian paling bawah, pada source head `d78b8e06da8c046e96adfc63e605056c8ae464e0`. PR #623 masih terbuka sebagai draft dan belum merged. Dokumen ini tidak menyatakan environment Hostinger atau Production siap.

## CI pada source head

[Supabase database tests — run 52149136732](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52149136732) selesai sukses dengan tiga job:

- `Migrations, API auth, and pgTAP`: 92 langkah selesai sukses.
- `Verify NPM installation for customer environments`: 7 langkah selesai sukses.
- `Frontend build and Firebase bundle guard`: 147 langkah selesai sukses.

[PTSAS migration replay diagnostic — run 52149136741](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52149136741) juga berstatus sukses, dengan catatan penting di bawah. Kedua workflow berjalan terhadap head `a9f1446`; source pada commit dokumentasi setelahnya tidak berubah.

## Gerbang pengembangan Accounting

CI pada Supabase lokal terisolasi menjalankan `npm run test:accounting:integration`, pgTAP, HTTP UAT pengadaan, tes refresh laporan, dan UAT browser. Data yang digunakan sintetis, dibuat dalam tenant uji dan dibersihkan oleh harness.

Bukti yang lulus mencakup:

- Posting jurnal seimbang, percobaan posting oleh pembuat ditolak sebelum persetujuan pemeriksa, retry idempoten, penolakan akses tenant lain, ledger, saldo, dan jurnal pembalik.
- Rekonsiliasi bank, pencocokan kelompok, penutupan periode, konsolidasi dua entitas, persetujuan laporan, dan simpan-baca snapshot laporan.
- Tab Neraca Saldo, Buku Besar dan Laporan Keuangan dapat dibuka; keluaran laporan memuat posisi keuangan, perubahan aset neto dan arus kas langsung. Perbandingan periode dan unduhan PDF/Excel lolos pemeriksaan format berkas.
- Pembaruan laporan setelah perubahan data, filter unit, penyegaran ledger, serta rancangan utang dari PO yang diterima tanpa posting jurnal otomatis.
- Suite database dan lintas modul pada workflow yang sama selesai sukses.

Karena skenario minimum Area 3, kontrol akses negatif, simpan-baca, pembalikan, ekspor dan integrasi rancangan utang kini memiliki bukti CI pada source head ini, status **pengembangan Area 3 Accounting berubah menjadi Lulus**. Status ini terbatas pada gerbang pengembangan otomatis. **Penerimaan lembaga tetap terbuka**: angka, konfigurasi, dan migrasi VQE/Hostinger belum dibuktikan pada environment tujuan, serta akuntan belum memberikan penerimaan.

## Catatan replay migrasi

Kesimpulan job replay perlu dibaca dengan batas berikut:

- Snapshot manifest Production yang dipakai workflow memiliki 100 versi baseline sampai `20270316000000`, 234 versi source yang belum tercatat, dan 49 versi pending yang berada pada/lebih awal dari high-water mark. Karena itu workflow menguji rekonsiliasi ledger bergap; ini bukan reset bersih source semata.
- Jalur replay tanpa jembatan sintetis berhenti pada `20270412000000_align_superadmin_operational_module_guards.sql`, karena fragmen RBAC pada `public.manage_ga_inventory_item(uuid,uuid,jsonb)` ditemukan `0` kali. Eksperimen bridge General Affairs/Marketplace menyelesaikan urutan lokal; strict sequence dan suite pgTAP sesudahnya lulus.
- Perbandingan catalog hasil bridge dengan replay source bersih menemukan **17 perbedaan `column_position`**, tanpa objek/kolom yang hilang atau ekstra; laporan menandai perbedaan itu `blocking: false`. Beda urutan tetap perlu ditinjau terhadap consumer yang membaca kolom secara posisional.
- Maka status workflow `success` **tidak membuktikan replay tanpa bridge berhasil** dan belum layak menjadi bukti kesiapan cutover. Bridge merupakan langkah diagnostic lokal, bukan rencana migrasi live.
- Job ini bukan restore Production dan tidak menulis ke VQE atau PTSAS. Hasil backup/restore di dalamnya memakai database lokal dan tenant sintetis.

## Ledger VQE, pembacaan baca-saja

Pembacaan terbaru melalui Supabase MCP ke staging VQE `vqemuyzveuirlkvdggjd`, dibandingkan dengan file migrasi pada source head PR #623:

| Sumber | Entri | Versi terakhir |
|---|---:|---|
| Ledger VQE | 283 | `20270730000000` |
| Source PR #623 | 334 | `20270918000000` |

Seluruh 283 versi ledger VQE ditemukan dengan nama yang cocok di source. Tidak ditemukan versi VQE tambahan atau nama yang berbeda. **51 versi source belum ada di ledger VQE**, mulai `20270731000000` sampai `20270918000000`. Pemeriksaan hanya membaca ledger; tidak ada migrasi diterapkan, flag diubah, atau data aplikasi dibaca.

## Status penerimaan yang dihitung

- Akademik/Diniyah, Pengadaan, Dapur, dan Tahfidz/Tahsin kini memenuhi gerbang pengembangan pada CI source head `a9f1446` yang lulus; commit setelahnya hanya berisi perubahan dokumentasi.
- Pengembangan: **7 dari 29 area (24,1%)** lulus gerbang pengembangan; 22/29 masih parsial.
- Penerimaan lembaga: **0 dari 29 area (0%)** diterima.
- Ini bukan persentase semua baris kode dan bukan persentase kesiapan deploy. Gerbang lintas area, environment tujuan, replay migrasi, dan UAT pemilik proses tetap perlu ditutup sebelum Goal V2 selesai.

## Gerbang pengembangan Pengadaan dan Dapur

Run [Supabase database tests](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52149136732) pada source head `a9f1446` berstatus sukses. Commit `8576ca4` sesudahnya hanya berisi perubahan dokumentasi, sehingga source aplikasi yang diperiksa tidak berubah.

- Pengadaan: CI menguji pemisahan requester/reviewer, izin, isolasi tenant, retry idempoten, persetujuan, penerbitan pesanan, penerimaan parsial dan akhir, pembaruan stok, serta PO diterima yang muncul sebagai rancangan utang Accounting tanpa posting otomatis.
- Dapur: CI menguji referensi kategori Kitchen, stok Kitchen tidak tampil atau memengaruhi mutasi Facilities, transfer bahan dengan audit/idempotensi, peralatan tetap di Facilities, resep/menu, kebutuhan bahan, produksi terencana/aktual, penolakan lintas tenant/role, tinjauan alergen, serta cetak laporan pada lebar desktop dan mobile.
- Kedua status hanya lulus pada gerbang pengembangan. Migrasi serta referensi Kitchen yang belum tercatat di VQE berarti runtime staging belum tervalidasi; tidak ada perubahan live dilakukan.

CI tidak menjalankan ulang setelah commit dokumentasi setelah source head `a9f1446`; perubahan tersebut tidak mengubah source. Jalankan kembali gate terkait bila ada perubahan aplikasi atau migration berikutnya.

## Gerbang pengembangan Tahfidz dan Tahsin

Run [Supabase database tests](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52149136732) pada source head `a9f1446` berstatus sukses; commit `686ccc1` dan commit dokumentasi sebelumnya tidak mengubah aplikasi.

- HTTP UAT lokal terisolasi memeriksa login, pemuatan 114 Surah dari katalog Supabase, penyimpanan setoran Ziyadah, retry idempoten, nilai Surah/ayat yang tersimpan, dan leaderboard yang mengurutkan berdasarkan jumlah ayat hafalan unik. Tes yang sama memeriksa batas akses Santri, Ustadz yang ditugaskan, dan tenant lain.
- Suite pgTAP memeriksa kontrak tulis dan batas tenant/halaqah, termasuk deduplikasi ayat yang tumpang tindih. Tes terpisah memeriksa target, presisi angka, pencapaian, analisis cohort, dan ringkasan cetak yang memakai data murid terpilih serta scope pengguna/tenant.
- UAT Tahsin lokal menguji penyimpanan, dua request bersamaan, replay yang sama, replay dengan konteks salah, penolakan role/tenant, pembacaan Santri, serta pemisahan catatan Tahsin dari hitungan hafalan.
- Langkah CI terkait Tahfidz, Tahsin, katalog Surah/Ayat, cetak, target, pencapaian, dan cohort selesai sukses. Karena seluruh skenario minimum pengembangan, simpan-baca, pemeriksaan akses negatif dan regresi memiliki bukti CI pada source yang sama, Area 11 berubah menjadi **Lulus pengembangan**.

Status ini tidak membuktikan konfigurasi runtime atau penerimaan pada VQE/Hostinger. UAT lembaga tetap terbuka dan tidak ada perubahan staging maupun Production yang dilakukan.

## Gerbang pengembangan Akademik dan Diniyah

Run [Supabase database tests](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52149136732) pada source head aplikasi `a9f1446` berstatus sukses. Commit dokumentasi setelah source head tidak mengubah implementasi.

- Runner HTTP UAT sintetis menjalankan penyimpanan jadwal, jurnal dan nilai dengan referensi tenant, replay idempoten, batas peran, pemeriksaan threshold, konflik perubahan konteks, serta penolakan referensi dan tenant asing.
- Runner menguji pembuatan dan penetapan term/ wali kelas, komentar rapor, validasi sebelum publikasi, pembekuan data saat terbit, ekspor kelas, dan portal Wali/Santri. Portal hanya mengembalikan rapor yang diterbitkan dan Santri/Wali tidak dapat memilih murid lain.
- Browser CI memeriksa tampilan rapor, pratinjau rekap kelas, cetak, serta keluaran PDF/Excel sintetis. Langkah tenant/student scoping, role/unit scope, pagination roster/kelas/rekaman, dan konflik jadwal juga selesai sukses.
- Karena skenario minimum, simpan-baca database, akses negatif dan keluaran cetak/PDF/Excel memiliki bukti CI, Area 8 berubah menjadi **Lulus pengembangan**. UAT VQE/Hostinger dan penerimaan lembaga tetap terbuka.

## Pembaruan gerbang Area 17, Area 20, dan Data Induk — 28 Desember 2026

Pada snapshot PR #623 head `21951a98661f6424f38649abf49f123f53117f10`, perbandingan dengan source head CI sukses `a9f1446a823eaaf7d6c517109b3a218bebad029d` menunjukkan hanya register/pembaruan bukti dan runner Data Induk yang berubah. Implementasi Area 17 dan 20 tetap sama dengan source yang diuji di [Supabase database tests run 52149136732](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52149136732), yang seluruh job-nya sukses.

- **Area 17 — Aset dan armada: lulus gerbang pengembangan.** HTTP UAT sintetis menyimpan dan membaca aset, inspeksi kondisi, kendaraan, perjalanan keluar/kembali, pemeliharaan, serta replay; izin dan isolasi tenant diuji. pgTAP memeriksa jenis kendaraan, scope pemeliharaan, registrasi aset, penyusutan/jurnal, rollforward, rekonsiliasi nilai buku dan laporan berhalaman. Tes perbandingan source memastikan berkas relevan untuk Area 17 tidak berubah setelah CI tersebut. UAT petugas dan penerimaan lembaga tetap terbuka.
- **Area 20 — Alumni dan kartu: lulus gerbang pengembangan.** HTTP UAT sintetis memeriksa kelulusan dan pembacaan direktori, tracer study dengan persetujuan, kegiatan, unggah serta simpan-baca desain kartu Santri/Alumni/Dompet, revisi, izin dan Storage privat. Browser memeriksa ukuran kartu, pagination serta cetak. Berkas implementasi relevan tidak berubah setelah CI tersebut. Pemeriksaan visual Hostinger, hasil cetak fisik dan penerimaan lembaga tetap terbuka.
- Pengembangan sekarang **9/29 area (31,0%)** lulus; **20/29** masih parsial. Penerimaan lembaga masih **0/29**.
- **Area 2 — Data Induk tetap parsial.** Runner HTTP kini menambahkan alur impor valid, duplikat yang harus tertolak tanpa partial write, penolakan apply bagi pegawai tanpa izin, persistensi relasi kelas/jenjang/kamar/gedung, retry idempoten, ekspor dan batas tenant. `node --check` dan `git diff --check` lokal lulus. Verifikasi workflow source head `21951a9` belum selesai: job database masih menjalankan `Run database tests`, sedangkan frontend/build dan NPM sudah sukses. Area 2 tidak dinaikkan sebelum job database lulus.
- Run sebelumnya pada head `de160dc` gagal pada guard dokumentasi menu Dapur karena batas pemasaran pencocokan diet belum dinyatakan tegas. Catatan kini menjelaskan bahwa kemampuan itu belum tersedia dan belum boleh dipasarkan; guard yang sama pada frontend job head `21951a9` selesai sukses.

Tidak ada perubahan database VQE/PTSAS atau deployment.

## Verifikasi CI dan tiga gerbang area tambahan — 28 Desember 2026

Source head `d78b8e06da8c046e96adfc63e605056c8ae464e0` telah selesai diperiksa pada dua workflow:

- [Supabase database tests — run 52158637638](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52158637638) berstatus sukses. Job migrasi/API/pgTAP menyelesaikan 92 langkah; build frontend menyelesaikan 147 langkah; pemeriksaan instalasi npm menyelesaikan 7 langkah.
- [PTSAS migration replay diagnostic — run 52158637691](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52158637691) juga berstatus sukses. Langkahnya menjalankan replay urutan pin pada drift sintetis. Hasil ini tetap bukti diagnostik terisolasi dan tidak membuktikan replay tanpa bridge ke Production, backup/restore Production, atau kesiapan cutover.

### Area 2 — Data Induk

HTTP UAT membuat tenant dan data sintetis pada Supabase lokal CI. Impor duplikat ditolak sebelum penulisan apa pun; pegawai tanpa izin tidak dapat melakukan preview atau apply; impor valid mempertahankan tautan jenjang, kelas, kamar dan gedung; detail baca mengembalikan tautan kelas; pengulangan tidak membuat santri kedua; dan ekspor mempertahankan ID sumber serta mengecualikan tenant lain. Karena simpan-baca dan akses negatif untuk skenario minimum sekarang lulus, status pengembangan Area 2 berubah menjadi **Lulus pengembangan**. UAT Hostinger/VQE dan penerimaan operator tetap terbuka.

### Area 4 — Tagihan dan pembayaran

HTTP UAT memverifikasi pelunasan tagihan dengan posting tepat satu entri `finance_ledger` setelah replay, serta pembebasan tagihan dengan pembuat dan penyetuju berbeda. Role Santri tidak dapat menyetujui; policy dan permintaan tersimpan dan terbaca; pembebasan tidak membuat transaksi kas atau kuitansi; data lintas tenant tidak terlihat. Pada workflow yang sama, pgTAP dan suite browser memverifikasi aturan umur tagihan, format kuitansi/unduhan, riwayat pengingat, dan simulator pembayaran sintetis. Status pengembangan Area 4 berubah menjadi **Lulus pengembangan**. Provider/webhook pembayaran nyata dan penerimaan petugas tetap terbuka dan tercatat pada Area 27.

### Area 26 — Komunikasi dan portal Wali

HTTP UAT menerbitkan pengumuman bertarget, memeriksa akses Wali yang berelasi serta acknowledgement, menolak role yang tidak berhak, dan mengisolasi tenant lain. PgTAP menguji penerima canonical, relasi kelas, akun suspended, opt-in email, serta antrean provider sintetis. Status pengembangan Area 26 berubah menjadi **Lulus pengembangan**. Konfigurasi/deliverability email di hosting dan penerimaan lembaga tetap terbuka.

Pada snapshot setelah pembaruan tiga area tersebut, pengembangan Goal V2 berada pada **12/29 area (41,4%) lulus gerbang pengembangan**; 17/29 masih parsial. Penerimaan lembaga tetap **0/29**. Angka ini adalah hitungan gerbang area, bukan persentase seluruh baris kode atau kesiapan deployment. UAT environment tujuan, rekonsiliasi dan urutan migrasi Production, serta persetujuan pemilik proses masih harus diselesaikan.

PR #623 tetap terbuka sebagai draft. Tidak ada database VQE/PTSAS, data aplikasi, feature flag, atau deployment yang diubah oleh verifikasi CI ini.

## Gerbang pengembangan Asrama dan Kesehatan — 28 Desember 2026

Run [Supabase database tests — 52158637638](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52158637638) pada source head `d78b8e06da8c046e96adfc63e605056c8ae464e0` juga meluluskan HTTP UAT Asrama/UKS, room assignment race, laporan okupansi/keterlambatan/waktu kembali, serta pgTAP terkait kunjungan Wali.

- **Area 12 — Asrama:** HTTP UAT menyimpan penempatan kamar, membaca kembali relasi kamar/gedung dan riwayat, serta menolak perubahan Santri/tenant lain. Uji konkurensi membuktikan hanya satu penempatan berhasil untuk kamar berkapasitas satu dan nilai occupancy sesuai. PgTAP menguji relasi Wali, izin, reservasi kunjungan yang tumpang tindih/berkapasitas, pembatalan, audit dan retry idempoten. Status berubah menjadi **Lulus pengembangan**.
- **Area 24 — Kesehatan:** HTTP UAT menolak akses rekam medis untuk Santri, menyimpan/membaca rekam medis dan kunjungan, memeriksa retry idempoten serta konflik payload, menolak tenant lain, dan menyimpan obat melalui referensi kategori/unit beserta mutasi stok. Status berubah menjadi **Lulus pengembangan**.

Dengan pembaruan tersebut, total menjadi **14/29 area (48,3%) lulus gerbang pengembangan**, 15/29 parsial, dan penerimaan lembaga 0/29. UAT Hostinger, tenant dan petugas tetap terbuka; hasil CI Supabase lokal bukan penerimaan lingkungan tujuan.

## Gerbang pengembangan Tabungan dan Kantin — 28 Desember 2026

Run CI yang sama memverifikasi transaksi Tabungan/Koperasi melalui HTTP dan pgTAP.

- PgTAP menguji program tabungan, persetujuan dua aktor, deposit/penarikan, saldo, jurnal terkait, replay idempoten, perubahan payload saat replay, opsi bulk deposit, dan pembatasan akses langsung.
- HTTP UAT menyimpan pembelian kantin dengan saldo dompet, memperbarui stok dan saldo tepat sekali, memastikan satu posting `finance_ledger`, membaca kembali hasil, menolak retry dengan payload berbeda, dan memverifikasi pencabutan izin menolak penjualan berikutnya.
- Karena alur saldo titipan, transaksi kasir, simpan-baca, ledger, akses dan idempotensi kini memiliki bukti, Area 22 berubah menjadi **Lulus pengembangan**.

Pengembangan kini **15/29 area (51,7%) lulus gerbang pengembangan**, 14/29 parsial, dan penerimaan lembaga 0/29. UAT kasir/organisasi dan environment Hostinger tetap terbuka.

## Gerbang pengembangan Pajak — 28 Desember 2026

Run [Supabase database tests — 52160870051](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52160870051) menyelesaikan integrasi akuntansi dan suite penghitungan pajak pada Supabase lokal terisolasi.

- UAT mencatat aturan pajak dan meminta persetujuan aktor berbeda, mengaitkan entri dengan jurnal terposting, membaca register periode, melunasi kewajiban, lalu mengoreksi entri lewat pembalikan jurnal dan permintaan void yang disetujui.
- Rute register menolak pembacaan oleh tenant lain. Suite kalkulasi PPh 21, PPh 23, PPh final sewa dan PPN serta unduhan laporan sintetis juga lulus.
- Karena penyimpanan, pembacaan periode, koreksi dan pembatasan akses memiliki bukti terintegrasi, Area 5 berubah menjadi **Lulus pengembangan**.

Snapshot pengembangan kini **16/29 area (55,2%) lulus gerbang pengembangan**, 13/29 parsial, dan penerimaan lembaga 0/29. UAT petugas pajak, penerapan aturan hukum dan penerimaan lembaga tetap terbuka. Angka ini tidak menyatakan sistem siap deployment.

## Gerbang pengembangan CBT, SDM, dan penggajian — 28 Desember 2026

Run [Supabase database tests — 52162622153](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52162622153) pada source head `00d31a5a4b31e50b7bec67a61142655ebd399b30` selesai sukses untuk job migrasi/API/pgTAP, build frontend, dan instalasi NPM. Seluruh 89 langkah pada job database/API dan langkah build serta browser ikut sukses.

- **Area 10 — CBT: lulus gerbang pengembangan.** UAT HTTP pada Supabase lokal terisolasi memverifikasi mulai dan melanjutkan attempt oleh peserta tertugaskan, perlombaan dua perangkat, pemulihan jawaban setelah reload, penolakan save/submit basi serta soal/opsi asing, penilaian saat submit, replay idempoten, dan isolasi peserta maupun tenant. Pengujian navigasi/peran browser dan pencetakan kartu juga lulus. UAT peserta dan penerimaan lembaga pada Hostinger tetap terbuka.
- **Area 14 — SDM dan penggajian: lulus gerbang pengembangan.** UAT menyimpan dan membaca pegawai, shift/jadwal, presensi serta cuti dalam scope peran/tenant; verifikasi jabatan memastikan katalog tersedia di formulir pegawai. Skenario penggajian memeriksa pembuat/pemberi persetujuan yang berbeda, jurnal sumber, pelunasan komponen, replay idempoten, penolakan tenant lain, dan pembalikan yang memulihkan saldo kewajiban. UAT petugas dan penerimaan lembaga tetap terbuka.

Snapshot pengembangan pada awal catatan ini **18/29 area (62,1%) lulus gerbang pengembangan** dan **11/29 masih parsial**; penerimaan lembaga **0/29**. Ini adalah status gerbang berdasarkan bukti source/CI, bukan persentase seluruh pekerjaan, validasi environment Hostinger/VQE, atau kesiapan produksi.

## Gerbang pengembangan ZISWAF — 28 Desember 2026

Source head `3efe0d04743cb41097cd01240ad1c4db8a2fd3a6` mengubah runner integrasi Accounting agar sumber ZISWAF diuji melalui API aplikasi dan pembacaan kembali, bukan hanya menulis fixture langsung lewat RPC. [Supabase database tests — run 52169370840](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52169370840) selesai sukses pada job migrasi/API/pgTAP, build frontend, dan instalasi NPM. [Synthetic ledger replay diagnostic — run 52169370852](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52169370852) juga selesai sukses; replay ini tetap diagnostik terisolasi dan bukan bukti kesiapan migrasi Production.

- UAT sintetis membuat kampanye dan profil donatur melalui endpoint runtime, mencatat penerimaan dan mengulang request idempoten dengan payload yang sama. Snapshot Donasi membaca kembali profil serta penerimaan dan menyusun laporan kuitansi agregat dengan total yang sesuai.
- Transaksi sumber dihubungkan ke aturan yang disetujui oleh aktor berbeda, lalu ke jurnal seimbang yang diposting; halaman penerimaan Accounting dan rekonsiliasi mengembalikan satu transaksi dengan nominal yang cocok.
- Tenant lain memperoleh snapshot kosong. Akun terbatas menerima proyeksi tanpa identitas, nominal, catatan, atau nomor kuitansi; permintaan mengelola donatur ditolak. Semua fixture hanya ada pada Supabase lokal CI sintetis.
- Karena penyimpanan, pembacaan, idempotensi, pencatatan ledger, rekonsiliasi, laporan, pembatasan data sensitif dan isolasi tenant kini mempunyai bukti integrasi lulus pada head tersebut, **Area 6 ZISWAF berubah menjadi Lulus pengembangan**. UAT VQE/Hostinger dan penerimaan petugas tetap terbuka.

Snapshot pengembangan kini **19/29 area (65,5%) lulus gerbang pengembangan** dan **10/29 masih parsial**; penerimaan lembaga **0/29**. Angka ini bukan persentase baris kode atau kesiapan deploy. Tidak ada database VQE/PTSAS, feature flag atau deployment yang diubah.
## Gerbang pengembangan LMS dan RBAC bertingkat — 28 Desember 2026

Source aplikasi PR #623 pada commit `b37e074a4e9fed266b51dd7baf176a1b5d8e86a3` lulus seluruh job pada [Supabase database tests — run 52202860542](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52202860542). Job migrasi/API/pgTAP, frontend/build, dan instalasi NPM semuanya sukses. [Synthetic ledger replay diagnostic — run 52202860534](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/52202860534) juga sukses pada commit yang sama. Replay ini hanya diagnostik database sintetis terisolasi; bukan bukti DDL Production identik atau kesiapan cutover.

- HTTP UAT LMS membuktikan relasi katalog tenant, pendaftaran, progres/catatan/komentar Santri, pengumpulan dan penilaian tugas Ustadz, idempotensi, validasi payload, pembatasan peran, dan isolasi tenant.
- Runner UAT LMS pada Supabase lokal terisolasi memeriksa integrasi jadwal–pengajar, filter tab tiap akun, cakupan kelas, pendaftaran, progres, catatan, batas tenggat, pengumpulan, penilaian, dan isolasi.
- Tes `scripts/test-rbac-permissions.ts` kini merender editor izin Ustadz untuk LMS dan memastikan kontrol tab Pengumpulan tugas, tindakan Penilaian tugas, serta data Daftar pengumpulan tugas terlihat. Saat izin modul induk LMS nonaktif, editor menampilkan status modul nonaktif dan menonaktifkan kontrol tab. Langkah tes RBAC bertingkat pada frontend CI lulus.
- Browser CI juga lulus pemeriksaan navigasi 28 modul dan 184 tab standar, bersama pengujian akses tab/field serta batas role. Hasil ini melengkapi tes API negatif; keduanya dijalankan pada data sintetis lokal, bukan akun atau runtime Hostinger.

Dengan alur minimum LMS, simpan-baca, pembatasan peran/tenant, integrasi jadwal, serta kontrol izin bertingkat yang teruji pada source yang sama, **Area 9 LMS berubah menjadi Lulus pengembangan**. Snapshot menjadi **21/29 area (72,4%) lulus gerbang pengembangan**, **8/29 parsial**, dan **0/29 penerimaan lembaga**. UAT pada runtime VQE/Hostinger, konfigurasi environment tujuan, dan persetujuan operator tetap terbuka.

Tidak ada database VQE/PTSAS, feature flag, data aplikasi, atau deployment yang diubah oleh verifikasi ini.
