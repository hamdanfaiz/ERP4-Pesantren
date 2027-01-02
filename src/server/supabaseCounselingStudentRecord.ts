import { readPostgrestRowsInPages } from "./postgrestPagination";
import { buildCounselingEarlyWarningReport, type CounselingAssessmentPoint } from "../lib/counselingStudentRisk";

type Row = Record<string, any>;
type CaseStatus = { studentId: string; status: string };
export type CounselingStudentRecordAccess = {
  identifiers: boolean;
  academic: boolean;
  attendance: boolean;
  healthGrowth: boolean;
  healthDental: boolean;
  discipline: boolean;
  family: boolean;
  caseStatus: boolean;
};

export class SupabaseCounselingStudentRecordError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = "SupabaseCounselingStudentRecordError"; }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const activeStatus = (value: unknown) => !["archived", "alumni", "graduated", "inactive", "nonaktif", "dikeluarkan", "disabled"].includes(String(value || "").trim().toLowerCase());

function config() {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) throw new SupabaseCounselingStudentRecordError(503, "Data pendampingan belum dapat dimuat.");
  return { url, key };
}

async function request(path: string) {
  const { url, key } = config();
  const headers = new Headers({ Accept: "application/json", apikey: key });
  if (key.startsWith("sb_secret_")) headers.delete("Authorization");
  else headers.set("Authorization", `Bearer ${key}`);
  const response = await fetch(url + path, { headers, cache: "no-store", signal: AbortSignal.timeout(20000) });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const code = String(body?.code || "");
    if (code === "42501" || response.status === 403) throw new SupabaseCounselingStudentRecordError(403, "Akses sumber data ditolak.");
    if (response.status === 404 || code === "PGRST116") throw new SupabaseCounselingStudentRecordError(404, "Data santri tidak ditemukan pada pesantren aktif.");
    throw new SupabaseCounselingStudentRecordError(503, "Sumber data belum dapat dibaca secara lengkap.");
  }
  if (!Array.isArray(body)) throw new SupabaseCounselingStudentRecordError(503, "Bentuk data sumber tidak dapat diverifikasi.");
  return body as Row[];
}

async function boundedRows(path: string, maxRows: number, label: string) {
  return readPostgrestRowsInPages<Row>({
    request,
    path,
    maxRows,
    onIncomplete: () => new SupabaseCounselingStudentRecordError(503, `Data ${label} melewati batas laporan; persempit periode lalu coba lagi.`),
  });
}

function query(table: string, values: Record<string, string>) {
  return `/rest/v1/${table}?${new URLSearchParams(values).toString()}`;
}

function cutoff(days: number, now: Date) {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function dateOf(row: Row, ...keys: string[]) {
  for (const key of keys) if (typeof row[key] === "string" && row[key]) return String(row[key]).slice(0, 10);
  return "";
}

function safeText(value: unknown, fallback = "", max = 160) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : fallback;
}

function assessmentPoints(rows: Row[]): CounselingAssessmentPoint[] {
  const result: CounselingAssessmentPoint[] = [];
  for (const row of rows) {
    const data = row.record_data && typeof row.record_data === "object" && !Array.isArray(row.record_data) ? row.record_data : {};
    const score = Number(data.score);
    const subject = safeText(data.subject, "Mata pelajaran");
    const assessmentType = safeText(data.assessmentType, "Penilaian");
    if (!Number.isFinite(score) || score < 0 || score > 100) continue;
    result.push({
      subjectKey: safeText(data.subjectReferenceId, subject), subjectLabel: subject,
      assessmentKey: safeText(data.assessmentTypeReferenceId, assessmentType), score,
      recordedAt: safeText(row.updated_at || row.created_at),
    });
  }
  return result;
}

