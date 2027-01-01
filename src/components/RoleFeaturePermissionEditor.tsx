import React from "react";
import { ChevronDown, ShieldCheck } from "lucide-react";
import {
  getRolePermissionParentTabs,
  getRolePermissionRequiredChildren,
  getRolePermissionRequiredParents,
  getUserOverridableRolePermissionIds,
  isModuleAccessible,
  isRolePermissionAssignable,
  isRolePermissionAllowed,
  type RolePermissionId,
  type UserRole,
} from "../rbac";
import { ALL_MODULE_LIST } from "../services/systemSettingsService";
import type { ModuleId } from "../types";

const PERMISSION_NAME_LABEL: Record<string, string> = {
  gateway: "Gateway pembayaran",
  "create-gateway-payment": "Membuat dan memeriksa pembayaran virtual account",
  accounting: "Akuntansi",
  "manage-accounting": "Mengelola bagan akun dan data dasar akuntansi",
  "create-journal": "Membuat dan membatalkan rancangan jurnal",
  "post-journal": "Menyetujui dan memposting jurnal",
  "close-period": "Menutup periode fiskal",
  "reopen-period": "Membuka kembali periode fiskal",
  "accounting-amounts": "Nominal jurnal dan laporan akuntansi",
  overview: "Ringkasan utama",
  executive: "Ringkasan eksekutif",
  predictive: "Analisis tren operasional",
  "tahfidz-ai": "Capaian Tahfidz",
  warehouse: "Kualitas data lintas modul",
  knowledge: "Pencarian dokumen",
  "admissions-summary": "Ringkasan penerimaan santri",
  "student-summary": "Ringkasan jumlah santri",
  "finance-summary": "Ringkasan tagihan dan arus kas",
  "operational-signals": "Hal yang perlu ditindaklanjuti",
  "export-summary": "Ekspor ringkasan dashboard",
  "operational-metrics": "Indikator operasional",
  "tahfidz-leaderboard": "Peringkat dan analisis capaian Tahfidz",
  "document-search": "Pencarian dokumen pesantren",
  "unit-summary": "Ringkasan jumlah unit dan audit",
  "unit-directory": "Daftar dan identitas unit",
  "unit-location": "Lokasi unit",
  "audit-history": "Riwayat perubahan unit",
  "master-data-records": "Identitas santri dan calon santri untuk pemetaan",
  "finance-mapping-records": "Rincian pengeluaran yang perlu dipetakan",
  "finance-bills": "Tagihan antar-unit",
  "finance-expenses": "Pengeluaran antar-unit",
  "finance-ledger": "Entri buku besar antar-unit",
  "finance-amounts": "Nilai tagihan, pengeluaran, dan transaksi",
  "budget-plans": "Daftar dan status rencana anggaran",
  "budget-allocations": "Alokasi rencana anggaran",
  "budget-actuals": "Realisasi dan sisa anggaran",
  "finance-books": "Buku besar Keuangan",
  "finance-statements": "Rincian penerimaan dan pengeluaran laporan",
  "manage-units": "Menambah dan mengubah unit",
  "map-master-data": "Memetakan calon santri dan santri ke unit",
  "map-finance-records": "Memetakan pengeluaran lama ke unit",
  "manage-plans": "Membuat dan mengubah rencana anggaran",
  "approve-plans": "Menyetujui rencana anggaran",
  "close-plans": "Menutup rencana anggaran",
  "map-legacy-unit": "Memetakan rencana lama ke unit",
  "export-budget-realization": "Mengekspor realisasi anggaran",
  "export-cashflow": "Mengekspor arus kas tercatat",
  "export-tax-register": "Mengekspor register pajak",
  "export-accounting-reports": "Mencetak dan mengekspor laporan akuntansi",
  "export-restricted-funds": "Mengekspor pertanggungjawaban dana terikat",
  "export-consolidation": "Mengekspor konsolidasi",
  "consolidation-data": "Neraca saldo dan eliminasi konsolidasi",
  transfers: "Transfer dan pengeluaran antar-unit",
  billing: "Tagihan antar-unit",
  registry: "Registri unit",
  statements: "Ringkasan laporan",
  cashflow: "Sisa anggaran aktif",
  "acknowledge-announcement": "Konfirmasi pengumuman",
  "admin-recipient-directory": "Daftar penerima untuk petugas",
  "admin-summary": "Ringkasan administrasi",
  announcements: "Pengumuman",
  "answer-key": "Kunci jawaban",
  "approve-expense": "Menyetujui pengeluaran",
  "assess-audio": "Penilaian audio",
  assessment: "Penilaian",
  assessments: "Penilaian dan tugas",
  "assign-room": "Penempatan kamar",
  "assign-staff": "Penugasan petugas",
  assignments: "Penugasan",
  attendance: "Kehadiran",
  "gate-events": "Log perangkat gerbang",
  "attendance-roster": "Daftar santri untuk kehadiran kelas",
  "lock-attendance": "Mengunci dan membuka kehadiran kelas",
  "export-attendance": "Mengunduh rekap kehadiran kelas",
  "audience-metrics": "Statistik jangkauan",
  badges: "Pencapaian Tahfidz",
  bills: "Tagihan",
  calendar: "Kalender",
  catalog: "Katalog",
  candidates: "Daftar calon santri",
  "candidate-contact": "Nomor kontak calon santri",
  "asset-values": "Nilai dan tanggal perolehan aset",
  "asset-custodian": "Nama penanggung jawab aset",
  "inventory-costs": "Biaya perolehan inventaris",
  "inventory-movements": "Riwayat mutasi stok",
  "pos": "Kasir (POS)",
  "suppliers": "Pemasok",
  "parent-monitoring": "Pantauan wali santri",
  "transactions": "Riwayat transaksi",
  "process-sale": "Memproses penjualan",
  "create-product": "Menambahkan produk",
  "update-product": "Mengubah produk",
  "archive-product": "Mengarsipkan produk",
  "manage-product-categories": "Mengelola kategori produk",
  "create-supplier": "Menambahkan pemasok",
  "update-supplier": "Mengubah pemasok",
  "deactivate-supplier": "Menonaktifkan pemasok",
  "manage-supplier-categories": "Mengelola kategori pemasok",
  "manage-wallet-policy": "Mengubah batas dan status dompet",
  "top-up-wallet": "Mencatat pengisian saldo",
  "print-wallet-card": "Mencetak kartu dompet santri",
  "manage-wallet-card-designs": "Mengelola desain kartu dompet santri",
  "print-student-card": "Mencetak kartu santri",
  "manage-student-card-designs": "Mengelola desain kartu santri",
  "manage-card-designs": "Mengelola desain kartu alumni",
  "print-card": "Mencetak kartu alumni",
  "product-costs": "Harga pokok produk",
  "product-prices": "Harga jual produk",
  "wallet-identifiers": "Identitas santri dan dompet",
  "wallet-balances": "Saldo dan batas belanja dompet",
  "supplier-contact": "Informasi kontak pemasok",
  "supplier-pic": "Nama penanggung jawab pemasok",
  "parent-identities": "Identitas wali dan relasi santri",
  "parent-spending": "Ringkasan belanja santri",
  "transaction-identities": "Identitas santri pada transaksi",
  "transaction-items": "Rincian barang transaksi",
  "transaction-costs": "Harga pokok pada transaksi",
  "wallet-ledger": "Mutasi dan saldo akhir dompet",
  "staff-directory": "Daftar petugas koperasi",
  "candidate-directory": "Identitas dan asal sekolah calon santri",
  all: "Semua dokumen",
  entities: "Data entitas santri",
  students: "Daftar santri",
  structure: "Struktur pesantren",
  buildings: "Gedung",
  classes: "Kelas dan jenjang",
  "structure-map": "Peta struktur",
  naming: "Aturan penomoran",
  audit: "Jejak audit",
  incoming: "Surat masuk",
  outgoing: "Surat keluar",
  approval: "Persetujuan elektronik",
  archive: "Arsip digital",
  ocr: "Pemindai dokumen",
  create: "Mencatat dokumen",
  "transition-status": "Mengubah status telaah",
  "upload-attachment": "Mengunggah lampiran PDF",
  "download-attachment": "Mengunduh lampiran PDF",
  "manage-students": "Menambah dan mengubah data santri",
  "import-students": "Mengimpor data santri",
  "export-students": "Mengekspor data santri",
  "manage-structures": "Mengelola gedung, kamar, dan kelas",
  "import-structures": "Mengimpor struktur pesantren",
  "export-structures": "Mengekspor struktur pesantren",
  "manage-naming-series": "Mengubah aturan penomoran",
  "manage-references": "Mengelola jenjang dan referensi santri",
  "export-audit": "Mengekspor jejak audit",
  "student-records": "Daftar dan profil santri",
  "student-contact": "Kontak dan alamat santri serta wali",
  "student-personal-details": "Rincian biodata pribadi santri",
  "student-health": "Rincian kesehatan santri",
  correspondents: "Nama pengirim dan penerima",
  summary: "Ringkasan dokumen",
  "attachment-metadata": "Daftar dan metadata lampiran",
  "selection-status": "Tahap dan jadwal seleksi",
  "assessment-scores": "Nilai ujian dan wawancara",
  "religious-assessment": "Penilaian Al-Qur’an dan Tahfidz",
  "internal-notes": "Catatan internal panitia",
  "document-status": "Status berkas pendaftar",
  "billing-status": "Status tagihan pendaftar",
  "onboarding-status": "Status pendaftaran menjadi santri",
  "interview-schedule": "Jadwal dan waktu wawancara",
  interviewers: "Direktori pewawancara",
  "interview-notes": "Catatan wawancara",
  categories: "Kategori",
  circulation: "Peminjaman dan pengembalian",
  "circulation-roster": "Daftar sirkulasi",
  "fine-assessments": "Penilaian denda dan nominal tagihan",
  "comment-material": "Komentar materi",
  "comment-student": "Catatan santri",
  "conflict-resolver": "Penyelesaian bentrok jadwal",
  courses: "Kursus",
  "create-facility-ticket": "Pelaporan fasilitas",
  "create-candidate": "Tambah calon santri",
  "import-candidates": "Impor pendaftar dari CSV",
  "export-candidates": "Ekspor daftar calon santri",
  "update-stage": "Perubahan tahap seleksi",
  "issue-bills": "Penerbitan tagihan pendaftar",
  "evaluate-entry-exam": "Penilaian ujian masuk",
  "evaluate-interview": "Penilaian wawancara",
  "manage-selection-tracks": "Pengaturan dan penetapan jalur seleksi",
  "request-selection-decision": "Pengajuan keputusan seleksi",
  "review-selection-decision": "Persetujuan keputusan seleksi",
  "manage-interviews": "Menjadwalkan dan mengubah wawancara",
  "cancel-interviews": "Membatalkan jadwal wawancara",
  "evaluate-religious": "Penilaian Al-Qur’an dan Tahfidz",
  "manage-notes": "Pengelolaan catatan internal",
  "upload-documents": "Unggah berkas pendaftar",
  "download-documents": "Unduh berkas pendaftar",
  "onboard-student": "Pendaftaran calon menjadi santri",
  "create-ticket": "Tiket bantuan",
  curricula: "Kurikulum",
  dashboard: "Ringkasan",
  discipline: "Kedisiplinan",
  digital: "Koleksi digital",
  "digital-assets": "Aset digital",
  "direct-messages": "Pesan langsung",
  exams: "Munaqasyah dan ujian",
  "expense-approval": "Rincian persetujuan pengeluaran",
  expenses: "Pengeluaran",
  facilities: "Daftar aset",
  fleet: "Fleet & Logistics",
  "fleet-custodian": "Penanggung jawab armada",
  "manage-fleet": "Tambah dan ubah armada",
  "inspect-fleet": "Catat pemeriksaan armada",
  "record-fleet-trip": "Catat keberangkatan dan kepulangan armada",
  "record-fleet-maintenance": "Catat servis armada",
  "record-asset-maintenance": "Catat servis aset",
  inventory: "Stok operasional",
  "export-ledger": "Ekspor buku besar",
  "export-report": "Ekspor laporan",
  "facility-audits": "Audit kebersihan",
  "facility-tickets": "Tiket fasilitas",
  "facility-ops": "Operasional fasilitas",
  "facility-reporter": "Identitas pelapor fasilitas",
  "follow-ups": "Tindak lanjut staf",
  "grade-submission": "Penilaian tugas",
  halaqah: "Halaqah",
  helpdesk: "Pusat bantuan",
  "privacy-requests": "Permintaan hak data",
  "instructor-directory": "Daftar pengajar",
  instructor: "Pengelolaan pengajar",
  "attendance-records": "Catatan kehadiran pegawai",
  "scan": "Pindai label",
  "orders": "Pesanan aktif",
  "quotas": "Kuota santri",
  "labels": "Label dan penandaan",
  "history": "Riwayat pesanan",
  "create-order": "Mencatat pesanan laundry",
  "transition-order": "Memperbarui status pesanan",
  "cancel-order": "Membatalkan pesanan",
  "manage-settings": "Mengubah kuota dan tarif",
  "student-directory": "Daftar santri laundry",
  "order-details": "Berat, jumlah potong, dan waktu pesanan",
  "quota-financials": "Kuota, pemakaian, dan estimasi biaya",
  "employee-contact": "Kontak pegawai",
  "employee-directory": "Direktori pegawai",
  "employee-account-link": "Tautan akun pengguna pegawai",
  "employees": "Direktori pegawai",
  "leave": "Cuti",
  "tracking": "Pelacakan kehadiran",
  "shifts": "Jadwal shift",
  "payroll": "Penggajian",
  "performance": "Kinerja pegawai",
  "hiring": "Kebutuhan jabatan",
  "analytics": "Analitik SDM",
  "job-title-catalog": "Daftar referensi jabatan",
  "payroll-amounts": "Nominal penggajian",
  "submit-payroll": "Pengajuan penggajian",
  "review-payroll": "Pemeriksaan penggajian",
  "export-payroll": "Ekspor penggajian",
  "leave-records": "Catatan cuti",
  "leave-reasons": "Alasan dan catatan persetujuan cuti",
  "shift-schedule": "Jadwal shift",
  "manage-employees": "Pengelolaan data pegawai",
  "manage-job-titles": "Pengelolaan daftar jabatan",
  "manage-assets": "Tambah dan ubah aset",
  "manage-inventory": "Tambah dan ubah inventaris",
  "record-opname": "Pencatatan opname aset",
  "dispose-assets": "Pelepasan aset",
  "archive-inventory": "Pengarsipan inventaris",
  "adjust-stock": "Pencatatan mutasi stok",
  procurement: "Pengadaan",
  kitchen: "Kitchen",
  "manage-kitchen": "Mengelola resep dapur",
  "plan-kitchen": "Menyusun dan membatalkan rencana menu",
  "produce-kitchen": "Mencatat produksi dan pemakaian bahan",
  "request-procurement": "Mengajukan permintaan pengadaan",
  "review-procurement": "Memeriksa permintaan pengadaan",
  "issue-procurement": "Menerbitkan pesanan pengadaan",
  "receive-procurement": "Mencatat penerimaan pengadaan",
  "procurement-prices": "Harga pengadaan",
  "manage-shifts": "Pengelolaan jadwal shift",
  "record-attendance": "Pencatatan kehadiran",
  "request-leave": "Pencatatan pengajuan cuti",
  "review-leave": "Tinjau pengajuan cuti",
  "issue-bill": "Penerbitan tagihan",
  "manage-waiver-policy": "Pengaturan kebijakan pembebasan tagihan",
  "request-waiver": "Pengajuan pembebasan tagihan",
  "review-waiver": "Persetujuan pembebasan tagihan",
  journal: "Jurnal mengajar",
  ledger: "Buku besar",
  "manage-assignments": "Pengelolaan tugas",
  "print-participant-cards": "Cetak kartu peserta ujian",
  "manage-catalog": "Pengelolaan katalog",
  "manage-categories": "Pengelolaan kategori",
  "manage-circulation": "Pengelolaan sirkulasi",
  "manage-content": "Pengelolaan materi",
  "manage-courses": "Pengelolaan kursus",
  "manage-digital-assets": "Pengelolaan koleksi digital",
  "manage-fines": "Pengaturan dan pembebasan denda perpustakaan",
  "issue-fine": "Menerbitkan tagihan denda melalui Finance",
  "manage-exams": "Pengelolaan ujian",
  "manage-enrollments": "Pengelolaan peserta kursus",
  "manage-halaqah": "Pengelolaan halaqah",
  "manage-lock": "Pengaturan penguncian periode",
  "manage-report-card": "Pengelolaan rapor",
  "export-class-report": "Ekspor rapor kelas",
  "manage-diniyah": "Pengaturan penilaian Diniyah",
  "manage-sessions": "Pengelolaan jadwal",
  "print-certificate": "Cetak sertifikat Tahfidz",
  "issue-certificate": "Terbitkan nomor sertifikat Tahfidz",
  "manage-exam-rubrics": "Pengaturan bobot ujian Tahfidz",
  "manage-targets": "Pengelolaan target",
  "manage-templates": "Pengelolaan templat",
  "select-letterhead": "Pemilihan kop surat unit",
  "select-signatory": "Pemilihan penandatangan surat",
  "sign-letter": "Penetapan sebagai penandatangan surat",
  "material-comments": "Komentar materi santri",
  "mark-attendance": "Pencatatan kehadiran",
  "manage-gate-devices": "Mengelola perangkat gerbang",
  "import-gate-events": "Mengimpor dan meninjau log gerbang",
  messages: "Pesan",
  "moderate-peer-review": "Moderasi penilaian antar-santri",
  monitor: "Pemantauan ujian",
  "own-ticket": "Tiket milik sendiri",
  packages: "Paket soal",
  parent: "Portal wali santri",
  "participant-results": "Hasil peserta ujian",
  "payment-proof": "Bukti pembayaran",
  "peer-review": "Penilaian antar-santri",
  "visit-contacts": "Identitas pengunjung",
  "request-visit": "Pengajuan kunjungan",
  "process-visit": "Pemrosesan kunjungan",
  "manage-visit-spaces": "Mengelola ruang dan kapasitas kunjungan",
  "permit-identifiers": "NIS santri pada perizinan",
  permits: "Perizinan",
  "private-learning-notes": "Catatan belajar pribadi",
  "process-permit": "Pemrosesan perizinan",
  "export-permit-report": "Ekspor rekap keterlambatan izin",
  "export-room-occupancy": "Ekspor rekap kapasitas kamar",
  "publish-announcement": "Penerbitan pengumuman",
  "attach-announcement": "Lampiran pengumuman",
  "send-announcement-email": "Kirim pemberitahuan email pengumuman",
  questions: "Bank soal",
  quran: "Al-Qur’an",
  "record-audit": "Pencatatan audit fasilitas",
  "record-discipline": "Pencatatan kedisiplinan",
  counseling: "Catatan konseling rahasia",
  "counseling-interest": "Penelusuran Minat dan Bakat",
  "counseling-programs": "Program, layanan kelompok, dan presensi konseling",
  "counseling-appointments": "Permintaan dan jadwal janji konseling",
  "counseling-cases": "Status dan tindak lanjut kasus konseling",
  "counseling-referrals": "Rujukan layanan konseling internal dan eksternal",
  "counseling-workload": "Rekap beban layanan konselor",
  "counseling-student-record": "Buku pribadi siswa lintas layanan",
  "counseling-early-warning": "Indikator peninjauan dini siswa",
  "read-counseling-student-record": "Membaca ringkasan siswa lintas layanan",
  "read-counseling-early-warning": "Membaca indikator peninjauan dini",
  "counseling-profile-identifiers": "Identitas siswa pada ringkasan lintas layanan",
  "counseling-profile-academic": "Ringkasan hasil akademik siswa",
  "counseling-profile-attendance": "Ringkasan kehadiran siswa",
  "counseling-profile-health-growth": "Ringkasan pengukuran pertumbuhan siswa",
  "counseling-profile-health-dental": "Ringkasan pemeriksaan kesehatan gigi",
  "counseling-profile-discipline": "Ringkasan poin kedisiplinan siswa",
  "counseling-profile-family": "Ringkasan relasi keluarga tanpa kontak wali",
  "counseling-profile-case-status": "Status tindak lanjut tanpa isi catatan konseling",
  "manage-counseling-assessments": "Mengelola formulir asesmen dan pemetaan",
  "assign-counseling-assessments": "Menugaskan asesmen kepada santri",
  "complete-counseling-assessment": "Mengisi asesmen yang ditugaskan",
  "read-counseling-assessment-results": "Membaca hasil asesmen yang diizinkan",
  "manage-counseling-programs": "Mengelola RPL dan program layanan konseling",
  "request-counseling-appointment": "Mengajukan atau membatalkan janji konseling pribadi/anak yang terhubung",
  "manage-counseling-appointments": "Meninjau dan mengatur jadwal janji konseling",
  "read-counseling-case-status": "Membaca status kasus konseling tanpa membuka catatan mentah",
  "manage-counseling-case-status": "Mengubah status dan tahap tindak lanjut kasus",
  "submit-counseling-referral": "Mengajukan rujukan terstruktur tanpa uraian kasus",
  "read-counseling-referrals": "Membaca rujukan pada cakupan tenant dan penugasan",
  "manage-counseling-referrals": "Menindaklanjuti rujukan yang ditugaskan",
  "assign-counseling-referrals": "Menugaskan konselor pada rujukan",
  "read-counseling-workload": "Membaca rekap agregat beban layanan konselor",
  "record-counseling-service-attendance": "Mencatat presensi layanan kelompok atau klasikal",
  "counseling-assessment-forms": "Melihat formulir asesmen yang ditugaskan",
  "counseling-assessment-student-identifiers": "Melihat identitas santri pada hasil asesmen",
  "counseling-assessment-responses": "Melihat respons asesmen untuk tindak lanjut",
  "counseling-service-student-identifiers": "Identitas peserta layanan kelompok atau klasikal",
  "counseling-appointment-identifiers": "Identitas Santri pada permintaan janji konseling yang tercakup",
  "counseling-case-status": "Status operasional kasus konseling",
  "counseling-referral-identifiers": "Identitas pada antrean rujukan konseling",
  "counseling-referral-student-identifiers": "Identitas Santri pada rujukan konseling",
  "counseling-referral-external-provider": "Informasi layanan eksternal rujukan yang dienkripsi",
  "growth-assessments": "Riwayat pengukuran pertumbuhan",
  "dental-assessments": "Pemeriksaan kesehatan gigi",
  "record-growth-assessment": "Mencatat pengukuran pertumbuhan",
  "record-dental-assessment": "Mencatat pemeriksaan gigi",
  "record-counseling": "Pencatatan sesi konseling",
  "read-counseling-summary": "Membaca ringkasan konseling yang dipilih penerima",
  "publish-counseling-summary": "Menerbitkan ringkasan khusus Santri atau Wali",
  "correct-counseling": "Menambahkan koreksi catatan konseling tanpa menimpa catatan awal",
  "review-counseling-access": "Meninjau rekap akses konseling bulanan",
  "manage-counseling-assignees": "Memilih dan mencabut akses konselor per kasus",
  "manage-counseling-output": "Mengatur pilihan cetak dan ekspor kasus konseling",
  "manage-counseling-attachments": "Mengaktifkan dan mengunggah lampiran privat pada kasus konseling",
  "read-counseling-attachments": "Membaca dan mengunduh lampiran privat pada kasus konseling",
  "print-counseling": "Mencetak satu kasus konseling yang diizinkan",
  "export-counseling": "Mengekspor satu kasus konseling yang diizinkan",
  "counseling-student-identifiers": "Identitas santri pada konseling",
  "counseling-notes": "Isi catatan konseling rahasia",
  "record-notes": "Catatan penilaian internal",
  "record-setoran": "Pencatatan setoran",
  "recorded-by": "Identitas pencatat",
  records: "Riwayat setoran",
  "report-card": "Rapor",
  "request-permit": "Pengajuan izin",
  "resolve-conflicts": "Penyelesaian bentrok jadwal",
  "resolve-discipline": "Penyelesaian catatan kedisiplinan",
  "resolve-facility-ticket": "Penyelesaian tiket fasilitas",
  results: "Hasil ujian",
  "review-payment": "Verifikasi pembayaran",
  rooms: "Penempatan kamar",
  "save-private-note": "Penyimpanan catatan pribadi",
  schedule: "Jadwal",
  "send-message": "Pengiriman pesan",
  "send-reminders": "Pengiriman pengingat",
  settings: "Pengaturan ujian",
  "student-billing": "Tagihan santri terkait",
  "student-circulation": "Riwayat pinjam santri terkait",
  "student-exam": "Ujian santri",
  "student-identifiers": "Identitas dan biodata santri (termasuk NIK/NISN)",
  "student-roster": "Daftar santri",
  "question-explanation": "Pembahasan soal",
  "student-submission-feedback": "Umpan balik tugas santri",
  visits: "Kunjungan UKS",
  medicines: "Inventaris obat",
  "daily-stats": "Statistik harian UKS",
  "create-visit": "Pencatatan kunjungan UKS",
  "manage-records": "Pengelolaan profil medis",
  "manage-medicines": "Pengelolaan inventaris obat",
  "manage-medicine-catalog": "Pengelolaan kategori dan satuan obat",
  "medical-records": "Profil medis dan catatan sensitif",
  "visit-details": "Rincian kunjungan UKS",
  "medicine-inventory": "Inventaris dan saldo obat",
  "stock-movements": "Riwayat mutasi stok",
  subjects: "Mata pelajaran",
  "submission-roster": "Daftar pengumpulan tugas",
  submissions: "Pengumpulan tugas",
  "submit-assignment": "Pengumpulan tugas",
  "submit-exam": "Pengumpulan ujian",
  "submit-expense": "Pengajuan pengeluaran",
  "submit-payment": "Pengiriman bukti pembayaran",
  "submit-peer-review": "Pengajuan penilaian antar-santri",
  "start-exam": "Memulai ujian",
  "save-answer": "Penyimpanan jawaban",
  talaqqi: "Jadwal talaqqi",
  targets: "Target dan rapor",
  teachers: "Guru dan asatidz",
  templates: "Templat pesan",
  "tenant-recipient-directory": "Daftar penerima pesantren",
  "ticket-roster": "Daftar tiket pesantren",
  "assigned-tickets": "Tiket yang ditugaskan kepada pengguna ini",
  "assign-ticket": "Menetapkan penanggung jawab tiket",
  "track-progress": "Pemantauan kemajuan belajar",
  "transition-ticket": "Perubahan status tiket",
  "manage-privacy-requests": "Kelola permintaan hak data",
  "update-message-status": "Perubahan status pesan",
  "video-library": "Pustaka video",
  "write-assessment": "Pencatatan penilaian",
  "write-journal": "Pencatatan jurnal mengajar",
  "write-schedule": "Pengelolaan jadwal",
  "approvals": "Persetujuan",
  "books": "Buku besar",
  "budget": "Anggaran",
  "expense-requests": "Permohonan pengeluaran",
  "schedule-bill-email": "Menjadwalkan email pengingat tagihan",
  "schedule-bill-portal": "Menjadwalkan notifikasi portal tagihan",
  "forecast": "Proyeksi",
  import: "Impor data",
  "manage-questions": "Mengelola bank soal",
  "map-class-units": "Pemetaan kelas ke unit",
};

