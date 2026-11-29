import React from "react";
import { ShieldCheck } from "lucide-react";
import {
  getUserOverridableRolePermissionIds,
  isModuleAccessible,
  isRolePermissionAllowed,
  type RolePermissionId,
  type UserRole,
} from "../rbac";
import { ALL_MODULE_LIST } from "../services/systemSettingsService";
import type { ModuleId } from "../types";

const PERMISSION_KIND_LABEL: Record<string, string> = {
  tab: "Tab",
  action: "Tindakan",
  field: "Data",
};

const PERMISSION_NAME_LABEL: Record<string, string> = {
  "acknowledge-announcement": "Konfirmasi pengumuman",
  "admin-recipient-directory": "Daftar penerima untuk petugas",
  "admin-summary": "Ringkasan administrasi",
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
  categories: "Kategori",
  circulation: "Peminjaman dan pengembalian",
  "circulation-roster": "Daftar sirkulasi",
  "comment-material": "Komentar materi",
  "comment-student": "Catatan santri",
  "conflict-resolver": "Penyelesaian bentrok jadwal",
  courses: "Kursus",
  "create-facility-ticket": "Pelaporan fasilitas",
  "create-ticket": "Tiket bantuan",
  curricula: "Kurikulum",
  dashboard: "Ringkasan",
  discipline: "Kedisiplinan",
  digital: "Koleksi digital",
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
    const moduleId = permissionId.split(".")[0];
    const group = byModule.get(moduleId) || [];
    group.push(permissionId);
    byModule.set(moduleId, group);
  }

  const moduleNames = new Map(ALL_MODULE_LIST.map((item) => [item.id, item.name]));
  const groups = [...byModule.entries()].sort(([left], [right]) => left.localeCompare(right));

  if (groups.length === 0) return null;

  return <details open className="rounded-xl border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/[0.03]">
    <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-slate-800 marker:hidden dark:text-slate-100">
      <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-600" />Rincian hak akses: tab, tindakan, dan data</span>
      <span className="mt-1 block pl-6 text-xs font-normal leading-5 text-slate-500 dark:text-slate-400">
        Atur akses per fitur untuk akun ini. Modul yang tidak tercantum mengikuti bawaan peran; pilihan di sini tidak dapat melampaui peran atau akses modul.
      </span>
    </summary>
    <div className="max-h-80 space-y-3 overflow-y-auto border-t border-slate-200 p-3 dark:border-white/10">
      <div className="flex justify-end">
        <button type="button" onClick={() => onChange({})} disabled={disabled}
          className="rounded-md px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white">
          Kembalikan ke bawaan peran
        </button>
      </div>
      {groups.map(([moduleId, permissionIds]) => {
        const moduleEnabled = isModuleAccessible(role, moduleId as ModuleId, modulePermissions);
        const actorCanManage = actorCanManageModule(actorRole, actorPermissions, moduleId);
        return <fieldset key={moduleId} disabled={disabled || !moduleEnabled || !actorCanManage}
          className="rounded-lg border border-slate-200 bg-white p-3 disabled:opacity-55 dark:border-white/10 dark:bg-slate-950/60">
          <legend className="px-1 text-xs font-semibold text-slate-700 dark:text-slate-200">{moduleNames.get(moduleId as ModuleId) || moduleId}</legend>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {permissionIds.map((permissionId) => {
              const [, kind, name] = permissionId.split(".");
              const hasOverride = Object.prototype.hasOwnProperty.call(overrides, permissionId);
              const allowedByRole = isRolePermissionAllowed(role, permissionId);
              const enabled = hasOverride ? overrides[permissionId] === true : allowedByRole;
              return <label key={permissionId}
                className={`flex min-h-9 items-center gap-2 rounded-lg border px-2 py-1.5 text-xs transition-colors ${enabled ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-100" : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100"} ${allowedByRole && moduleEnabled && actorCanManage ? "cursor-pointer" : "cursor-not-allowed"}`}>
                <input type="checkbox" checked={enabled} disabled={!allowedByRole || !moduleEnabled || !actorCanManage || disabled}
                  onChange={(event) => {
                    const next = { ...overrides };
                    next[permissionId] = event.target.checked;
                    onChange(next);
                  }}
                  aria-label={`${enabled ? "Berikan akses" : "Batasi akses"} ${PERMISSION_KIND_LABEL[kind] || kind}: ${humanizePermissionName(name)}`} />
                <span className="min-w-0 flex-1"><span className="font-semibold">{PERMISSION_KIND_LABEL[kind] || kind}</span> · {humanizePermissionName(name)}</span>
                <span className={`shrink-0 text-[10px] font-semibold ${enabled ? "text-emerald-800 dark:text-emerald-200" : "text-amber-800 dark:text-amber-200"}`}>
                  {hasOverride ? (enabled ? "Khusus akun" : "Dibatasi") : "Bawaan peran"}
                </span>
              </label>;
            })}
          </div>
        </fieldset>;
      })}
    </div>
  </details>;
}