async function readStudent(tenantId: string, studentId: string) {
  if (!UUID.test(tenantId) || !UUID.test(studentId)) throw new SupabaseCounselingStudentRecordError(400, "Identitas santri tidak valid.");
  const rows = await request(query("students", {
    select: "id,name,nis,grade,class_id,room_id,status", tenant_id: `eq.${tenantId}`, id: `eq.${studentId}`, limit: "2",
  }));
  const student = rows[0];
  if (!student || !activeStatus(student.status)) throw new SupabaseCounselingStudentRecordError(404, "Santri aktif tidak ditemukan pada pesantren ini.");
  return student;
}

export async function listSupabaseCounselingStudentDirectory(tenantId: string, includeIdentifiers: boolean) {
  if (!UUID.test(tenantId)) throw new SupabaseCounselingStudentRecordError(403, "Tenant aktif tidak valid.");
  const rows = await boundedRows(query("students", {
    select: includeIdentifiers ? "id,name,nis,grade,status" : "id,name,grade,status",
    tenant_id: `eq.${tenantId}`, order: "name.asc,id.asc",
  }), 5000, "roster santri");
  return rows.filter((row) => activeStatus(row.status)).map((row) => ({
    id: String(row.id), name: safeText(row.name, "Santri"), grade: safeText(row.grade, "Belum dikelompokkan"),
    ...(includeIdentifiers ? { nis: safeText(row.nis) } : {}),
  }));
}