function humanizePermissionName(value: string): string {
  return PERMISSION_NAME_LABEL[value] || value.split("-").map((part) =>
    part ? part[0].toLocaleUpperCase("id-ID") + part.slice(1) : part,
  ).join(" ");
}

function humanizeModulePermissionName(moduleId: string, value: string): string {
  if (moduleId === "boarding" && value === "visits") return "Kunjungan Wali";
  if (moduleId === "boarding") {
    const labels: Record<string, string> = {
      counseling: "Catatan konseling rahasia",
      "counseling-consent": "Persetujuan konseling",
      "counseling-programs": "RPL dan layanan kelompok/klasikal",
      "counseling-appointments": "Permintaan dan jadwal janji konseling",
      "counseling-cases": "Status dan tindak lanjut kasus konseling",
      "counseling-referrals": "Rujukan konseling",
      "counseling-workload": "Rekap beban layanan konselor",
      "counseling-student-record": "Buku pribadi siswa lintas layanan",
      "counseling-early-warning": "Indikator peninjauan dini siswa",
      "read-counseling-student-record": "Membaca ringkasan siswa lintas layanan",
      "read-counseling-early-warning": "Membaca indikator peninjauan dini",
      "counseling-profile-identifiers": "Identitas siswa pada ringkasan lintas layanan",
      "counseling-profile-academic": "Ringkasan hasil akademik siswa",
      "counseling-profile-attendance": "Ringkasan kehadiran siswa",
      "counseling-profile-health-growth": "Ringkasan pengukuran pertumbuhan siswa",
      "counseling-profile-health-dental": "Ringkasan pemeriksaan kesehatan gigi",
      "counseling-profile-discipline": "Ringkasan poin kedisiplinan siswa",
      "counseling-profile-family": "Ringkasan relasi keluarga tanpa kontak wali",
      "counseling-profile-case-status": "Status tindak lanjut tanpa isi catatan konseling",
      "record-counseling": "Mengajukan sesi konseling",
      "correct-counseling": "Menambahkan koreksi tanpa mengubah catatan awal",
      "review-counseling-access": "Mencatat tinjauan akses bulanan",
      "respond-counseling-consent": "Menyetujui, menolak, atau menarik persetujuan",
      "read-counseling-summary": "Membaca ringkasan pilihan konselor, tanpa catatan mentah",
      "publish-counseling-summary": "Menerbitkan ringkasan terpisah untuk Santri atau Wali",
      "manage-counseling-assignees": "Menetapkan konselor pada kasus",
      "manage-counseling-output": "Memilih cetak dan ekspor untuk kasus",
      "manage-counseling-attachments": "Mengelola lampiran kasus",
      "read-counseling-attachments": "Membaca lampiran kasus",
      "print-counseling": "Mencetak ringkasan kasus yang diizinkan",
      "export-counseling": "Mengekspor ringkasan kasus yang diizinkan",
      "counseling-student-identifiers": "Identitas santri pada kasus konseling",
      "counseling-notes": "Catatan mentah konseling",
      "manage-counseling-programs": "Mengelola program RPL dan jadwal layanan",
      "request-counseling-appointment": "Mengajukan permintaan waktu konseling tanpa mencatat detail kasus",
      "manage-counseling-appointments": "Meninjau, menjadwalkan, atau menolak permintaan janji konseling",
      "read-counseling-case-status": "Membaca status kasus tanpa catatan mentah",
      "manage-counseling-case-status": "Mengubah status kasus dengan alasan terstruktur",
      "submit-counseling-referral": "Mengajukan rujukan dengan pilihan terstruktur",
      "read-counseling-referrals": "Membaca antrean rujukan pada cakupan izin",
      "manage-counseling-referrals": "Menindaklanjuti rujukan yang ditugaskan",
      "assign-counseling-referrals": "Memilih konselor untuk rujukan",
      "read-counseling-workload": "Membaca rekap agregat beban layanan konselor",
      "record-counseling-service-attendance": "Mencatat presensi layanan",
      "counseling-service-student-identifiers": "Identitas peserta layanan",
      "counseling-appointment-identifiers": "Identitas Santri dalam permintaan janji",
      "counseling-case-status": "Status operasional kasus",
      "counseling-referral-identifiers": "Identitas pada rujukan",
      "counseling-referral-student-identifiers": "Identitas Santri untuk rujukan",
      "counseling-referral-external-provider": "Jenis dan nama layanan eksternal",
    };
    if (labels[value]) return labels[value];
  }
  if (moduleId === "users") {
    const labels: Record<string, string> = {
      directory: "Direktori akun pesantren",
      "create-account": "Membuat akun pengguna",
      "update-profile": "Mengubah profil pengguna",
      "manage-access": "Mengelola role dan hak akses",
      "change-status": "Mengaktifkan atau menonaktifkan akun",
      "reset-password": "Menyiapkan tautan pemulihan kata sandi",
      "invite-guardian": "Mengundang dan menautkan akun Wali",
      "account-identity": "Nama dan identitas akun",
      "account-email": "Alamat email akun",
      "account-role": "Role pengguna",
      "account-status": "Status akun",
      "module-access": "Rincian akses modul, tab, tindakan, dan data",
      "organization-unit": "Unit organisasi pengguna",
      "linked-student-identity": "Nama santri yang ditautkan",
      "linked-student-identifiers": "NIS santri yang ditautkan",
      "guardian-links": "Daftar Wali dan relasi santri",
      "security-status": "Status keamanan dan kata sandi awal",
    };
    if (labels[value]) return labels[value];
  }
  if (moduleId === "healthcare" && value === "records") return "Profil medis santri";
  if (moduleId === "crm") {
    const labels: Record<string, string> = {
      directory: "Direktori relasi",
      pipeline: "Alur dan tahap prospek",
      broadcast: "Siaran WhatsApp",
      analytics: "Analitik relasi",
      "manage-contacts": "Menambah dan mengubah kontak",
      "record-interactions": "Mencatat interaksi",
      "preview-audience": "Melihat pratinjau penerima siaran",
      "send-broadcast": "Mengirim siaran WhatsApp",
      "contact-identities": "Nama dan organisasi kontak",
      "contact-channels": "Email dan nomor telepon kontak",
      "lifecycle-stage": "Tahap hubungan dan prospek",
      "marketing-consent": "Persetujuan dan sumber persetujuan komunikasi",
      "interaction-history": "Riwayat dan catatan interaksi",
      "analytics-metrics": "Statistik relasi pesantren",
      "broadcast-audience": "Nama dan nomor penerima siaran",
    };
    if (labels[value]) return labels[value];
  }
  if (moduleId === "marketplace") {
    const labels: Record<string, string> = {
      storefront: "Etalase produk",
      orders: "Daftar dan pemrosesan pesanan",
      inventory: "Persediaan dan mutasi stok",
      analytics: "Ringkasan transaksi",
      "manage-products": "Menambah, mengubah, dan mengarsipkan produk",
      "adjust-stock": "Mencatat mutasi persediaan",
      "create-order": "Membuat pesanan dan reservasi stok",
      "transition-order": "Mengubah tahap pesanan",
      "product-catalog": "Nama, kode, dan kategori produk",
      "product-prices": "Harga produk",
      "stock-balances": "Saldo persediaan",
      "order-identities": "Nama dan tipe pembeli",
      "order-values": "Nilai pesanan dan transaksi",
      "order-items": "Rincian barang per pesanan",
      "order-status": "Status dan perubahan pesanan",
      "inventory-movements": "Riwayat alasan dan mutasi stok",
      "analytics-metrics": "Statistik transaksi dan nilai persediaan",
    };
    if (labels[value]) return labels[value];
  }
  if (moduleId === "donation") {
    const labels: Record<string, string> = {
      overview: "Ringkasan donasi dan wakaf",
      campaigns: "Kampanye penggalangan dana",
      donors: "Daftar donatur",
      transactions: "Penerimaan dan pembatalan transaksi",
      waqf: "Aset wakaf",
      "manage-campaigns": "Mengelola kampanye",
      "manage-donors": "Mengelola profil donatur",
      "manage-waqf-assets": "Mengelola aset wakaf",
      "record-transactions": "Mencatat penerimaan donasi",
      "void-transactions": "Membatalkan transaksi dengan alasan",
      "donor-identities": "Nama dan kategori donatur",
      "donor-contact": "Kontak dan catatan donatur",
      "donation-amounts": "Nilai penerimaan dan total kampanye",
      "transaction-notes": "Referensi pembayaran dan alasan pembatalan",
      "campaign-financials": "Target, realisasi, dan status kampanye",
      "waqf-details": "Nilai, lokasi, wakif, dan kondisi aset",
      "receipt-identifiers": "Nomor kwitansi",
    };
    if (labels[value]) return labels[value];
  }
  if (moduleId === "alumni") {
    const labels: Record<string, string> = {
      directory: "Direktori alumni",
      tracer: "Tracer Study",
      community: "Komunitas",
      donations: "Donasi alumni",
      "record-graduation": "Mencatat kelulusan santri",
      "manage-tracer": "Mengelola jawaban Tracer Study",
      "create-community-event": "Membuat kegiatan komunitas",
      "transition-community-event": "Mengubah status kegiatan komunitas",
      "eligible-students": "Daftar santri calon lulusan",
      "student-identifiers": "NIS santri alumni",
      "tracer-results": "Hasil pendidikan dan pekerjaan alumni",
      "tracer-identities": "Identitas alumni pada Tracer Study",
      "community-events": "Rincian kegiatan komunitas alumni",
      "community-members": "Daftar anggota komunitas alumni",
    };
    if (labels[value]) return labels[value];
  }
  if (moduleId === "laundry") {
    const labels: Record<string, string> = {
      scan: "Pindai label",
      orders: "Pesanan aktif",
      quotas: "Kuota santri",
      labels: "Label dan penandaan",
      history: "Riwayat pesanan",
      settings: "Penetapan tarif",
      "create-order": "Mencatat pesanan laundry",
      "transition-order": "Memperbarui status pesanan",
      "cancel-order": "Membatalkan pesanan",
      "manage-settings": "Mengubah kuota dan tarif",
      "student-directory": "Daftar santri laundry",
      "student-identifiers": "NIS dan kamar santri",
      "order-details": "Berat, jumlah potong, dan waktu pesanan",
      "quota-financials": "Kuota, pemakaian, dan estimasi biaya",
    };
    if (labels[value]) return labels[value];
  }
  if (moduleId === "cooperative") {
    const labels: Record<string, string> = {
      analytics: "Analitik",
      inventory: "Inventaris produk",
      staff: "Petugas koperasi",
      wallets: "Dompet santri",
    };
    if (labels[value]) return labels[value];
  }
  return humanizePermissionName(value);
}

