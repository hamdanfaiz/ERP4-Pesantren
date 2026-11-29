import React from "react";
import { ChevronDown, ShieldCheck } from "lucide-react";
import {
  getRolePermissionParentTabs,
  getRolePermissionRequiredChildren,
  getRolePermissionRequiredParents,
  getUserOverridableRolePermissionIds,
  isModuleAccessible,
  isRolePermissionAllowed,
  type RolePermissionId,
  type UserRole,
} from "../rbac";
import { ALL_MODULE_LIST } from "../services/systemSettingsService";
import type { ModuleId } from "../types";

const PERMISSION_NAME_LABEL: Record<string, string> = {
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
  "audience-metrics": "Statistik jangkauan",
  badges: "Pencapaian Tahfidz",
  bills: "Tagihan",
  calendar: "Kalender",
  catalog: "Katalog",
  candidates: "Daftar calon santri",
  "candidate-contact": "Nomor kontak calon santri",
  "candidate-directory": "Identitas dan asal sekolah calon santri",
  "selection-status": "Tahap dan jadwal seleksi",
  "assessment-scores": "Nilai ujian dan wawancara",
  "religious-assessment": "Penilaian Al-Qur’an dan Tahfidz",
  "internal-notes": "Catatan internal panitia",
  "document-status": "Status berkas pendaftar",
  "billing-status": "Status tagihan pendaftar",
  "onboarding-status": "Status pendaftaran menjadi santri",
  categories: "Kategori",
  circulation: "Peminjaman dan pengembalian",
  "circulation-roster": "Daftar sirkulasi",
  "comment-material": "Komentar materi",
  "comment-student": "Catatan santri",
  "conflict-resolver": "Penyelesaian bentrok jadwal",
  courses: "Kursus",
  "create-facility-ticket": "Pelaporan fasilitas",
  "create-candidate": "Tambah calon santri",
  "import-candidates": "Impor pendaftar dari CSV",
  "update-stage": "Perubahan tahap seleksi",
  "issue-bills": "Penerbitan tagihan pendaftar",
  "evaluate-entry-exam": "Penilaian ujian masuk",
  "evaluate-interview": "Penilaian wawancara",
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
  "export-ledger": "Ekspor buku besar",
  "export-report": "Ekspor laporan",
  "facility-audits": "Catatan audit fasilitas",
  "facility-ops": "Operasional fasilitas",
  "facility-reporter": "Identitas pelapor fasilitas",
  "follow-ups": "Tindak lanjut staf",
  "grade-submission": "Penilaian tugas",
  halaqah: "Halaqah",
  helpdesk: "Pusat bantuan",
  "instructor-directory": "Daftar pengajar",
  instructor: "Pengelolaan pengajar",
  "attendance-records": "Catatan kehadiran pegawai",
  "employee-contact": "Kontak pegawai",
  "employee-directory": "Direktori pegawai",
  "employees": "Direktori pegawai",
  "leave": "Cuti",
  "tracking": "Pelacakan kehadiran",
  "shifts": "Jadwal shift",
  "payroll": "Penggajian",
  "performance": "Kinerja pegawai",
  "hiring": "Kebutuhan jabatan",
  "analytics": "Analitik SDM",
  "job-title-catalog": "Daftar referensi jabatan",
  "leave-records": "Catatan cuti",
  "leave-reasons": "Alasan dan catatan persetujuan cuti",
  "shift-schedule": "Jadwal shift",
  "manage-employees": "Pengelolaan data pegawai",
  "manage-job-titles": "Pengelolaan daftar jabatan",
  "manage-shifts": "Pengelolaan jadwal shift",
  "record-attendance": "Pencatatan kehadiran",
  "request-leave": "Pencatatan pengajuan cuti",
  "review-leave": "Tinjau pengajuan cuti",
  "issue-bill": "Penerbitan tagihan",
  journal: "Jurnal mengajar",
  ledger: "Buku besar",
  "manage-assignments": "Pengelolaan tugas",
  "manage-catalog": "Pengelolaan katalog",
  "manage-categories": "Pengelolaan kategori",
  "manage-circulation": "Pengelolaan sirkulasi",
  "manage-content": "Pengelolaan materi",
  "manage-courses": "Pengelolaan kursus",
  "manage-digital-assets": "Pengelolaan koleksi digital",
  "manage-exams": "Pengelolaan ujian",
  "manage-enrollments": "Pengelolaan peserta kursus",
  "manage-halaqah": "Pengelolaan halaqah",
  "manage-lock": "Pengaturan penguncian periode",
  "manage-report-card": "Pengelolaan rapor",
  "manage-sessions": "Pengelolaan jadwal",
  "manage-targets": "Pengelolaan target",
  "manage-templates": "Pengelolaan templat",
  "material-comments": "Komentar materi santri",
  "mark-attendance": "Pencatatan kehadiran",
  messages: "Pesan",
  "moderate-peer-review": "Moderasi penilaian antar-santri",
  monitor: "Pemantauan ujian",
  "own-ticket": "Tiket milik sendiri",
  packages: "Paket soal",
  parent: "Portal wali santri",
  "participant-results": "Hasil peserta ujian",
  "payment-proof": "Bukti pembayaran",
  "peer-review": "Penilaian antar-santri",
  "permit-identifiers": "NIS santri pada perizinan",
  permits: "Perizinan",
  "private-learning-notes": "Catatan belajar pribadi",
  "process-permit": "Pemrosesan perizinan",
  "publish-announcement": "Penerbitan pengumuman",
  questions: "Bank soal",
  quran: "Al-Qur’an",
  "record-audit": "Pencatatan audit fasilitas",
  "record-discipline": "Pencatatan kedisiplinan",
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
  "student-identifiers": "Identitas dan biodata santri",
  "student-roster": "Daftar santri",
  "question-explanation": "Pembahasan soal",
  "student-submission-feedback": "Umpan balik tugas santri",
  visits: "Kunjungan UKS",
  medicines: "Inventaris obat",
  "daily-stats": "Statistik harian UKS",
  "create-visit": "Pencatatan kunjungan UKS",
  "manage-records": "Pengelolaan profil medis",
  "manage-medicines": "Pengelolaan inventaris obat",
  "adjust-stock": "Pencatatan mutasi stok",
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
  "tenant-recipient-directory": "Daftar penerima tenant",
  "ticket-roster": "Daftar tiket tenant",
  "track-progress": "Pemantauan kemajuan belajar",
  "transition-ticket": "Perubahan status tiket",
  "update-message-status": "Perubahan status pesan",
  "video-library": "Pustaka video",
  "write-assessment": "Pencatatan penilaian",
  "write-journal": "Pencatatan jurnal mengajar",
  "write-schedule": "Pengelolaan jadwal",
};