export async function getSupabaseCounselingStudentRecord(input: {
  tenantId: string; studentId: string; access: CounselingStudentRecordAccess; counselingStatuses: CaseStatus[]; now?: Date;
}) {
  const { tenantId, studentId, access } = input;
  const now = input.now || new Date();
  const student = await readStudent(tenantId, studentId);
  const thirtyDaysAgo = cutoff(30, now);
  const queries: Array<Promise<any>> = [
    access.academic ? boundedRows(query("academic_records", {
      select: "id,record_data,created_at,updated_at", tenant_id: `eq.${tenantId}`, student_id: `eq.${studentId}`,
      kind: "eq.assessment", order: "updated_at.desc,id.asc",
    }), 200, "nilai akademik") : Promise.resolve([]),
    access.attendance ? boundedRows(query("academic_class_attendance", {
      select: "id,attendance_date", tenant_id: `eq.${tenantId}`, attendance_date: `gte.${thirtyDaysAgo}`,
      order: "attendance_date.desc,id.asc",
    }), 2000, "sesi absensi") : Promise.resolve([]),
    access.healthGrowth ? boundedRows(query("healthcare_growth_assessments", {
      select: "measured_on,height_cm,weight_kg,bmi", tenant_id: `eq.${tenantId}`, student_id: `eq.${studentId}`,
      order: "measured_on.desc,id.desc",
    }), 100, "pengukuran pertumbuhan") : Promise.resolve([]),
    access.healthDental ? boundedRows(query("healthcare_dental_assessments", {
      select: "examined_on,oral_status,brushing_status", tenant_id: `eq.${tenantId}`, student_id: `eq.${studentId}`,
      order: "examined_on.desc,id.desc",
    }), 100, "pemeriksaan kesehatan gigi") : Promise.resolve([]),
    access.discipline ? boundedRows(query("boarding_discipline_incidents", {
      select: "points,incident_date", tenant_id: `eq.${tenantId}`, student_id: `eq.${studentId}`,
      incident_date: `gte.${thirtyDaysAgo}`, order: "incident_date.desc,id.asc",
    }), 500, "ringkasan kedisiplinan") : Promise.resolve([]),
    access.family ? boundedRows(query("guardian_students", {
      select: "relationship", tenant_id: `eq.${tenantId}`, student_id: `eq.${studentId}`, order: "relationship.asc,guardian_id.asc",
    }), 30, "relasi wali") : Promise.resolve([]),
  ];
  const [academic, attendanceSessions, growth, dental, discipline, family] = await Promise.all(queries);
  let attendance: Array<{ status: string; date: string }> = [];
  if (access.attendance && attendanceSessions.length) {
    const sessionIds = attendanceSessions.map((row: Row) => String(row.id)).filter((id: string) => UUID.test(id));
    const dateBySession = new Map<string, string>(attendanceSessions.map((row: Row) => [String(row.id), dateOf(row, "attendance_date")]));
    for (let start = 0; start < sessionIds.length; start += 80) {
      const chunk = sessionIds.slice(start, start + 80);
      const marks = await boundedRows(query("academic_class_attendance_marks", {
        select: "session_id,status", tenant_id: `eq.${tenantId}`, student_id: `eq.${studentId}`,
        session_id: `in.(${chunk.join(",")})`, order: "session_id.asc",
      }), 500, "absensi santri");
      attendance.push(...marks.flatMap((row: Row) => {
        const date = dateBySession.get(String(row.session_id));
        return date && ["Hadir", "Sakit", "Izin", "Alfa", "Terlambat"].includes(String(row.status))
          ? [{ status: String(row.status), date }] : [];
      }));
    }
  }
  const cases = access.caseStatus ? input.counselingStatuses.filter((row) => row.studentId === studentId) : [];
  const statusCounts: Record<string, number> = {};
  for (const row of cases) statusCounts[row.status] = (statusCounts[row.status] || 0) + 1;
  return {
    student: {
      id: String(student.id), name: safeText(student.name, "Santri"), grade: safeText(student.grade),
      ...(access.identifiers ? { nis: safeText(student.nis) } : {}),
    },
    sources: {
      academic: access.academic ? { state: "available", count: academic.length, limited: academic.length >= 200,
        records: academic.map((row: Row) => {
          const data = row.record_data && typeof row.record_data === "object" && !Array.isArray(row.record_data) ? row.record_data : {};
          return { date: dateOf(row, "updated_at", "created_at"), subject: safeText(data.subject, "Mata pelajaran"),
            assessmentType: safeText(data.assessmentType, "Penilaian"), score: Number.isFinite(Number(data.score)) ? Number(data.score) : null };
        }) } : { state: "restricted" },
      attendance: access.attendance ? { state: "available", periodDays: 30, counts: Object.fromEntries(["Hadir", "Terlambat", "Sakit", "Izin", "Alfa"].map((status) => [status, attendance.filter((row) => row.status === status).length])) } : { state: "restricted" },
      growth: access.healthGrowth ? { state: "available", records: growth.map((row: Row) => ({ date: dateOf(row, "measured_on"), heightCm: Number(row.height_cm), weightKg: Number(row.weight_kg), bmi: Number(row.bmi) })) } : { state: "restricted" },
      dental: access.healthDental ? { state: "available", records: dental.map((row: Row) => ({ date: dateOf(row, "examined_on"), oralStatus: String(row.oral_status), brushingStatus: String(row.brushing_status) })) } : { state: "restricted" },
      discipline: access.discipline ? { state: "available", periodDays: 30, count: discipline.length, points: discipline.reduce((sum: number, row: Row) => sum + Math.max(0, Number(row.points) || 0), 0) } : { state: "restricted" },
      family: access.family ? { state: "available", guardianCount: family.length, relationships: family.map((row: Row) => safeText(row.relationship, "Wali", 80)) } : { state: "restricted" },
      counseling: access.caseStatus ? { state: "available", activeFollowUps: cases.filter((row) => ["open", "in_progress", "monitoring", "referred"].includes(row.status)).length, statusCounts } : { state: "restricted" },
    },
    privacy: "Ringkasan ini tidak menampilkan catatan sesi, diagnosis, isi lampiran, atau nomor kontak wali.",
  };
}