export function filterRoleFeaturePermissionGroups(
  groups: readonly (readonly [string, readonly RolePermissionId[]])[],
  query: string,
): [string, RolePermissionId[]][] {
  const term = query.trim().toLocaleLowerCase("id-ID");
  if (!term) return groups.map(([moduleId, permissions]) => [moduleId, [...permissions]]);

  const moduleNames = new Map(ALL_MODULE_LIST.map((item) => [item.id, item.name]));
  return groups.flatMap(([moduleId, permissions]) => {
    const moduleName = moduleNames.get(moduleId as ModuleId) || moduleId;
    if (moduleName.toLocaleLowerCase("id-ID").includes(term)) return [[moduleId, [...permissions]]];

    const matches = new Set(permissions.filter((permissionId) => {
      const [, kind, name] = permissionId.split(".");
      const kindLabel = kind === "tab" ? "tab" : kind === "action" ? "tindakan" : "data";
      return `${kindLabel} ${humanizeModulePermissionName(moduleId, name)}`
        .toLocaleLowerCase("id-ID").includes(term);
    }));

    for (const permissionId of [...matches]) {
      for (const parentId of [...getRolePermissionParentTabs(permissionId), ...getRolePermissionRequiredParents(permissionId)]) {
        if (permissions.includes(parentId)) matches.add(parentId);
      }
      if (permissionId.split(".")[1] === "tab") {
        for (const childId of permissions) {
          if (getRolePermissionParentTabs(childId).some((parentId) => parentId === permissionId)) matches.add(childId);
        }
      }
    }

    return matches.size
      ? [[moduleId, permissions.filter((permissionId) => matches.has(permissionId))]]
      : [];
  });
}