function humanizePermissionName(value: string): string {
  return PERMISSION_NAME_LABEL[value] || value.split("-").map((part) =>
    part ? part[0].toLocaleUpperCase("id-ID") + part.slice(1) : part,
  ).join(" ");
}

function humanizeModulePermissionName(moduleId: string, value: string): string {
  if (moduleId === "healthcare" && value === "records") return "Profil medis santri";
  return humanizePermissionName(value);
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
  const byModule = new Map<string, RolePermissionId[]>();
  for (const permissionId of getUserOverridableRolePermissionIds(role)) {
    const [moduleId] = permissionId.split(".");
    const group = byModule.get(moduleId) || [];
    group.push(permissionId);
    byModule.set(moduleId, group);
  }

  const moduleNames = new Map(ALL_MODULE_LIST.map((item) => [item.id, item.name]));
  const groups = [...byModule.entries()].sort(([left], [right]) => left.localeCompare(right));

  if (groups.length === 0) return null;

  const permissionState = { ...modulePermissions, ...overrides };
  const renderChildPermission = (permissionId: RolePermissionId, moduleEnabled: boolean, actorCanManage: boolean) => {
    const [moduleId, kind, name] = permissionId.split(".");
    const hasOverride = Object.prototype.hasOwnProperty.call(overrides, permissionId);
    const allowedByRole = isRolePermissionAllowed(role, permissionId);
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
        Buka setiap modul untuk mengatur akses akun ke tab, tindakan, dan kelompok data. Pengguna dengan peran yang sama dapat memiliki akses berbeda. Hak akses tetap dibatasi oleh peran dan modul utama; hanya fitur yang sudah didukung pemeriksaan server yang dapat diubah di sini.
      </span>
    </summary>
    <div className="max-h-80 space-y-3 overflow-y-auto border-t border-slate-200 p-3 dark:border-white/10">
      <div className="flex justify-end">
        <button type="button" onClick={() => onChange({})} disabled={disabled}
          className="rounded-md px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white">
          Kembalikan ke bawaan peran
        </button>
      </div>
      {groups.map(([moduleId, permissions]) => {
        const moduleEnabled = isModuleAccessible(role, moduleId as ModuleId, modulePermissions);
        const actorCanManage = actorCanManageModule(actorRole, actorPermissions, moduleId);
        const configuredEnabledCount = permissions.filter((permissionId) => {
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
        return <details key={moduleId} className="group rounded-lg border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-950/60">
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-3 py-2.5 text-xs marker:hidden">
            <span className="min-w-0 flex-1 font-semibold text-slate-800 dark:text-slate-100">{moduleNames.get(moduleId as ModuleId) || moduleId}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300">{enabledCount}/{permissions.length} izin aktif</span>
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
              const childPermissions = childrenByTab.get(tabPermissionId) || [];
              const activeChildCount = childPermissions.filter((permissionId) =>
                isRolePermissionAllowed(role, permissionId, permissionState)).length;
              const canEditTab = isRolePermissionAllowed(role, tabPermissionId)
                && moduleEnabled && actorCanManage && !disabled;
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
                  <span className="text-[10px] font-semibold">{hasOverride ? (tabEnabled ? "Khusus akun" : "Dibatasi akun") : "Ikut bawaan peran"}</span>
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