export async function getSupabaseCounselingEarlyWarningReport(tenantId: string, counselingStatuses: CaseStatus[], now = new Date()) {
  if (!UUID.test(tenantId)) throw new SupabaseCounselingStudentRecordError(403, "Tenant aktif tidak valid.");
  const thirtyDaysAgo = cutoff(30, now);
  const yearAgo = cutoff(365, now);
  const [students, assessmentRows, sessions, disciplineRows] = await Promise.all([
    boundedRows(query("students", { select: "id,name,grade,status", tenant_id: `eq.${tenantId}`, order: "id.asc" }), 5000, "roster deteksi dini"),
    boundedRows(query("academic_records", { select: "id,student_id,record_data,created_at,updated_at", tenant_id: `eq.${tenantId}`,
      kind: "eq.assessment", created_at: `gte.${yearAgo}`, order: "created_at.desc,id.asc" }), 30000, "nilai untuk deteksi dini"),
    boundedRows(query("academic_class_attendance", { select: "id,attendance_date", tenant_id: `eq.${tenantId}`,
      attendance_date: `gte.${thirtyDaysAgo}`, order: "attendance_date.desc,id.asc" }), 2000, "sesi absensi untuk deteksi dini"),
    boundedRows(query("boarding_discipline_incidents", { select: "id,student_id,points,incident_date", tenant_id: `eq.${tenantId}`,
      incident_date: `gte.${thirtyDaysAgo}`, order: "incident_date.desc,id.asc" }), 20000, "catatan kedisiplinan deteksi dini"),
  ]);
  const activeStudents = students.filter((row) => activeStatus(row.status));
  const attendanceByStudent = new Map<string, Array<{ status: string; date: string }>>();
  const sessionIds = sessions.map((row) => String(row.id)).filter((id) => UUID.test(id));
  for (let start = 0; start < sessionIds.length; start += 80) {
    const chunk = sessionIds.slice(start, start + 80);
    const marks = await boundedRows(query("academic_class_attendance_marks", {
      select: "session_id,student_id,status", tenant_id: `eq.${tenantId}`, session_id: `in.(${chunk.join(",")})`,
      order: "student_id.asc,session_id.asc",
    }), 20000, "tanda absensi deteksi dini");
    const dateById = new Map(sessions.map((row) => [String(row.id), dateOf(row, "attendance_date")]));
    for (const row of marks) {
      const date = dateById.get(String(row.session_id));
      const studentId = String(row.student_id || "");
      if (!date || !UUID.test(studentId)) continue;
      const list = attendanceByStudent.get(studentId) || [];
      list.push({ status: String(row.status || ""), date });
      attendanceByStudent.set(studentId, list);
    }
  }
  const assessmentsByStudent = new Map<string, CounselingAssessmentPoint[]>();
  for (const row of assessmentRows) {
    const id = String(row.student_id || "");
    if (!UUID.test(id)) continue;
    const list = assessmentsByStudent.get(id) || [];
    list.push(...assessmentPoints([row]));
    assessmentsByStudent.set(id, list);
  }
  const disciplineByStudent = new Map<string, Array<{ points: number; date: string }>>();
  for (const row of disciplineRows) {
    const id = String(row.student_id || "");
    if (!UUID.test(id)) continue;
    const list = disciplineByStudent.get(id) || [];
    list.push({ points: Number(row.points) || 0, date: dateOf(row, "incident_date") });
    disciplineByStudent.set(id, list);
  }
  const activeStatuses = counselingStatuses.filter((row) => ["open", "in_progress", "monitoring", "referred"].includes(row.status));
  const followUps = new Set(activeStatuses.map((row) => row.studentId));
  const report = buildCounselingEarlyWarningReport({
    students: activeStudents.map((row) => ({ id: String(row.id), name: safeText(row.name, "Santri"), grade: safeText(row.grade) })),
    assessments: assessmentsByStudent, attendance: attendanceByStudent, discipline: disciplineByStudent,
    activeCounselingFollowUps: followUps,
  });
  return { ...report, generatedAt: now.toISOString(), period: { academicDays: 365, attendanceAndDisciplineDays: 30 },
    notice: "Indikator ini hanya membantu peninjauan konselor; bukan diagnosis atau keputusan otomatis. Baris hanya berisi indikator minimum, tanpa isi catatan konseling." };
}
