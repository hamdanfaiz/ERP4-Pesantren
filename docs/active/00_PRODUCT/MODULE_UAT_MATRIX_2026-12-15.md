# Cakupan UAT modul dan izin — 15 Desember 2026

Pemeriksaan menggunakan kode PR #320 dan API VQE. Matriks mencatat contoh alur yang diperiksa, sehingga cakupan seluruh aksi dan tampilan masih perlu dilacak. Skrip UAT tulis memerlukan persetujuan eksplisit untuk fixture sintetis VQE dan mengisolasi tenant serta akun sesudah pengujian. Catatan audit yang tidak dapat diubah tetap disimpan.

| Modul | Bukti terpilih | Sumber bukti | Batas yang masih perlu diperiksa |
| --- | --- | --- | --- |
| Ringkasan | Proyeksi ringkasan, sinyal, pembatasan kolom | [test-intelligence-rbac-uat-http.mjs, test-rbac-permissions.ts](../../../scripts/test-intelligence-rbac-uat-http.mjs, test-rbac-permissions.ts) | Sinyal dengan data terisi diuji pada proyeksi unit |
| Data Induk | Jenjang, gedung, kamar, kelas, NIS otomatis, baca ulang | [test-master-data-user-access-uat-http.mjs](../../../scripts/test-master-data-user-access-uat-http.mjs) | Impor massal dan seluruh variasi struktur belum diuji ulang |
| Manajemen Pengguna | Simpan dan cabut izin tab, penolakan lintas tenant | [test-master-data-user-access-uat-http.mjs](../../../scripts/test-master-data-user-access-uat-http.mjs) | Undangan dan seluruh variasi role belum diuji pada head ini |
| PPDB | Kandidat, tahap, tagihan, onboarding dan relasi | [test-finance-storage-http.mjs](../../../scripts/test-finance-storage-http.mjs), [VQE_API_UAT_2026-12-15.md](VQE_API_UAT_2026-12-15.md) | UAT terpilih dijelaskan pada catatan API |
| Tahfidz | Halaqah, setoran, katalog, peringkat, pembatasan | [test-tahfidz-runtime-http.mjs](../../../scripts/test-tahfidz-runtime-http.mjs), [test-intelligence-rbac-uat-http.mjs](../../../scripts/test-intelligence-rbac-uat-http.mjs) | Seluruh variasi tampilan belum diuji pada deployment terbaru |
| Asrama | Perizinan, kehadiran, kedisiplinan, audit dan tiket fasilitas | [test-education-health-boarding-uat-http.mjs](../../../scripts/test-education-health-boarding-uat-http.mjs), [test-hris-boarding-workflows-uat-http.mjs](../../../scripts/test-hris-boarding-workflows-uat-http.mjs) | Seluruh variasi antarmuka belum diuji |
| Keuangan | Tagihan, pelunasan, pengeluaran, penutupan buku dan ledger | [test-finance-storage-http.mjs](../../../scripts/test-finance-storage-http.mjs), [test-library-finance-uat-http.mjs](../../../scripts/test-library-finance-uat-http.mjs), [test-operational-role-uat-http.mjs](../../../scripts/test-operational-role-uat-http.mjs) | Rekonsiliasi data nyata dan alur akuntansi lengkap belum dibuktikan |
| Komunikasi | Tiket, pengumuman dan konfirmasi baca Wali | [test-academic-alumni-communication-uat-http.mjs](../../../scripts/test-academic-alumni-communication-uat-http.mjs) | Pengiriman eksternal tidak diuji |
| Akademik Formal | Jadwal, jurnal, penilaian dan relasi | [test-academic-alumni-communication-uat-http.mjs](../../../scripts/test-academic-alumni-communication-uat-http.mjs) | Semua variasi rapor belum diuji ulang |
| UKS | Rekam medis, kunjungan, obat dan stok | [test-education-health-boarding-uat-http.mjs](../../../scripts/test-education-health-boarding-uat-http.mjs) | Seluruh variasi koreksi rekam medis belum diuji |
| Koperasi | Penjualan, dompet, stok dan posting ledger | [test-operational-role-uat-http.mjs](../../../scripts/test-operational-role-uat-http.mjs) | Pembayaran eksternal belum diuji |
| SDM | Presensi sendiri, hak akses pegawai dan penolakan | [test-operational-role-uat-http.mjs](../../../scripts/test-operational-role-uat-http.mjs), [test-hris-boarding-workflows-uat-http.mjs](../../../scripts/test-hris-boarding-workflows-uat-http.mjs), [test-master-data-user-access-uat-http.mjs](../../../scripts/test-master-data-user-access-uat-http.mjs) | Seluruh variasi antarmuka dan pengaturan jadwal belum diuji |
| Dokumen Digital | Unggah, unduh privat, alur kerja dan audit | [test-document-center-http.mjs](../../../scripts/test-document-center-http.mjs) | Tampilan hosting head terbaru belum dibuktikan |
| Perpustakaan | Unggah dan unduh koleksi privat, peminjaman, pengembalian, stok | [test-library-storage-http.mjs](../../../scripts/test-library-storage-http.mjs), [test-library-finance-uat-http.mjs](../../../scripts/test-library-finance-uat-http.mjs) | Seluruh variasi sirkulasi belum diuji |
| Donasi dan Wakaf | Pencatatan dan penyamaran identitas | [test-operational-role-uat-http.mjs](../../../scripts/test-operational-role-uat-http.mjs) | Integrasi pembayaran eksternal belum diuji |
| Laundry | Pencatatan pesanan dan batas perubahan status | [test-operational-role-uat-http.mjs](../../../scripts/test-operational-role-uat-http.mjs) | Seluruh transisi dan penagihan belum diuji ulang |
| Pengaturan Sistem | Baca teredaksi, penolakan perubahan Admin, simpan-baca dan konflik SuperAdmin pada CI lokal | [test-intelligence-rbac-uat-http.mjs](../../../scripts/test-intelligence-rbac-uat-http.mjs), [test-settings-uat.mjs](../../../scripts/test-settings-uat.mjs) | Simpan sebagai SuperAdmin belum diuji di VQE |
| Multi-Unit | Unit organisasi dan pengulangan permintaan | [test-unit-budget-assets-crm-uat-http.mjs](../../../scripts/test-unit-budget-assets-crm-uat-http.mjs) | Seluruh transfer antarunit belum diuji ulang |
| ERP Anggaran | Alokasi, persetujuan dan penutupan anggaran | [test-unit-budget-assets-crm-uat-http.mjs](../../../scripts/test-unit-budget-assets-crm-uat-http.mjs) | Rekonsiliasi dengan data operasional nyata belum diuji |
| Sarana dan Prasarana | Aset, stok, pemesanan dan pembatalan fasilitas | [test-unit-budget-assets-crm-uat-http.mjs](../../../scripts/test-unit-budget-assets-crm-uat-http.mjs), [test-inventory-marketplace-uat-http.mjs](../../../scripts/test-inventory-marketplace-uat-http.mjs) | Semua skenario pemeliharaan belum diuji ulang |
| Alumni | Kelulusan, tracer dan kegiatan | [test-academic-alumni-communication-uat-http.mjs](../../../scripts/test-academic-alumni-communication-uat-http.mjs) | Komunikasi eksternal belum diuji |
| Relasi Wali dan Donatur | Kontak dan riwayat interaksi | [test-unit-budget-assets-crm-uat-http.mjs](../../../scripts/test-unit-budget-assets-crm-uat-http.mjs) | Pengiriman pesan eksternal belum diuji |
| LMS | Kursus, modul, materi, pendaftaran, progres, tugas dan nilai | [test-education-health-boarding-uat-http.mjs](../../../scripts/test-education-health-boarding-uat-http.mjs) | Seluruh variasi penugasan belum diuji |
| Analitik Cerdas | Lima tampilan, peringkat dan penolakan izin | [test-intelligence-rbac-uat-http.mjs](../../../scripts/test-intelligence-rbac-uat-http.mjs), [test-rbac-permissions.ts](../../../scripts/test-rbac-permissions.ts) | Sinyal dengan data terisi diuji pada proyeksi unit |
| Marketplace | Produk, pesanan, reservasi dan pengembalian stok | [test-inventory-marketplace-uat-http.mjs](../../../scripts/test-inventory-marketplace-uat-http.mjs) | Penyedia pembayaran eksternal belum diuji |
| CBT | Baca ringkasan dan regresi autosave; UAT peserta terdahulu | [smoke-module-reads.mjs](../../../scripts/smoke-module-reads.mjs), [test-cbt-answer-sync.ts](../../../scripts/test-cbt-answer-sync.ts) | UAT browser peserta historis tersedia, deployment terbaru belum diuji |

## Cara membaca

- Pemeriksaan baca API mencakup 38 rute melalui [smoke](../../../scripts/smoke-module-reads.mjs). Analitik dan Pengaturan memiliki pengujian tambahan.
- Pengujian tulis terpilih memeriksa relasi, pembacaan ulang, penolakan akses atau konflik sesuai skrip masing-masing.
- Uji otomatis memakai API lokal terhadap VQE. Kelulusan ini belum membuktikan seluruh tab, seluruh izin per akun, atau build hosting terbaru.
- [UAT browser RBAC](../../../scripts/test-rbac-browser-uat.mjs) lulus pada checkout lokal PR untuk tab, tindakan, kolom, penyegaran fokus, dan roster Tahfidz. Browser memakai profil sementara.
- [Riwayat UAT berbasis peran](ROLE_BASED_UAT_COVERAGE_2026-11-30.md) memuat hasil antarmuka terdahulu. Uji ulang pada build hosting yang tepat sebelum promosi.
- Production PTSAS tidak diubah dalam rangkaian ini.

- UAT browser lokal pada source terbaru memverifikasi Ringkasan dan tabel peringkat Tahfidz di Pusat Data Analitik dengan data sintetis VQE. Deployment hosting belum diverifikasi.
