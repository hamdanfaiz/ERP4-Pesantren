import {
  counselingAssessmentPayloadFingerprint,
  decryptBoardingCounselingAssessmentAnswers,
  encryptBoardingCounselingAssessmentAnswers,
} from "./supabaseBoardingCounseling";
import { hasUnconfiguredPmbChoices } from "../lib/counselingAssessmentTemplates";
import { SupabaseOnboardingError } from "./supabaseOnboarding";

type Actor = { uid: string; tenantId: string; role: string };
type AssessmentType = "akpd" | "learning_style" | "interest_talent" | "sociometry" | "service_evaluation";
type AssessmentDomain = "personal" | "social" | "learning" | "career";
export type CounselingAssessmentOption = { id: string; label: string; score?: number; outcomeCode?: string };
export type CounselingAssessmentQuestion = { id: string; prompt: string; domain: AssessmentDomain; options: CounselingAssessmentOption[] };
export type CounselingAssessmentForm = {
  id: string; code: string; title: string; assessmentType: AssessmentType; description: string;
  questions: CounselingAssessmentQuestion[]; status: "draft" | "published" | "closed";
  createdAt: string; publishedAt: string | null; counselorCount: number; assignmentCount: number; submittedCount: number;
};
export type CounselingAssessmentAssignment = {
  id: string; formId: string; formCode: string; formTitle: string; assessmentType: AssessmentType;
  description: string; questions: CounselingAssessmentQuestion[]; formStatus: "draft" | "published" | "closed";
  studentId: string | null; studentName: string | null; studentGrade: string | null; studentClassId: string | null;
  studentRoomId: string | null; status: "assigned" | "submitted" | "cancelled"; dueOn: string | null;
  assignedAt: string; submittedAt: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TYPES = new Set<AssessmentType>(["akpd", "learning_style", "interest_talent", "sociometry", "service_evaluation"]);
const DOMAINS = new Set<AssessmentDomain>(["personal", "social", "learning", "career"]);
const ROLE_TO_DB: Record<string, string> = { Admin: "admin", SuperAdmin: "super_admin", Ustadz: "ustadz", Santri: "santri" };
const MIN_REPORT_COHORT = 5;
const MAX_REPORT_ROWS = 5000;

export class SupabaseCounselingAssessmentError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.name = "SupabaseCounselingAssessmentError"; this.status = status; }
}

function requiredUuid(value: unknown, label: string) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!UUID.test(normalized)) throw new SupabaseCounselingAssessmentError(400, `${label} tidak valid.`);
  return normalized;
}

function config() {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) throw new SupabaseCounselingAssessmentError(503, "Layanan asesmen belum dapat digunakan.");
  return { url, key };
}