function actorCanManageModule(actorRole: UserRole, actorPermissions: Record<string, boolean> | null | undefined, moduleId: string): boolean {
  return actorRole === "SuperAdmin"
    || (actorRole === "Admin" && isModuleAccessible(actorRole, moduleId as ModuleId, actorPermissions));
}

export function RoleFeaturePermissionEditor({
  role,
  modulePermissions,
  overrides,
  actorRole,
  actorPermissions,
  disabled = false,
  onChange,
}: {
  role: UserRole;
  modulePermissions: Record<string, boolean>;
  overrides: Partial<Record<RolePermissionId, boolean>>;
  actorRole: UserRole;
  actorPermissions?: Record<string, boolean> | null;
  disabled?: boolean;
  onChange: (next: Partial<Record<RolePermissionId, boolean>>) => void;
}) {
  const [search, setSearch] = React.useState("");
  const byModule = new Map<string, RolePermissionId[]>();
  for (const permissionId of getUserOverridableRolePermissionIds(role)) {
    const [moduleId] = permissionId.split(".");
    const groupModuleId = moduleId === "boarding" && permissionId.includes("counseling") ? "counseling" : moduleId;
    const group = byModule.get(groupModuleId) || [];
    group.push(permissionId);
    byModule.set(groupModuleId, group);
  }

  const moduleNames = new Map(ALL_MODULE_LIST.map((item) => [item.id, item.name]));
  const groups = [...byModule.entries()].sort(([left], [right]) => left.localeCompare(right));
  const visibleGroups = filterRoleFeaturePermissionGroups(groups, search);

  if (groups.length === 0) return null;

  const permissionState = { ...modulePermissions, ...overrides };
  const renderChildPermission = (permissionId: RolePermissionId, moduleEnabled: boolean, actorCanManage: boolean) => {
    const [moduleId, kind, name] = permissionId.split(".");
    const hasOverride = Object.prototype.hasOwnProperty.call(overrides, permissionId);
    const allowedByRole = isRolePermissionAssignable(role, permissionId);
    const enabled = isRolePermissionAllowed(role, permissionId, permissionState);
    const parentTabs = getRolePermissionParentTabs(permissionId);
    const parentTabIsEnabled = parentTabs.length === 0 || parentTabs.some((parentTabId) =>
      isRolePermissionAllowed(role, parentTabId, permissionState));
    const requiredParents = getRolePermissionRequiredParents(permissionId);
    const requiredParentsAreEnabled = requiredParents.every((parentId) =>
      isRolePermissionAllowed(role, parentId, permissionState));
    const canEdit = allowedByRole && moduleEnabled && parentTabIsEnabled && requiredParentsAreEnabled && actorCanManage && !disabled;
    const stateLabel = !moduleEnabled
      ? "Modul nonaktif"
      : !parentTabIsEnabled
        ? "Tab induk nonaktif"
        : !requiredParentsAreEnabled
          ? "Izin data terkait nonaktif"
        : hasOverride
          ? (enabled ? "Khusus akun" : "Dibatasi akun")
          : "Ikut bawaan peran";
    const kindLabel = kind === "action" ? "Tindakan" : "Data";
    return <label key={permissionId}
      className={`flex min-h-10 items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${enabled ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-100" : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100"} ${canEdit ? "cursor-pointer" : "cursor-not-allowed"}`}>
      <input type="checkbox" checked={enabled} disabled={!canEdit}
        onChange={(event) => {
          const next = { ...overrides };
          next[permissionId] = event.target.checked;
          if (!event.target.checked) {
            for (const childId of getRolePermissionRequiredChildren(permissionId)) next[childId] = false;
          }
          onChange(next);
        }}
        aria-label={`${enabled ? "Batasi" : "Izinkan"} ${kindLabel.toLocaleLowerCase("id-ID")}: ${humanizeModulePermissionName(moduleId, name)}`} />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{humanizeModulePermissionName(moduleId, name)}</span>
        <span className="block text-[10px] opacity-75">{kindLabel}</span>
      </span>
      <span className={`shrink-0 text-[10px] font-semibold ${enabled ? "text-emerald-800 dark:text-emerald-200" : "text-amber-800 dark:text-amber-200"}`}>
        {stateLabel}
      </span>
    </label>;
  };

  return <details open className="rounded-xl border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/[0.03]">
    <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-slate-800 marker:hidden dark:text-slate-100">
      <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-600" />Pengaturan per modul: tab, tindakan, dan data</span>
      <span className="mt-1 block pl-6 text-xs font-normal leading-5 text-slate-500 dark:text-slate-400">
        Buka setiap modul untuk mengatur akses akun ke tab, tindakan, dan kelompok data. Pengguna dengan peran yang sama dapat memiliki akses berbeda. Hak akses tetap dibatasi oleh peran dan modul utama; hanya fitur yang sudah tersedia dan diizinkan yang dapat diubah di sini.
      </span>
    </summary>
    <div className="max-h-80 space-y-3 overflow-y-auto border-t border-slate-200 p-3 dark:border-white/10">
      <div>
        <label htmlFor="role-feature-permission-search" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">Cari modul, tab, tindakan, atau data</label>
        <input id="role-feature-permission-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="Contoh: Pencapaian Tahfidz atau Pelaporan fasilitas"
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
      </div>
      <div className="flex justify-end">
        <button type="button" onClick={() => onChange({})} disabled={disabled}
          className="rounded-md px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white">
          Kembalikan ke bawaan peran
        </button>
      </div>
      {visibleGroups.length === 0 && <p role="status" className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">Tidak ada izin yang cocok dengan pencarian.</p>}
      {visibleGroups.map(([moduleId, permissions]) => {
        const allPermissions = byModule.get(moduleId) || permissions;
        const accessModuleId = moduleId === "counseling" ? "boarding" : moduleId;
        const moduleEnabled = isModuleAccessible(role, accessModuleId as ModuleId, modulePermissions);
        const actorCanManage = actorCanManageModule(actorRole, actorPermissions, accessModuleId);
        const configuredEnabledCount = allPermissions.filter((permissionId) => {
          return isRolePermissionAllowed(role, permissionId, permissionState);
        }).length;
        const enabledCount = moduleEnabled ? configuredEnabledCount : 0;
        const tabs = permissions.filter((permissionId) => permissionId.split(".")[1] === "tab");
        const children = permissions.filter((permissionId) => permissionId.split(".")[1] !== "tab");
        const childrenByTab = new Map<string, RolePermissionId[]>();
        const unassignedChildren: RolePermissionId[] = [];
        children.forEach((permissionId) => {
          const parentTabs = getRolePermissionParentTabs(permissionId).filter((parentTabId) => tabs.includes(parentTabId));
          if (parentTabs.length === 0) {
            unassignedChildren.push(permissionId);
            return;
          }
          parentTabs.forEach((parentTabId) => {
            const group = childrenByTab.get(parentTabId) || [];
            group.push(permissionId);
            childrenByTab.set(parentTabId, group);
          });
        });
        return <details key={moduleId} open={Boolean(search.trim()) || undefined} className="group rounded-lg border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-950/60">
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-3 py-2.5 text-xs marker:hidden">
            <span className="min-w-0 flex-1 font-semibold text-slate-800 dark:text-slate-100">{moduleId === "counseling" ? "Konseling" : moduleNames.get(moduleId as ModuleId) || moduleId}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300">{enabledCount}/{allPermissions.length} izin aktif</span>
            {search.trim() && <span className="text-[10px] text-slate-500 dark:text-slate-400">{permissions.length} hasil cocok</span>}
            {!moduleEnabled && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-400/10 dark:text-amber-200">Modul utama nonaktif</span>}
            {moduleEnabled && <span className="text-[10px] text-slate-500 dark:text-slate-400">Buka untuk mengatur fitur</span>}
            <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-3 border-t border-slate-200 p-3 dark:border-white/10">
            {!moduleEnabled && <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-900 dark:bg-amber-400/10 dark:text-amber-100">
              Fitur di bawah ini tidak dapat digunakan selama modul utama dinonaktifkan. Setelan khusus akun tetap tersimpan.
            </p>}
            {tabs.map((tabPermissionId) => {
              const [, , tabName] = tabPermissionId.split(".");
              const tabEnabled = isRolePermissionAllowed(role, tabPermissionId, permissionState);
              const hasOverride = Object.prototype.hasOwnProperty.call(overrides, tabPermissionId);
              const requiredParents = getRolePermissionRequiredParents(tabPermissionId);
              const requiredParentsAreEnabled = requiredParents.every((parentId) =>
                isRolePermissionAllowed(role, parentId, permissionState));
              const childPermissions = childrenByTab.get(tabPermissionId) || [];
              const activeChildCount = childPermissions.filter((permissionId) =>
                isRolePermissionAllowed(role, permissionId, permissionState)).length;
              const canEditTab = isRolePermissionAssignable(role, tabPermissionId)
                && moduleEnabled && requiredParentsAreEnabled && actorCanManage && !disabled;
              return <section key={tabPermissionId} aria-label={`Tab ${humanizeModulePermissionName(moduleId, tabName)}`} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                <label className={`flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${tabEnabled ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-100" : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100"} ${canEditTab ? "cursor-pointer" : "cursor-not-allowed"}`}>
                  <input type="checkbox" checked={tabEnabled} disabled={!canEditTab}
                    onChange={(event) => {
                      const next = { ...overrides };
                      next[tabPermissionId] = event.target.checked;
                      if (!event.target.checked) {
                        for (const childId of getRolePermissionRequiredChildren(tabPermissionId)) next[childId] = false;
                      }
                      onChange(next);
                    }}
                    aria-label={`${tabEnabled ? "Batasi" : "Izinkan"} tab ${humanizeModulePermissionName(moduleId, tabName)}`} />
                  <span className="min-w-0 flex-1 font-semibold">Tab: {humanizeModulePermissionName(moduleId, tabName)}</span>
                  <span className="text-[10px] font-semibold">{!requiredParentsAreEnabled ? "Izin data terkait nonaktif" : hasOverride ? (tabEnabled ? "Khusus akun" : "Dibatasi akun") : "Ikut bawaan peran"}</span>
                  {childPermissions.length > 0 && <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] dark:bg-black/20">{activeChildCount}/{childPermissions.length} turunan</span>}
                </label>
                {childPermissions.length > 0 && <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {childPermissions.map((permissionId) => renderChildPermission(permissionId, moduleEnabled, actorCanManage))}
                </div>}
              </section>;
            })}
            {unassignedChildren.length > 0 && <section aria-label="Tindakan dan data lain" className="rounded-lg bg-slate-50 p-2.5 dark:bg-white/[0.03]">
              <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">Tindakan dan data lain</h4>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {unassignedChildren.map((permissionId) => renderChildPermission(permissionId, moduleEnabled, actorCanManage))}
              </div>
            </section>}
          </div>
        </details>;
      })}
    </div>
  </details>;
}
