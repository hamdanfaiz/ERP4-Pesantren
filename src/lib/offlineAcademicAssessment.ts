import type { AuthUser } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { scheduleAccessFingerprint } from "./offlineAcademicSchedule";
import { readOfflineReference, writeOfflineReference } from "./offlineOutbox";
import { calculateDiniyahScore } from "./diniyahScoring";

type User = Pick<AuthUser, "uid" | "tenantId" | "role" | "unitId" | "organizationUnitId" | "modulePermissions">;
type Choice = { id: string; name: string; organizationUnitId: string | null };
type Student = Choice & { className: string };
type Rule = { id: string; subjectId: string; curriculumId: string; curriculumName: string; version: number; threshold: number;
  organizationUnitId: string; weights: { knowledge: number; practice: number; attitude: number } };
export type OfflineAssessment = { access: string; savedAt: number; partial: boolean; unitsEnabled: boolean; threshold: number;
  students: Student[]; teachers: Choice[]; subjects: Choice[]; types: Choice[]; rules: Rule[] };
const TTL = 4 * 60 * 60 * 1000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function canQueueAssessment(user: User) {
  return ["Admin", "SuperAdmin", "Ustadz"].includes(user.role)
    && ["academic.tab.assessment", "academic.field.student-roster", "academic.action.write-assessment"]
      .every(p => isRolePermissionAllowed(user.role, p, user.modulePermissions));
}
function choices(rows: unknown[], limit: number): Choice[] {
  return rows.slice(0, limit).flatMap(v => {
    if (!v || typeof v !== "object") return [];
    const r = v as Record<string, unknown>;
    if (typeof r.id !== "string" || !uuid.test(r.id) || typeof r.name !== "string" || !r.name.trim()) return [];
    const unit = typeof r.organizationUnitId === "string" && uuid.test(r.organizationUnitId) ? r.organizationUnitId : null;
    return [{ id: r.id, name: r.name.slice(0, 180), organizationUnitId: unit }];
  });
}
function students(rows: unknown[]): Student[] {
  const base = choices(rows, 500);
  const classes = new Map(rows.slice(0, 500).filter(v => v && typeof v === "object").map(v => {
    const r = v as Record<string, unknown>;
    return [r.id, typeof r.className === "string" ? r.className.slice(0, 100) : ""] as const;
  }));
  return base.filter(s => classes.get(s.id)).map(s => ({ ...s, className: classes.get(s.id)! }));
}
function rules(rows: unknown[]): Rule[] {
  const valid = rows.slice(0, 500).flatMap(v => {
    if (!v || typeof v !== "object") return [];
    const r = v as Rule;
    if (!uuid.test(String(r.id)) || !uuid.test(String(r.subjectId)) || !uuid.test(String(r.curriculumId)) || !Number.isInteger(r.version)
      || !Number.isFinite(r.threshold) || r.threshold < 0 || r.threshold > 100 || !r.weights) return [];
    try { calculateDiniyahScore(r.weights, { knowledge: 0, practice: 0, attitude: 0 }); } catch { return []; }
    return [{ id: r.id, subjectId: r.subjectId, curriculumId: r.curriculumId, curriculumName: String(r.curriculumName || "").slice(0, 180),
      organizationUnitId: uuid.test(String(r.organizationUnitId)) ? r.organizationUnitId : "",
      version: r.version, threshold: r.threshold, weights: { knowledge: Number(r.weights.knowledge),
        practice: Number(r.weights.practice), attitude: Number(r.weights.attitude) } }];
  });
  const latest = new Map<string, Rule>();
  for (const rule of valid) {
    const key = rule.subjectId + ":" + rule.curriculumId;
    if (!latest.has(key) || latest.get(key)!.version < rule.version) latest.set(key, rule);
  }
  return [...latest.values()];
}
export async function saveOfflineAssessment(user: User, data: { unitsEnabled: boolean; threshold: number; students: unknown[];
  teachers: unknown[]; subjects: unknown[]; types: unknown[]; rules: unknown[]; partial: boolean }) {
  if (!canQueueAssessment(user) || !Number.isFinite(data.threshold) || data.threshold < 0 || data.threshold > 100) return;
  const ref: OfflineAssessment = { access: scheduleAccessFingerprint(user), savedAt: Date.now(),
    unitsEnabled: data.unitsEnabled, threshold: data.threshold, partial: data.partial || data.students.length > 500 || data.rules.length > 500,
    students: students(data.students), teachers: choices(data.teachers, 500), subjects: choices(data.subjects, 500),
    types: choices(data.types, 500), rules: rules(data.rules) };
  await writeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, "academic-assessment", ref);
}
export async function loadOfflineAssessment(user: User): Promise<OfflineAssessment | null> {
  if (!canQueueAssessment(user)) return null;
  const ref = await readOfflineReference<OfflineAssessment>({ tenantId: user.tenantId, actorId: user.uid }, "academic-assessment");
  if (!ref || ref.access !== scheduleAccessFingerprint(user) || !Number.isFinite(ref.savedAt)
    || ref.savedAt > Date.now() || Date.now() - ref.savedAt >= TTL || !Number.isFinite(ref.threshold) || ref.threshold < 0 || ref.threshold > 100
    || ![ref.students, ref.teachers, ref.subjects, ref.types, ref.rules].every(Array.isArray)) return null;
  return { ...ref, students: students(ref.students), teachers: choices(ref.teachers, 500),
    subjects: choices(ref.subjects, 500), types: choices(ref.types, 500), rules: rules(ref.rules) };
}