async function request(path: string, init: RequestInit = {}) {
  const { url, key } = config();
  const headers = new Headers(init.headers || {});
  headers.set("apikey", key);
  if (key.startsWith("sb_secret_")) headers.delete("Authorization");
  else headers.set("Authorization", `Bearer ${key}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(url + path, { ...init, headers, cache: "no-store" });
  const raw = await response.text();
  let body: any = null;
  if (raw) { try { body = JSON.parse(raw); } catch { body = null; } }
  if (!response.ok) {
    const code = String(body?.code || "");
    if (["23505", "23503", "23514"].includes(code) || response.status === 409) {
      throw new SupabaseCounselingAssessmentError(409, "Data asesmen bertentangan dengan formulir, roster, atau permintaan yang sudah tersimpan.");
    }
    if (code === "P0002" || response.status === 404) throw new SupabaseCounselingAssessmentError(404, "Data asesmen tidak ditemukan.");
    if (code === "42501" || response.status === 403) throw new SupabaseCounselingAssessmentError(403, "Akses asesmen ditolak oleh izin atau batas tenant.");
    if (["22023", "22P02"].includes(code) || response.status === 400) throw new SupabaseCounselingAssessmentError(400, "Data asesmen tidak valid.");
    throw new SupabaseCounselingAssessmentError(503, "Layanan asesmen belum dapat diproses.");
  }
  return body;
}

async function rpc(name: string, input: Record<string, unknown>) {
  return request(`/rest/v1/rpc/${name}`, { method: "POST", body: JSON.stringify(input) });
}

function rows<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : value && typeof value === "object" ? [value as T] : [];
}

function dbActor(actor: Actor) {
  const tenantId = requiredUuid(actor.tenantId, "Tenant");
  const actorId = requiredUuid(actor.uid, "Akun");
  const expectedRole = ROLE_TO_DB[actor.role];
  if (!expectedRole) throw new SupabaseCounselingAssessmentError(403, "Peran akun tidak dapat mengakses asesmen.");
  return { p_tenant_id: tenantId, p_actor_user_id: actorId, p_expected_role: expectedRole };
}

function normalizeQuestions(value: unknown, includeScoring = true): CounselingAssessmentQuestion[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 80) {
    throw new SupabaseCounselingAssessmentError(400, "Formulir harus memiliki 1 sampai 80 pertanyaan.");
  }
  const questionIds = new Set<string>();
  return value.map((item: any) => {
    const id = typeof item?.id === "string" ? item.id.trim() : "";
    const prompt = typeof item?.prompt === "string" ? item.prompt.trim() : "";
    const domain = item?.domain as AssessmentDomain;
    if (!/^[a-zA-Z0-9_-]{1,48}$/.test(id) || questionIds.has(id) || prompt.length < 3 || prompt.length > 500 || !DOMAINS.has(domain)) {
      throw new SupabaseCounselingAssessmentError(400, "Ada pertanyaan asesmen yang tidak valid atau memiliki ID ganda.");
    }
    questionIds.add(id);
    if (!Array.isArray(item.options) || item.options.length < 2 || item.options.length > 8) {
      throw new SupabaseCounselingAssessmentError(400, "Setiap pertanyaan memerlukan 2 sampai 8 pilihan jawaban.");
    }
    const optionIds = new Set<string>();
    const options = item.options.map((option: any) => {
      const optionId = typeof option?.id === "string" ? option.id.trim() : "";
      const label = typeof option?.label === "string" ? option.label.trim() : "";
      const score = Number(option?.score);
      const outcomeCode = option?.outcomeCode === undefined ? undefined : String(option.outcomeCode).trim();
      if (!/^[a-zA-Z0-9_-]{1,48}$/.test(optionId) || optionIds.has(optionId) || !label || label.length > 160
        || !Number.isInteger(score) || score < -20 || score > 20
        || (outcomeCode !== undefined && !/^[a-zA-Z0-9_-]{1,48}$/.test(outcomeCode))) {
        throw new SupabaseCounselingAssessmentError(400, "Pilihan jawaban asesmen tidak valid atau memiliki ID ganda.");
      }
      optionIds.add(optionId);
      return { id: optionId, label, ...(includeScoring ? { score, ...(outcomeCode ? { outcomeCode } : {}) } : {}) };
    });
    return { id, prompt, domain, options };
  });
}

function mapForm(row: any): CounselingAssessmentForm {
  return {
    id: String(row.form_id), code: String(row.form_code || ""), title: String(row.form_title || ""),
    assessmentType: row.assessment_type as AssessmentType, description: String(row.description || ""),
    questions: normalizeQuestions(row.questions), status: row.form_status as CounselingAssessmentForm["status"],
    createdAt: String(row.created_at || ""), publishedAt: row.published_at ? String(row.published_at) : null,
    counselorCount: Number(row.assigned_counselor_count) || 0, assignmentCount: Number(row.assignment_count) || 0,
    submittedCount: Number(row.submitted_count) || 0,
  };
}

function mapAssignment(row: any, includeScoring: boolean): CounselingAssessmentAssignment {
  return {
    id: String(row.assignment_id), formId: String(row.form_id), formCode: String(row.form_code || ""),
    formTitle: String(row.form_title || ""), assessmentType: row.assessment_type as AssessmentType,
    description: String(row.description || ""), questions: normalizeQuestions(row.questions, includeScoring),
    formStatus: row.form_status as CounselingAssessmentAssignment["formStatus"],
    studentId: row.student_id ? String(row.student_id) : null, studentName: row.student_name ? String(row.student_name) : null,
    studentGrade: row.student_grade ? String(row.student_grade) : null,
    studentClassId: row.student_class_id ? String(row.student_class_id) : null,
    studentRoomId: row.student_room_id ? String(row.student_room_id) : null,
    status: row.assignment_status as CounselingAssessmentAssignment["status"],
    dueOn: row.due_on ? String(row.due_on) : null, assignedAt: String(row.assigned_at || ""),
    submittedAt: row.submitted_at ? String(row.submitted_at) : null,
  };
}

export async function listSupabaseCounselingAssessmentForms(actor: Actor) {
  const base = dbActor(actor);
  const result = await rpc("list_boarding_counseling_assessment_forms", base);
  return rows<any>(result).map(mapForm);
}

export async function listSupabaseCounselingAssessmentStudents(actor: Actor) {
  const result = await rpc("list_boarding_counseling_assessment_students", dbActor(actor));
  return rows<any>(result).map((row) => ({
    id: String(row.student_id), name: String(row.student_name || ""), grade: String(row.student_grade || ""),
    classId: String(row.student_class_id || ""), roomId: String(row.student_room_id || ""),
  }));
}

export async function listSupabaseCounselingAssessmentCounselors(actor: Actor) {
  const result = await rpc("list_boarding_counseling_assessment_counselor_candidates", dbActor(actor));
  return rows<any>(result).map((row) => ({ userId: String(row.counselor_user_id), name: String(row.counselor_name || "") }));
}

export async function listSupabaseCounselingAssessmentAssignments(actor: Actor) {
  const result = await rpc("list_boarding_counseling_assessment_assignments", dbActor(actor));
  // Hide answer scores and outcome keys from the respondent so the assessment
  // choices cannot reveal the scoring rubric before submission.
  return rows<any>(result).map((row) => mapAssignment(row, actor.role !== "Santri"));
}

export async function createSupabaseCounselingAssessmentForm(actor: Actor, input: any) {
  const base = dbActor(actor);
  const code = typeof input?.code === "string" ? input.code.trim().toUpperCase() : "";
  const title = typeof input?.title === "string" ? input.title.trim() : "";
  const description = typeof input?.description === "string" ? input.description.trim() : "";
  const assessmentType = input?.assessmentType as AssessmentType;
  const questions = normalizeQuestions(input?.questions);
  const counselorUserIds = Array.isArray(input?.counselorUserIds) ? [...new Set(input.counselorUserIds.map((id: unknown) => requiredUuid(id, "Konselor")))] : [];
  const clientRequestId = requiredUuid(input?.clientRequestId, "ID permintaan");
  if (!/^[A-Z0-9_-]{2,40}$/.test(code) || title.length < 3 || title.length > 160 || description.length > 1200 || !TYPES.has(assessmentType)) {
    throw new SupabaseCounselingAssessmentError(400, "Nama, kode, jenis, atau keterangan formulir tidak valid.");
  }
  if (counselorUserIds.length < 1 || counselorUserIds.length > 50) throw new SupabaseCounselingAssessmentError(400, "Pilih sedikitnya satu konselor yang ditugaskan.");
  const payload = { code, title, assessmentType, description, questions, counselorUserIds };
  const result = await rpc("create_boarding_counseling_assessment_form", {
    ...base, p_code: code, p_title: title, p_assessment_type: assessmentType, p_description: description,
    p_questions: questions, p_counselor_user_ids: counselorUserIds, p_client_request_id: clientRequestId,
    p_payload_fingerprint: counselingAssessmentPayloadFingerprint(payload),
  });
  const item = rows<any>(result)[0];
  if (!item?.formId) throw new SupabaseCounselingAssessmentError(503, "Formulir asesmen belum dapat dikonfirmasi.");
  return { formId: String(item.formId), alreadyApplied: item.alreadyApplied === true };
}

export async function publishSupabaseCounselingAssessmentForm(actor: Actor, formIdValue: unknown, actionValue: unknown) {
  const action = actionValue === "close" ? "close" : actionValue === "publish" ? "publish" : "";
  if (!action) throw new SupabaseCounselingAssessmentError(400, "Tindakan formulir tidak valid.");
  const formId = requiredUuid(formIdValue, "Formulir");
  if (action === "publish") {
    const form = (await listSupabaseCounselingAssessmentForms(actor)).find((candidate) => candidate.id === formId);
    if (!form) throw new SupabaseCounselingAssessmentError(404, "Formulir asesmen tidak ditemukan.");
    if (hasUnconfiguredPmbChoices(form.questions)) {
      throw new SupabaseCounselingAssessmentError(400, "Sesuaikan semua pilihan universitas dan program studi sebelum menerbitkan formulir PMB.");
    }
  }
  const result = await rpc("publish_boarding_counseling_assessment_form", {
    ...dbActor(actor), p_form_id: formId, p_action: action,
  });
  return rows<any>(result)[0] || { success: true };
}

export async function assignSupabaseCounselingAssessment(actor: Actor, input: any) {
  const base = dbActor(actor);
  const formId = requiredUuid(input?.formId, "Formulir");
  const studentId = requiredUuid(input?.studentId, "Santri");
  const dueOn = input?.dueOn === null || input?.dueOn === "" || input?.dueOn === undefined ? null : String(input.dueOn);
  if (dueOn && !/^\d{4}-\d{2}-\d{2}$/.test(dueOn)) throw new SupabaseCounselingAssessmentError(400, "Batas pengisian tidak valid.");
  const clientRequestId = requiredUuid(input?.clientRequestId, "ID permintaan");
  const payload = { formId, studentId, dueOn };
  const result = await rpc("assign_boarding_counseling_assessment", {
    ...base, p_form_id: formId, p_student_id: studentId, p_due_on: dueOn,
    p_client_request_id: clientRequestId, p_payload_fingerprint: counselingAssessmentPayloadFingerprint(payload),
  });
  const item = rows<any>(result)[0];
  if (!item?.assignmentId) throw new SupabaseCounselingAssessmentError(503, "Penugasan asesmen belum dapat dikonfirmasi.");
  return { assignmentId: String(item.assignmentId), alreadyApplied: item.alreadyApplied === true };
}

export async function submitSupabaseCounselingAssessment(actor: Actor, assignmentIdValue: unknown, input: any) {
  const base = dbActor(actor);
  const assignmentId = requiredUuid(assignmentIdValue, "Penugasan");
  if (input?.studentConsent !== true) throw new SupabaseCounselingAssessmentError(400, "Persetujuan untuk mengirim jawaban wajib dicentang.");
  const all = await listSupabaseCounselingAssessmentAssignments(actor);
  const assignment = all.find((item) => item.id === assignmentId && item.status !== "cancelled");
  if (!assignment || (assignment.status === "assigned" && assignment.formStatus !== "published")) {
    throw new SupabaseCounselingAssessmentError(404, "Penugasan asesmen tidak tersedia atau sudah ditutup.");
  }
  const answers = input?.answers;
  if (!answers || Array.isArray(answers) || typeof answers !== "object") throw new SupabaseCounselingAssessmentError(400, "Jawaban asesmen tidak valid.");
  const answerKeys = Object.keys(answers);
  if (answerKeys.length !== assignment.questions.length) throw new SupabaseCounselingAssessmentError(400, "Jawab setiap pertanyaan sebelum mengirim asesmen.");
  const normalized: Record<string, string> = {};
  for (const question of assignment.questions) {
    const selected = (answers as Record<string, unknown>)[question.id];
    if (typeof selected !== "string" || !question.options.some((option) => option.id === selected)) {
      throw new SupabaseCounselingAssessmentError(400, "Salah satu jawaban tidak cocok dengan pilihan formulir.");
    }
    normalized[question.id] = selected;
  }
  if (answerKeys.some((key) => !assignment.questions.some((question) => question.id === key))) {
    throw new SupabaseCounselingAssessmentError(400, "Jawaban memuat pertanyaan yang tidak ada pada formulir.");
  }
  const clientRequestId = requiredUuid(input?.clientRequestId, "ID permintaan");
  const fingerprint = counselingAssessmentPayloadFingerprint({ assignmentId, answers: normalized, studentConsent: true });
  const result = await rpc("submit_boarding_counseling_assessment_response", {
    ...base, p_assignment_id: assignmentId, p_ciphertext: encryptBoardingCounselingAssessmentAnswers(normalized),
    p_payload_fingerprint: fingerprint, p_client_request_id: clientRequestId, p_student_consent: true,
  });
  const item = rows<any>(result)[0];
  if (!item || typeof item.alreadyApplied !== "boolean") throw new SupabaseCounselingAssessmentError(503, "Jawaban asesmen belum dapat dikonfirmasi.");
  return { responseId: item.responseId ? String(item.responseId) : "", alreadyApplied: item.alreadyApplied };
}

export type CounselingAssessmentReportInputResponse = {
  answers: Record<string, string>;
  student_grade?: string | null;
  student_cohort_year?: number | null;
  student_class_id?: string | null;
  student_class_label?: string | null;
  student_room_id?: string | null;
  student_room_label?: string | null;
};

export type CounselingAssessmentReportGroupMapping = {
  dimension: "class" | "cohort" | "grade" | "room";
  label: string;
  responseCount: number;
  domains: Array<{
    domain: AssessmentDomain;
    averageScore: number;
    answerCount: number;
    mappingSuppressed: boolean;
    mappedOutcomes: Array<{ code: string; label: string; count: number; percent: number }>;
  }>;
};

export function buildCounselingAssessmentReport(
  form: CounselingAssessmentForm,
  responses: CounselingAssessmentReportInputResponse[],
  formId = form.id,
) {
  if (responses.length < MIN_REPORT_COHORT) return {
    formId, suppressed: true, responseCount: responses.length, minimumCohort: MIN_REPORT_COHORT,
    domains: [], questions: [], groups: [], groupMappings: [],
  };
  const optionCounts = new Map<string, number>();
  const domainScores = new Map<AssessmentDomain, { score: number; count: number }>();
  const outcomeCounts = new Map<string, { domain: AssessmentDomain; code: string; label: string; count: number }>();
  const groupStats = new Map<string, {
    dimension: CounselingAssessmentReportGroupMapping["dimension"];
    label: string;
    responseCount: number;
    domainScores: Map<AssessmentDomain, { score: number; count: number }>;
    outcomeCounts: Map<string, { domain: AssessmentDomain; code: string; label: string; count: number }>;
  }>();
  const cleanGroupLabel = (value: unknown) => typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120)
    : "";
  for (const response of responses) {
    const candidates = [
      { dimension: "class" as const, id: response.student_class_id, label: response.student_class_label },
      { dimension: "cohort" as const, id: Number.isInteger(response.student_cohort_year) ? String(response.student_cohort_year) : "", label: Number.isInteger(response.student_cohort_year) ? `Angkatan ${response.student_cohort_year}` : "" },
      { dimension: "grade" as const, id: response.student_grade, label: response.student_grade },
      { dimension: "room" as const, id: response.student_room_id, label: response.student_room_label },
    ].flatMap((item) => {
      const id = typeof item.id === "string" ? item.id.trim() : "";
      const label = cleanGroupLabel(item.label);
      return id ? [{ ...item, id, label }] : [];
    });
    const responseGroups = candidates.map((candidate) => {
      const key = `${candidate.dimension}:${candidate.id}`;
      let group = groupStats.get(key);
      if (!group) {
        group = {
          dimension: candidate.dimension, label: candidate.label, responseCount: 0,
          domainScores: new Map(), outcomeCounts: new Map(),
        };
        groupStats.set(key, group);
      } else if (!group.label && candidate.label) {
        group.label = candidate.label;
      }
      group.responseCount += 1;
      return group;
    });
    for (const question of form.questions) {
      const selectedId = response.answers[question.id];
      const option = question.options.find((candidate) => candidate.id === selectedId);
      if (!option) throw new SupabaseCounselingAssessmentError(503, "Jawaban tersimpan tidak cocok dengan versi formulir.");
      const key = `${question.id}:${option.id}`;
      optionCounts.set(key, (optionCounts.get(key) || 0) + 1);
      const prior = domainScores.get(question.domain) || { score: 0, count: 0 };
      domainScores.set(question.domain, { score: prior.score + (option.score || 0), count: prior.count + 1 });
      for (const group of responseGroups) {
        const groupPrior = group.domainScores.get(question.domain) || { score: 0, count: 0 };
        group.domainScores.set(question.domain, { score: groupPrior.score + (option.score || 0), count: groupPrior.count + 1 });
      }
      if (option.outcomeCode) {
        const outcomeKey = `${question.domain}:${option.outcomeCode}`;
        const outcome = outcomeCounts.get(outcomeKey) || { domain: question.domain, code: option.outcomeCode, label: option.label, count: 0 };
        outcome.count += 1;
        outcomeCounts.set(outcomeKey, outcome);
        for (const group of responseGroups) {
          const groupOutcome = group.outcomeCounts.get(outcomeKey) || { domain: question.domain, code: option.outcomeCode, label: option.label, count: 0 };
          groupOutcome.count += 1;
          group.outcomeCounts.set(outcomeKey, groupOutcome);
        }
      }
    }
  }
  const groupedCounts = new Map<string, { groupCount: number; responseCount: number }>();
  const groupMappings: CounselingAssessmentReportGroupMapping[] = [];
  for (const group of groupStats.values()) {
    if (group.responseCount < MIN_REPORT_COHORT) continue;
    const dimension = group.dimension;
    const prior = groupedCounts.get(dimension) || { groupCount: 0, responseCount: 0 };
    prior.groupCount += 1;
    prior.responseCount += group.responseCount;
    groupedCounts.set(dimension, prior);
    if (!group.label) continue;
    const domains = [...group.domainScores.entries()].map(([domain, value]) => {
      const outcomes = [...group.outcomeCounts.values()].filter((outcome) => outcome.domain === domain);
      const mappingSuppressed = outcomes.some((outcome) => outcome.count < MIN_REPORT_COHORT);
      const mappedAnswerCount = outcomes.reduce((sum, outcome) => sum + outcome.count, 0);
      return {
        domain,
        averageScore: Number((value.score / value.count).toFixed(2)),
        answerCount: value.count,
        mappingSuppressed,
        mappedOutcomes: mappingSuppressed || mappedAnswerCount === 0 ? [] : outcomes
          .map(({ code, label, count }) => ({ code, label, count, percent: Number(((count / mappedAnswerCount) * 100).toFixed(1)) })),
      };
    });
    groupMappings.push({ dimension, label: group.label, responseCount: group.responseCount, domains });
  }
  const domains = [...domainScores.entries()].map(([domain, value]) => {
    const domainOutcomes = [...outcomeCounts.values()].filter((outcome) => outcome.domain === domain);
    const mappingSuppressed = domainOutcomes.some((outcome) => outcome.count < MIN_REPORT_COHORT);
    const mappedAnswerCount = domainOutcomes.reduce((sum, outcome) => sum + outcome.count, 0);
    return {
      domain, averageScore: Number((value.score / value.count).toFixed(2)), answerCount: value.count,
      mappingSuppressed,
      mappedOutcomes: mappingSuppressed || mappedAnswerCount === 0 ? [] : domainOutcomes
        .map(({ code, label, count }) => ({ code, label, count, percent: Number(((count / mappedAnswerCount) * 100).toFixed(1)) })),
    };
  });
  return {
    formId, suppressed: false, responseCount: responses.length, minimumCohort: MIN_REPORT_COHORT,
    domains,
    questions: form.questions.map((question) => {
      const suppressed = question.options.some((option) => {
        const count = optionCounts.get(`${question.id}:${option.id}`) || 0;
        return count > 0 && count < MIN_REPORT_COHORT;
      });
      return {
        id: question.id, prompt: question.prompt, domain: question.domain, suppressed,
        options: question.options.map((option) => {
          const count = optionCounts.get(`${question.id}:${option.id}`) || 0;
          return {
            id: option.id, label: option.label, count: suppressed ? null : count,
            percent: suppressed ? null : Number(((count / responses.length) * 100).toFixed(1)),
            ...(option.outcomeCode ? { outcomeCode: option.outcomeCode } : {}),
          };
        }),
      };
    }),
    groups: [...groupedCounts.entries()].map(([dimension, values]) => ({ dimension, ...values })),
    groupMappings: groupMappings.sort((left, right) => left.dimension.localeCompare(right.dimension) || left.label.localeCompare(right.label, "id")),
  };
}

export async function getSupabaseCounselingAssessmentReport(actor: Actor, formIdValue: unknown) {
  const base = dbActor(actor);
  const formId = requiredUuid(formIdValue, "Formulir");
  const forms = await listSupabaseCounselingAssessmentForms(actor);
  const form = forms.find((item) => item.id === formId);
  if (!form) throw new SupabaseCounselingAssessmentError(404, "Formulir asesmen tidak ditemukan.");
  const raw = await rpc("list_boarding_counseling_assessment_responses", { ...base, p_form_id: formId });
  const responses = rows<any>(raw);
  if (responses.length > MAX_REPORT_ROWS) throw new SupabaseCounselingAssessmentError(503, "Laporan melewati batas pemrosesan aman.");
  const assignmentIds = [...new Set(responses.map((response) => String(response.assignment_id || "").trim()).filter((id) => UUID.test(id)))];
  const assignmentStudent = new Map<string, string>();
  for (let start = 0; start < assignmentIds.length; start += 250) {
    const chunk = assignmentIds.slice(start, start + 250);
    const params = new URLSearchParams({
      select: "id,student_id",
      tenant_id: `eq.${base.p_tenant_id}`,
      id: `in.(${chunk.join(",")})`,
      limit: String(chunk.length),
    });
    for (const assignment of rows<any>(await request(`/rest/v1/boarding_counseling_assessment_assignments?${params.toString()}`))) {
      const assignmentId = String(assignment.id || "").trim();
      const studentId = String(assignment.student_id || "").trim();
      if (UUID.test(assignmentId) && UUID.test(studentId)) assignmentStudent.set(assignmentId, studentId);
    }
  }
  const studentIds = [...new Set(assignmentIds.map((id) => assignmentStudent.get(id)).filter((id): id is string => Boolean(id)))];
  const studentCandidate = new Map<string, string>();
  for (let start = 0; start < studentIds.length; start += 250) {
    const chunk = studentIds.slice(start, start + 250);
    const params = new URLSearchParams({
      select: "id,source_candidate_id",
      tenant_id: `eq.${base.p_tenant_id}`,
      id: `in.(${chunk.join(",")})`,
      limit: String(chunk.length),
    });
    for (const student of rows<any>(await request(`/rest/v1/students?${params.toString()}`))) {
      const studentId = String(student.id || "").trim();
      const candidateId = String(student.source_candidate_id || "").trim();
      if (UUID.test(studentId) && UUID.test(candidateId)) studentCandidate.set(studentId, candidateId);
    }
  }
  const candidateIds = [...new Set(studentIds.map((id) => studentCandidate.get(id)).filter((id): id is string => Boolean(id)))];
  const candidateCohort = new Map<string, number>();
  for (let start = 0; start < candidateIds.length; start += 250) {
    const chunk = candidateIds.slice(start, start + 250);
    const params = new URLSearchParams({
      select: "id,registration_id",
      tenant_id: `eq.${base.p_tenant_id}`,
      id: `in.(${chunk.join(",")})`,
      limit: String(chunk.length),
    });
    for (const candidate of rows<any>(await request(`/rest/v1/candidates?${params.toString()}`))) {
      const candidateId = String(candidate.id || "").trim();
      const match = typeof candidate.registration_id === "string" ? /^PPDB-(\d{4})-/i.exec(candidate.registration_id.trim()) : null;
      const year = match ? Number(match[1]) : NaN;
      if (UUID.test(candidateId) && Number.isInteger(year) && year >= 2000 && year <= 2200) candidateCohort.set(candidateId, year);
    }
  }
  const cohortByAssignment = new Map<string, number>();
  for (const [assignmentId, studentId] of assignmentStudent) {
    const candidateId = studentCandidate.get(studentId);
    const year = candidateId ? candidateCohort.get(candidateId) : undefined;
    if (year) cohortByAssignment.set(assignmentId, year);
  }
  const classIds = [...new Set(responses.map((response) => String(response.student_class_id || "").trim()).filter(Boolean))];
  const roomIds = [...new Set(responses.map((response) => String(response.student_room_id || "").trim()).filter(Boolean))];
  const referenceIds = [...new Set([...classIds, ...roomIds])].slice(0, MAX_REPORT_ROWS);
  const classLabels = new Map<string, string>();
  const roomLabels = new Map<string, string>();
  if (referenceIds.length) {
    const escapeInValue = (value: string) => `"${value.replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"`;
    for (let start = 0; start < referenceIds.length; start += 250) {
      const chunk = referenceIds.slice(start, start + 250);
      const params = new URLSearchParams({
        select: "id,name,category",
        tenant_id: `eq.${base.p_tenant_id}`,
        category: "in.(Kelas,Kamar)",
        id: `in.(${chunk.map(escapeInValue).join(",")})`,
        order: "category.asc,id.asc",
        limit: String(chunk.length * 2),
      });
      const references = rows<any>(await request(`/rest/v1/master_data_records?${params.toString()}`));
      for (const reference of references) {
        const id = String(reference.id || "").trim();
        const label = typeof reference.name === "string" ? reference.name.trim() : "";
        if (!id || !label) continue;
        if (reference.category === "Kelas") classLabels.set(id, label);
        if (reference.category === "Kamar") roomLabels.set(id, label);
      }
    }
  }
  const decoded = responses.map((response) => ({
    answers: decryptBoardingCounselingAssessmentAnswers(response.answers_ciphertext),
    student_cohort_year: cohortByAssignment.get(String(response.assignment_id || "").trim()) || null,
    student_grade: response.student_grade, student_class_id: response.student_class_id,
    student_class_label: classLabels.get(String(response.student_class_id || "").trim()) || "",
    student_room_id: response.student_room_id,
    student_room_label: roomLabels.get(String(response.student_room_id || "").trim()) || "",
  }));
  return buildCounselingAssessmentReport(form, decoded, formId);
}
