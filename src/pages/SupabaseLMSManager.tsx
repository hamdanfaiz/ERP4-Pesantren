import { serviceIsOnline } from "../lib/serviceConnection";
import { toERPUserMessage } from "../utils/userMessages";
import { publicRuntimeConfigValue } from "../runtimeConfig";
import { legacyArchiveImportEnabled } from "../runtimeBackend";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, BookOpen, CheckCircle2, CircleCheck, ClipboardList, FilePlus2, Plus, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { ERPLoadingSkeleton } from "../components/ERPDesignSystem";
import { ERPSectionNavigation, groupERPSections } from "../components/ERPSectionNavigation";
import { isRolePermissionAllowed } from "../rbac";
import { supabase } from "../utils/supabase";
import { readOfflineProfile } from "../lib/offlineProfile";
import { loadOfflineLmsCatalog, saveOfflineLmsCatalog, type OfflineLmsCourse } from "../lib/offlineLmsCatalog";
import { loadOfflineLmsSubmissions, saveOfflineLmsSubmissions } from "../lib/offlineLmsSubmissions";
import { OfflineLmsSubmissions } from "../components/OfflineLmsSubmissions";
import { LmsClassEnrollment } from "../components/LmsClassEnrollment";
import { LmsScheduleInstructor } from "../components/LmsScheduleInstructor";
import { LmsEnrollmentLifecycle } from "../components/LmsEnrollmentLifecycle";
import { OFFLINE_PREF_CHANGED, removeOfflineReference } from "../lib/offlineOutbox";
import { scheduleAccessFingerprint } from "../lib/offlineAcademicSchedule";

class LmsRequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

type Material = { id: string; title: string; material_type: "video" | "pdf" | "link" | "text"; resource_url: string; body: string; duration_seconds: number | null; display_order: number };
type Module = { id: string; title: string; description: string; display_order: number; materials: Material[] };
type Course = { id: string; title: string; description: string; grade: string; gradeLevelReferenceId: string; categoryId: string | null; category: string; instructorUserId: string; status: string; color: string; modules: Module[]; enrollmentCount: number };
type Assignment = { id: string; courseId: string; moduleId: string | null; title: string; instructions: string; dueAt: string | null; allowLate: boolean; maxScore: number; status: string };
type Submission = { id: string; assignmentId: string; assignmentTitle: string; studentId: string; studentName: string; responseText: string; resourceUrl: string; submittedAt: string; score: number | null; feedback: string; gradedAt: string | null };
type ProgressRow = { materialId: string; studentId?: string; positionSeconds: number; completedAt: string | null };
type Snapshot = { classes: Array<{ id: string; name: string }>; courses: Course[]; categories: Array<{ id: string; name: string; description: string }>; gradeLevels: Array<{ id: string; name: string; description: string }>; instructors: Array<{ id: string; name: string }>; students: Array<{ id: string; name: string; grade: string; classId: string; className: string }>; enrollments: Array<{ course_id: string; student_id: string; status: string }>; assignments: Assignment[]; submissions: Submission[]; progress: ProgressRow[]; notes: Array<{ id: string; materialId: string; timestampSeconds: number; note: string; createdAt: string }>; comments: Array<{ id: string; materialId: string; studentName: string; timestampSeconds: number; comment: string; createdAt: string }> };
type Tab = "dashboard" | "courses" | "categories" | "video-library" | "assessments" | "submissions" | "peer-review" | "instructor";
type ImportPreview = { snapshotFingerprint: string; counts: Record<string, number>; issues: Array<{ code: string; recordRef: string; severity: string }>; issueCount: number; blockingCount: number; canApply: boolean };

const EMPTY: Snapshot = { classes: [], courses: [], categories: [], gradeLevels: [], instructors: [], students: [], enrollments: [], assignments: [], submissions: [], progress: [], notes: [], comments: [] };
const LMS_TABS: Array<{ id: Tab; label: string }> = [
  { id: "dashboard", label: "Dashboard" },
  { id: "courses", label: "Kursus & Materi" },
  { id: "categories", label: "Kategori" },
  { id: "video-library", label: "Pustaka Video" },
  { id: "assessments", label: "Tugas & Penilaian" },
  { id: "submissions", label: "Pengumpulan" },
  { id: "peer-review", label: "Ulasan Sebaya" },
  { id: "instructor", label: "Pengajar" },
];
const INPUT = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-white/10 dark:bg-slate-950 dark:text-slate-100";
const LABEL = "block text-sm font-medium text-slate-700 dark:text-slate-300";
const PRIMARY = "inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50";
const LEGACY_LMS_IMPORT_ENABLED = legacyArchiveImportEnabled;

async function requestLms(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", "Bearer " + token);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new LmsRequestError(result.error || "Layanan LMS belum dapat diproses.", response.status);
  return result;
}

function lmsStatusLabel(status: string) {
  const labels: Record<string, string> = { draft: "Draf", published: "Terbit", archived: "Diarsipkan", active: "Aktif", inactive: "Nonaktif", completed: "Selesai", submitted: "Dikumpulkan", graded: "Dinilai", overdue: "Terlambat" };
  return labels[status.toLowerCase()] || status;
}
function lmsMaterialTypeLabel(type: string) { return ({ video: "Video", pdf: "PDF", link: "Tautan", text: "Teks" } as Record<string, string>)[type.toLowerCase()] || type; }

export function SupabaseLMSManager() {
  const { role, user } = useAuth();
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY);
  const [offlineMode, setOfflineMode] = useState(false);
  const [offlineAssignments, setOfflineAssignments] = useState(false);
  const [offlineCatalog, setOfflineCatalog] = useState<{ access: string; savedAt: number; partial: boolean; courses: OfflineLmsCourse[] } | null>(null);
  const scopeRef = useRef(user ? scheduleAccessFingerprint(user) : "");
  scopeRef.current = user ? scheduleAccessFingerprint(user) : "";
  const [tab, setTab] = useState<Tab>("dashboard");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const notifyReloadRef = useRef(false);
  const [category, setCategory] = useState({ name: "", description: "" });
  const [course, setCourse] = useState({ title: "", description: "", gradeLevelReferenceId: "", categoryId: "", instructorUserId: "", status: "published", color: "indigo" });
  const [moduleDraft, setModuleDraft] = useState({ title: "", description: "" });
  const [materialDraft, setMaterialDraft] = useState({ moduleId: "", title: "", type: "video", url: "", body: "" });
  const [enrollment, setEnrollment] = useState({ courseId: "", studentId: "" });
  const [assignmentDraft, setAssignmentDraft] = useState({ courseId: "", moduleId: "", title: "", instructions: "", dueAt: "", maxScore: 100, allowLate: false, status: "published" });
  const [submissionsDraft, setSubmissionsDraft] = useState<Record<string, { responseText: string; resourceUrl: string }>>({});
  const [gradeDraft, setGradeDraft] = useState<Record<string, { score: string; feedback: string }>>({});
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});
  const [commentDraft, setCommentDraft] = useState<Record<string, string>>({});
  const [legacyImportPreview, setLegacyImportPreview] = useState<ImportPreview | null>(null);

  const isAdmin = role === "Admin" || role === "SuperAdmin";
  const visibleTabs = LMS_TABS.filter((item) => isRolePermissionAllowed(role, `lms.tab.${item.id}`, user?.modulePermissions));
  const visibleTab = visibleTabs.some((item) => item.id === tab) ? tab : (visibleTabs[0]?.id || "dashboard");
  const canManageCategories = isRolePermissionAllowed(role, "lms.action.manage-categories", user?.modulePermissions);
  const canManageCourses = isRolePermissionAllowed(role, "lms.action.manage-courses", user?.modulePermissions);
  const canManageContent = isRolePermissionAllowed(role, "lms.action.manage-content", user?.modulePermissions);
  const canManageAssignments = isRolePermissionAllowed(role, "lms.action.manage-assignments", user?.modulePermissions);
  const canReadStudentRoster = isRolePermissionAllowed(role, "lms.field.student-roster", user?.modulePermissions);
  const canManageEnrollments = isRolePermissionAllowed(role, "lms.action.manage-enrollments", user?.modulePermissions) && canReadStudentRoster;
  const canSubmitAssignments = isRolePermissionAllowed(role, "lms.action.submit-assignment", user?.modulePermissions);
  const canTrackProgress = isRolePermissionAllowed(role, "lms.action.track-progress", user?.modulePermissions);
  const canCreateNotes = isRolePermissionAllowed(role, "lms.action.save-private-note", user?.modulePermissions);
  const canCommentMaterial = isRolePermissionAllowed(role, "lms.action.comment-material", user?.modulePermissions);
  const canGradeSubmissions = isRolePermissionAllowed(role, "lms.action.grade-submission", user?.modulePermissions);
  const canReadInstructorDirectory = isRolePermissionAllowed(role, "lms.field.instructor-directory", user?.modulePermissions);
  const canReadSubmissionRoster = isRolePermissionAllowed(role, "lms.field.submission-roster", user?.modulePermissions);
  const selectedCourse = snapshot.courses.find((item) => item.id === selectedCourseId) || null;

  const showOfflineCatalog = useCallback(async () => {
    if (!user) return false;
    const { data } = await supabase.auth.getSession();
    if (data.session?.user.id !== user.uid) return false;
    const verified = await readOfflineProfile(user.uid, data.session?.expires_at);
    if (!verified || scheduleAccessFingerprint(verified) !== scheduleAccessFingerprint(user)) return false;
    const [cached, assignments] = await Promise.all([loadOfflineLmsCatalog(verified), loadOfflineLmsSubmissions(verified)]);
    if ((!cached && !assignments) || scopeRef.current !== scheduleAccessFingerprint(verified)) return false;
    setSnapshot(EMPTY); setOfflineCatalog(cached); setOfflineAssignments(!!assignments); setOfflineMode(true); setError("");
    return true;
  }, [user]);

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const result = await requestLms("/api/lms/snapshot");
      if (user && scopeRef.current !== scheduleAccessFingerprint(user)) return;
      setSnapshot({ ...EMPTY, ...result });
      setOfflineMode(false); setOfflineCatalog(null); setOfflineAssignments(false);
      if (user && Array.isArray(result.courses)) void saveOfflineLmsCatalog(user, result.courses).catch(() => {});
      if (user && Array.isArray(result.assignments) && Array.isArray(result.submissions))
        void saveOfflineLmsSubmissions(user, result.assignments, result.submissions).catch(() => {});
      setSelectedCourseId((current) => result.courses?.some((item: Course) => item.id === current) ? current : result.courses?.[0]?.id || "");
      if (notifyReloadRef.current) {
        setNotice("Data LMS berhasil dimuat ulang.");
        notifyReloadRef.current = false;
      }
    } catch (cause: any) {
      setSnapshot(EMPTY);
      if (cause instanceof LmsRequestError && [401, 403].includes(cause.status)) {
        if (user) await Promise.all(["lms-catalog", "lms-submissions"].map(name =>
          removeOfflineReference({ tenantId: user.tenantId, actorId: user.uid }, name as "lms-catalog" | "lms-submissions").catch(() => {})));
        setOfflineMode(false); setOfflineCatalog(null); setOfflineAssignments(false);
      } else if (cause instanceof TypeError || !serviceIsOnline() || (cause instanceof LmsRequestError && [502, 503, 504].includes(cause.status))) {
        if (!await showOfflineCatalog().catch(() => false)) { setOfflineMode(true); setOfflineCatalog(null); setOfflineAssignments(false); }
        return;
      }
      setOfflineMode(false); setOfflineCatalog(null); setOfflineAssignments(false);
      setError(toERPUserMessage(cause, "Data LMS belum dapat dimuat."));
      notifyReloadRef.current = false;
    }
    finally { setLoading(false); }
  }, [user, showOfflineCatalog]);

  const previewLegacyImport = async () => {
    setBusy(true); setError(""); setNotice(""); setLegacyImportPreview(null);
    try {
      const result = await requestLms("/api/lms/legacy/import", { method: "POST", body: JSON.stringify({ action: "preview" }) });
      setLegacyImportPreview(result);
      setNotice(result.canApply ? "Pratinjau impor selesai. Tinjau hitungan dan konflik sebelum menerapkan." : "Pratinjau selesai; perbaiki konflik atau periksa apakah data sumber memang kosong.");
    } catch (cause: any) { setError(toERPUserMessage(cause, "Pratinjau impor LMS gagal.")); }
    finally { setBusy(false); }
  };

  const applyLegacyImport = async () => {
    if (!legacyImportPreview?.canApply || !window.confirm(`Terapkan ${legacyImportPreview.counts.ready} data katalog LMS ke pesantren ini?`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await requestLms("/api/lms/legacy/import", { method: "POST", body: JSON.stringify({ action: "apply", expectedFingerprint: legacyImportPreview.snapshotFingerprint }) });
      setNotice(`Impor LMS selesai: ${result.imported} data ditambahkan, ${result.skipped} data yang sama dilewati.`);
      setLegacyImportPreview(null); await refresh();
    } catch (cause: any) { setError(toERPUserMessage(cause, "Impor LMS gagal; tidak ada hasil yang dikonfirmasi.")); }
    finally { setBusy(false); }
  };

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const disconnected = () => { void showOfflineCatalog().catch(() => false).then(shown => {
      if (!shown) { setSnapshot(EMPTY); setOfflineCatalog(null); setOfflineAssignments(false); setOfflineMode(true); }
    }); };
    const connected = () => { void refresh(); };
    const preferenceChanged = () => { if (offlineMode) disconnected(); };
    window.addEventListener("offline", disconnected); window.addEventListener("erp4:service-offline", disconnected); window.addEventListener("online", connected); window.addEventListener("erp4:service-online", connected);
    window.addEventListener(OFFLINE_PREF_CHANGED, preferenceChanged);
    return () => { window.removeEventListener("offline", disconnected); window.removeEventListener("erp4:service-offline", disconnected); window.removeEventListener("online", connected); window.removeEventListener("erp4:service-online", connected);
      window.removeEventListener(OFFLINE_PREF_CHANGED, preferenceChanged); };
  }, [refresh, showOfflineCatalog, offlineMode]);
  useEffect(() => {
    if (!offlineMode || (!offlineCatalog && !offlineAssignments)) return;
    const timer = window.setInterval(() => {
      void showOfflineCatalog().catch(() => false).then(valid => {
        if (!valid) { setSnapshot(EMPTY); setOfflineCatalog(null); setOfflineAssignments(false); }
      });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [offlineMode, offlineCatalog, offlineAssignments, showOfflineCatalog]);

  const catalogWrite = async (action: string, item: Record<string, any>, message: string, lease?: { clear: () => void }) => {
    const permissionByAction: Record<string, string> = {
      category: "lms.action.manage-categories",
      course: "lms.action.manage-courses",
      module: "lms.action.manage-content",
      material: "lms.action.manage-content",
      assignment: "lms.action.manage-assignments",
      enroll: "lms.action.manage-enrollments",
      "enrollment-status": "lms.action.manage-enrollments",
    };
    if (!permissionByAction[action] || !isRolePermissionAllowed(role, permissionByAction[action], user?.modulePermissions)) {
      setError("Akun ini tidak memiliki izin untuk mengelola bagian LMS tersebut.");
      return null;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await requestLms("/api/lms/catalog/" + action, { method: "POST", body: JSON.stringify({ item }) });
      // Clear the retry key after the RPC confirms success; refresh errors must not turn a committed write into a duplicate submission.
      lease?.clear();
      if (action === "course" && result.id) setSelectedCourseId(String(result.id));
      setNotice(message); await refresh(); return result;
    } catch (cause: any) { setError(toERPUserMessage(cause, "Perubahan LMS belum terkonfirmasi. Ulangi dengan data yang sama bila koneksi terputus.")); return null; }
    finally { setBusy(false); }
  };

  const saveCategory = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = await catalogWrite("category", { name: category.name.trim(), description: category.description.trim() }, "Kategori LMS disimpan.");
    if (result) setCategory({ name: "", description: "" });
  };

  const saveCourse = async (event: React.FormEvent) => {
    event.preventDefault();
    const instructorUserId = isAdmin ? course.instructorUserId : user?.uid || "";
    const grade = snapshot.gradeLevels.find((item) => item.id === course.gradeLevelReferenceId)?.name || "";
    const item = { ...course, grade, instructorUserId };
    const lease = await pendingMutationIds.acquire(`lms:${user?.tenantId || ""}:${user?.uid || ""}:course`, item);
    const result = await catalogWrite("course", { ...item, clientRequestId: lease.requestId }, "Kursus berhasil disimpan.", lease);
    if (result) setCourse({ title: "", description: "", gradeLevelReferenceId: "", categoryId: "", instructorUserId: "", status: "published", color: "indigo" });
  };

  const saveModule = async (event: React.FormEvent) => {
    event.preventDefault(); if (!selectedCourse) return;
    const item = { courseId: selectedCourse.id, ...moduleDraft, displayOrder: selectedCourse.modules.length };
    const lease = await pendingMutationIds.acquire(`lms:${user?.tenantId || ""}:${user?.uid || ""}:module`, item);
    const result = await catalogWrite("module", { ...item, clientRequestId: lease.requestId }, "Modul pembelajaran ditambahkan.", lease);
    if (result) { setModuleDraft({ title: "", description: "" }); setMaterialDraft((old) => ({ ...old, moduleId: result.id })); }
  };

  const saveMaterial = async (event: React.FormEvent) => {
    event.preventDefault(); if (!selectedCourse || !materialDraft.moduleId) return;
    const module = selectedCourse.modules.find((item) => item.id === materialDraft.moduleId);
    const item = { ...materialDraft, courseId: selectedCourse.id, displayOrder: module?.materials.length || 0, durationSeconds: null };
    const lease = await pendingMutationIds.acquire(`lms:${user?.tenantId || ""}:${user?.uid || ""}:material`, item);
    const result = await catalogWrite("material", { ...item, clientRequestId: lease.requestId }, "Materi tersimpan.", lease);
    if (result) setMaterialDraft((old) => ({ ...old, title: "", url: "", body: "" }));
  };

  const enrollStudent = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = await catalogWrite("enroll", { ...enrollment }, "Santri ditugaskan ke kursus.");
    if (result) setEnrollment((old) => ({ ...old, studentId: "" }));
  };
  const loadEnrollmentHistory = useCallback((courseId: string, offset: number) =>
    requestLms("/api/lms/enrollment-history?" + new URLSearchParams({ courseId, offset: String(offset) })), []);
  const changeEnrollmentStatus = async (change: { enrollmentId: string; expectedUpdatedAt: string; status: string; reason: string }) => {
    const lease = await pendingMutationIds.acquire(`lms:${user?.tenantId || ""}:${user?.uid || ""}:enrollment-status`, change);
    return !!(await catalogWrite("enrollment-status", { ...change, requestId: lease.requestId }, "Status pendaftaran disimpan.", lease));
  };

  const saveAssignment = async (event: React.FormEvent) => {
    event.preventDefault();
    const item = { ...assignmentDraft, dueAt: assignmentDraft.dueAt ? new Date(assignmentDraft.dueAt).toISOString() : null };
    const lease = await pendingMutationIds.acquire(`lms:${user?.tenantId || ""}:${user?.uid || ""}:assignment`, item);
    const result = await catalogWrite("assignment", { ...item, clientRequestId: lease.requestId }, "Tugas LMS diterbitkan.", lease);
    if (result) setAssignmentDraft((old) => ({ ...old, title: "", instructions: "", dueAt: "", moduleId: "" }));
  };

  const submitAssignment = async (assignmentId: string) => {
    if (!canSubmitAssignments) return;
    const draft = submissionsDraft[assignmentId] || { responseText: "", resourceUrl: "" };
    const payload = { assignmentId, responseText: draft.responseText, resourceUrl: draft.resourceUrl };
    const lease = await pendingMutationIds.acquire(`lms:${user?.tenantId || ""}:${user?.uid || ""}:submission`, payload);
    setBusy(true); setError(""); setNotice("");
    try {
      await requestLms(`/api/lms/assignments/${encodeURIComponent(assignmentId)}/submissions`, {
        method: "POST", body: JSON.stringify({ responseText: draft.responseText, resourceUrl: draft.resourceUrl, requestId: lease.requestId }),
      });
      lease.clear();
      setNotice("Pengumpulan tugas tersimpan."); await refresh();
    } catch (cause: any) { setError(toERPUserMessage(cause, "Pengumpulan belum terkonfirmasi. Ulangi dengan jawaban yang sama jika koneksi terputus.")); }
    finally { setBusy(false); }
  };

  const gradeSubmission = async (submission: Submission) => {
    if (!canGradeSubmissions) return;
    const draft = gradeDraft[submission.id] || { score: submission.score == null ? "" : String(submission.score), feedback: submission.feedback || "" };
    const payload = { submissionId: submission.id, score: Number(draft.score), feedback: draft.feedback };
    const lease = await pendingMutationIds.acquire(`lms:${user?.tenantId || ""}:${user?.uid || ""}:grade`, payload);
    setBusy(true); setError(""); setNotice("");
    try {
      await requestLms(`/api/lms/submissions/${encodeURIComponent(submission.id)}/grade`, {
        method: "PATCH", body: JSON.stringify({ score: payload.score, feedback: payload.feedback, requestId: lease.requestId }),
      });
      lease.clear();
      setNotice("Nilai dan umpan balik tersimpan."); await refresh();
    } catch (cause: any) { setError(toERPUserMessage(cause, "Penilaian belum terkonfirmasi. Ulangi dengan data yang sama jika koneksi terputus.")); }
    finally { setBusy(false); }
  };

  const markComplete = async (material: Material) => {
    if (!canTrackProgress) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await requestLms("/api/lms/progress", { method: "POST", body: JSON.stringify({ materialId: material.id, positionSeconds: material.duration_seconds || 0, completed: true }) });
      setNotice("Kemajuan materi tersimpan."); await refresh();
    } catch (cause: any) { setError(toERPUserMessage(cause, "Kemajuan belum tersimpan.")); }
    finally { setBusy(false); }
  };

  const addLearningRecord = async (kind: "note" | "comment", materialId: string) => {
    if ((kind === "note" && !canCreateNotes) || (kind === "comment" && !canCommentMaterial)) return;
    const text = (kind === "note" ? noteDraft : commentDraft)[materialId] || "";
    if (!text.trim()) return;
    const payload = { kind, materialId, timestampSeconds: 0, text: text.trim() };
    const lease = await pendingMutationIds.acquire(
      `lms:${user?.tenantId || ""}:${user?.uid || ""}:learning-record:${kind}`,
      payload,
    );
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await requestLms("/api/lms/learning-records", {
        method: "POST",
        body: JSON.stringify({ ...payload, requestId: lease.requestId }),
      });
      lease.clear();
      if (kind === "note") setNoteDraft((old) => ({ ...old, [materialId]: "" }));
      else setCommentDraft((old) => ({ ...old, [materialId]: "" }));
      setNotice(result?.alreadyApplied
        ? (kind === "note" ? "Catatan sudah tersimpan; percobaan ulang dikenali." : "Komentar sudah terkirim; percobaan ulang dikenali.")
        : (kind === "note" ? "Catatan pribadi tersimpan." : "Komentar materi terkirim."));
      await refresh();
    } catch (cause: any) {
      setError(toERPUserMessage(cause, "Catatan belum terkonfirmasi. Ulangi dengan isi yang sama jika koneksi terputus."));
    } finally { setBusy(false); }
  };

  const completedMaterialIds = useMemo(() => new Set(snapshot.progress.filter((item) => item.completedAt).map((item) => item.materialId)), [snapshot.progress]);
  const publishedAssignments = snapshot.assignments.filter((item) => item.status === "published");
  const ownSubmission = (assignmentId: string) => snapshot.submissions.find((item) => item.assignmentId === assignmentId);
  const classCourseOptions = isAdmin ? snapshot.courses : snapshot.courses.filter((item) => item.instructorUserId === user?.uid);
  const dashboard = useMemo(() => {
    const now = Date.now();
    const materialCount = snapshot.courses.reduce((sum, course) => sum + course.modules.reduce((moduleSum, module) => moduleSum + module.materials.length, 0), 0);
    const activeEnrollments = snapshot.enrollments.filter((item) => String(item.status || "").toLowerCase() === "active");
    const overdueAssignments = publishedAssignments.filter((item) => item.dueAt && new Date(item.dueAt).getTime() < now);
    const pendingGrade = snapshot.submissions.filter((item) => item.score == null);
    const graded = snapshot.submissions.filter((item) => item.score != null);
    const completedProgress = snapshot.progress.filter((item) => item.completedAt);
    const progressStudents = new Set(completedProgress.map((item) => item.studentId || "").filter(Boolean));
    const studentById = new Map(snapshot.students.map((item) => [item.id, item]));
    const classBuckets = new Map<string, { className: string; graded: number; totalScore: number; completedMaterials: number }>();
    for (const submission of graded) {
      const student = studentById.get(submission.studentId);
      const className = student?.className || student?.grade || "Tanpa kelas";
      const bucket = classBuckets.get(className) || { className, graded: 0, totalScore: 0, completedMaterials: 0 };
      bucket.graded += 1;
      bucket.totalScore += Number(submission.score || 0);
      classBuckets.set(className, bucket);
    }
    for (const row of completedProgress) {
      if (!row.studentId) continue;
      const student = studentById.get(row.studentId);
      const className = student?.className || student?.grade || (role === "Santri" ? "Saya" : "Tanpa kelas");
      const bucket = classBuckets.get(className) || { className, graded: 0, totalScore: 0, completedMaterials: 0 };
      bucket.completedMaterials += 1;
      classBuckets.set(className, bucket);
    }
    const classAchievement = [...classBuckets.values()]
      .map((item) => ({
        className: item.className,
        graded: item.graded,
        averageScore: item.graded ? Math.round((item.totalScore / item.graded) * 10) / 10 : null,
        completedMaterials: item.completedMaterials,
      }))
      .sort((left, right) => right.graded - left.graded || right.completedMaterials - left.completedMaterials || left.className.localeCompare(right.className, "id"));
    const courseActivity = snapshot.courses.map((course) => {
      const courseAssignments = snapshot.assignments.filter((item) => item.courseId === course.id);
      const courseAssignmentIds = new Set(courseAssignments.map((item) => item.id));
      const courseSubmissions = snapshot.submissions.filter((item) => courseAssignmentIds.has(item.assignmentId));
      const courseMaterialIds = new Set(course.modules.flatMap((module) => module.materials.map((material) => material.id)));
      const courseProgressDone = snapshot.progress.filter((item) => courseMaterialIds.has(item.materialId) && item.completedAt).length;
      return {
        id: course.id,
        title: course.title,
        status: course.status,
        enrollments: course.enrollmentCount,
        materials: courseMaterialIds.size,
        assignments: courseAssignments.length,
        submissions: courseSubmissions.length,
        progressDone: courseProgressDone,
      };
    });
    return {
      materialCount,
      enrollmentCount: activeEnrollments.length,
      overdueCount: overdueAssignments.length,
      pendingGradeCount: pendingGrade.length,
      gradedCount: graded.length,
      completedProgressCount: completedProgress.length,
      progressStudentCount: progressStudents.size,
      overdueAssignments,
      courseActivity,
      classAchievement,
    };
  }, [snapshot, publishedAssignments, isAdmin, role]);

  const videoLibrary = useMemo(() => {
    const rows: Array<{ id: string; title: string; resource_url: string; courseTitle: string; moduleTitle: string }> = [];
    for (const courseItem of snapshot.courses) {
      for (const moduleItem of courseItem.modules) {
        for (const material of moduleItem.materials) {
          if (material.material_type !== "video") continue;
          rows.push({
            id: material.id,
            title: material.title,
            resource_url: material.resource_url,
            courseTitle: courseItem.title,
            moduleTitle: moduleItem.title,
          });
        }
      }
    }
    return rows;
  }, [snapshot.courses]);

  const instructorDirectory = useMemo(() => canReadInstructorDirectory ? snapshot.instructors.map((instructor) => {
    const courses = snapshot.courses.filter((courseItem) => courseItem.instructorUserId === instructor.id);
    return {
      id: instructor.id,
      name: instructor.name,
      courseCount: courses.length,
      publishedCount: courses.filter((courseItem) => courseItem.status === "published").length,
      courses: courses.map((courseItem) => courseItem.title),
    };
  }) : [], [canReadInstructorDirectory, snapshot.courses, snapshot.instructors]);

  const materialDiscussions = useMemo(() => {
    const materialMeta = new Map<string, { materialTitle: string; courseTitle: string }>();
    for (const courseItem of snapshot.courses) {
      for (const moduleItem of courseItem.modules) {
        for (const material of moduleItem.materials) {
          materialMeta.set(material.id, { materialTitle: material.title, courseTitle: courseItem.title });
        }
      }
    }
    return snapshot.comments
      .map((comment) => ({
        ...comment,
        materialTitle: materialMeta.get(comment.materialId)?.materialTitle || "Materi",
        courseTitle: materialMeta.get(comment.materialId)?.courseTitle || "Kursus",
      }))
      .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
  }, [snapshot.comments, snapshot.courses]);

  if (!["Admin", "SuperAdmin", "Ustadz", "Santri"].includes(role || "")) return <div className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">LMS tersedia bagi Admin, Ustadz, dan Santri yang memiliki izin akses.</div>;

  if (offlineMode) {
    const cache = user && offlineCatalog?.access === scheduleAccessFingerprint(user) ? offlineCatalog : null;
    return <main className="mx-auto max-w-7xl space-y-4 p-4 sm:p-7">
      <h1 className="text-xl font-semibold">Katalog Kursus LMS</h1>
      <p role="status" className="rounded-lg border border-amber-300 p-3 text-sm">
        {cache ? `Salinan luring · ${new Date(cache.savedAt).toLocaleString("id-ID")}. ${cache.partial ? "Daftar terbatas pada 500 kursus pertama. " : ""}` : "Salinan luring belum tersedia. "}
        Materi dan perubahan kursus memerlukan koneksi.
      </p>
      {offlineAssignments && user && <OfflineLmsSubmissions key={user.uid + scheduleAccessFingerprint(user)} user={user} />}
      {cache?.courses.map(c => <article key={c.id} className="rounded-xl border border-slate-300 p-4 dark:border-slate-700">
        <h2 className="font-semibold">{c.title}</h2><p className="text-sm text-slate-500">{c.grade} · {c.category} · {lmsStatusLabel(c.status)}</p>
      </article>)}
      <button type="button" disabled={loading} onClick={() => void refresh()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">Coba hubungkan kembali</button>
    </main>;
  }

  return <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-7">
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><div className="mb-2 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-800 dark:bg-indigo-400/10 dark:text-indigo-200"><ShieldCheck className="h-3.5 w-3.5" />Data pesantren</div><h1 className="text-2xl font-bold text-slate-900 dark:text-white">LMS</h1><p className="mt-1 text-sm text-slate-500">Kursus, materi, progres, tugas, dan penilaian terhubung ke daftar santri pesantren.</p></div><button type="button" onClick={() => { notifyReloadRef.current = true; setNotice(""); void refresh(); }} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200"><RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />Muat ulang</button></header>
    
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}{notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200"><CheckCircle2 className="h-4 w-4" />{notice}</div>}
    {isAdmin && LEGACY_LMS_IMPORT_ENABLED && <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">Impor katalog lama</h2><p className="mt-1 text-sm text-slate-500">Pratinjau mencakup kategori, kursus, modul, materi, dan tugas dari data terdahulu. Pengumpulan tugas dan angka rekap tidak disertakan.</p></div><button type="button" onClick={() => void previewLegacyImport()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50 dark:border-white/10 dark:text-slate-200"><RefreshCw className="h-4 w-4" />Buat pratinjau</button></div>{legacyImportPreview && <><div className="grid gap-2 text-sm sm:grid-cols-3 lg:grid-cols-6">{[["Kategori", legacyImportPreview.counts.categories], ["Kursus", legacyImportPreview.counts.courses], ["Modul", legacyImportPreview.counts.modules], ["Materi", legacyImportPreview.counts.materials], ["Tugas", legacyImportPreview.counts.assignments], ["Sudah cocok", legacyImportPreview.counts.alreadyImported]].map(([label, value]) => <div key={String(label)} className="rounded-xl bg-slate-50 p-3 dark:bg-white/5"><span className="text-slate-500">{label}</span><strong className="ml-2 text-slate-900 dark:text-white">{value}</strong></div>)}</div>{legacyImportPreview.issueCount > 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100"><p className="font-semibold">{legacyImportPreview.blockingCount} konflik memblokir impor</p><ul className="mt-2 space-y-1">{legacyImportPreview.issues.slice(0, 8).map((issue, index) => <li key={`${issue.recordRef}-${index}`}>{issue.code} · referensi {issue.recordRef || "—"}</li>)}</ul></div>}<div className="flex flex-wrap items-center justify-between gap-3"><span className="text-xs text-slate-500">Data sumber {legacyImportPreview.snapshotFingerprint.slice(0, 16)}… · {legacyImportPreview.counts.ready} data siap</span><button type="button" onClick={() => void applyLegacyImport()} disabled={busy || !legacyImportPreview.canApply} className={PRIMARY}><FilePlus2 className="h-4 w-4" />Terapkan impor</button></div></>}</section>}
    {loading
      ? <ERPLoadingSkeleton variant="metrics" label="Memuat ringkasan LMS…" rows={3} />
      : <div className="grid gap-3 sm:grid-cols-3">{[{ title: "Kursus", value: snapshot.courses.length, icon: BookOpen }, { title: "Santri di daftar santri", value: isAdmin ? snapshot.students.length : snapshot.enrollments.length, icon: Users }, { title: "Tugas", value: snapshot.assignments.length, icon: ClipboardList }].map((item) => <article key={item.title} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><div className="flex items-center justify-between text-sm text-slate-500">{item.title}<item.icon className="h-4 w-4 text-indigo-700" /></div><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{item.value}</p></article>)}</div>}
    <ERPSectionNavigation label="Bagian LMS Pembelajaran" items={groupERPSections(visibleTabs, { "Ringkasan": ["dashboard"], "Materi": ["courses", "categories", "video-library"], "Penilaian": ["assessments", "submissions", "peer-review"], "Pengajar": ["instructor"] })} value={visibleTab} onChange={id => { setTab(id as Tab); setError(""); setNotice(""); }}>
    {loading ? <ERPLoadingSkeleton variant="panel" label="Memuat data LMS pesantren…" rows={4} /> : <>
      {visibleTab === "categories" && <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(340px,0.78fr)]">
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
          <div><h2 className="font-semibold text-slate-900 dark:text-white">Katalog kategori</h2><p className="mt-1 text-sm text-slate-500">Kategori dipakai saat membuat kursus baru.</p></div>
          {snapshot.categories.length ? <div className="divide-y divide-slate-100 dark:divide-white/5">{snapshot.categories.map((item) => {
            const courseCount = snapshot.courses.filter((courseItem) => courseItem.categoryId === item.id || courseItem.category === item.name).length;
            return <article key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3"><div><h3 className="font-medium text-slate-900 dark:text-white">{item.name}</h3>{item.description && <p className="mt-1 text-sm text-slate-500">{item.description}</p>}</div><span className="rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">{courseCount} kursus</span></article>;
          })}</div> : <p className="text-sm text-slate-500">Belum ada kategori. Admin dapat menambahkannya di formulir sebelah.</p>}
        </section>
        {canManageCategories ? <form onSubmit={saveCategory} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><h2 className="font-semibold">Tambah kategori</h2><label className={LABEL}>Nama pilihan<input required maxLength={100} className={INPUT} value={category.name} onChange={(e) => setCategory({ ...category, name: e.target.value })} /></label><label className={LABEL}>Deskripsi<textarea required minLength={8} maxLength={1000} rows={3} className={INPUT} placeholder="Jelaskan cakupan kategori; harus berbeda dari nama pilihan." value={category.description} onChange={(e) => setCategory({ ...category, description: e.target.value })} /></label><button disabled={busy || !category.name.trim() || category.description.trim().length < 8 || category.description.trim().toLocaleLowerCase("id-ID") === category.name.trim().toLocaleLowerCase("id-ID")} className={PRIMARY}><Plus className="h-4 w-4" />Simpan kategori</button></form> : <section className="rounded-2xl border border-dashed border-slate-300 p-5 text-sm text-slate-500 dark:border-white/10">Hanya Admin yang dapat menambah kategori kursus.</section>}
      </div>}
      {visibleTab === "video-library" && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">Pustaka video kursus</h2><p className="mt-1 text-sm text-slate-500">Materi bertipe video dari seluruh kursus yang dapat diakses akun ini.</p></div><button type="button" onClick={() => setTab("courses")} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 dark:border-white/10 dark:text-slate-200">Kelola di Kursus</button></div>
        {videoLibrary.length ? <div className="divide-y divide-slate-100 dark:divide-white/5">{videoLibrary.map((item) => <article key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3"><div><h3 className="font-medium text-slate-900 dark:text-white">{item.title}</h3><p className="mt-1 text-xs text-slate-500">{item.courseTitle} · {item.moduleTitle}</p></div>{item.resource_url ? <a href={item.resource_url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-indigo-700 underline dark:text-indigo-300">Buka video</a> : <span className="text-xs text-slate-500">Tanpa URL</span>}</article>)}</div> : <p className="text-sm text-slate-500">Belum ada materi video. Tambahkan materi bertipe Video pada Kursus & Materi.</p>}
      </section>}
      {visibleTab === "instructor" && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
        <div><h2 className="font-semibold text-slate-900 dark:text-white">Direktori pengajar LMS</h2><p className="mt-1 text-sm text-slate-500">Pengajar berasal dari profil pesantren dan dihubungkan ke kursus saat kursus dibuat.</p></div>
        {instructorDirectory.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{instructorDirectory.map((item) => <article key={item.id} className="rounded-xl border border-slate-200 p-4 dark:border-white/10"><h3 className="font-medium text-slate-900 dark:text-white">{item.name}</h3><p className="mt-1 text-xs text-slate-500">{item.courseCount} kursus · {item.publishedCount} terbit</p>{item.courses.length > 0 && <ul className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300">{item.courses.slice(0, 4).map((courseTitle) => <li key={courseTitle}>• {courseTitle}</li>)}{item.courses.length > 4 && <li>… dan {item.courses.length - 4} lagi</li>}</ul>}</article>)}</div> : <p className="text-sm text-slate-500">Belum ada pengajar yang dapat ditugaskan ke kursus.</p>}
        {isAdmin && <button type="button" onClick={() => setTab("courses")} className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">Tugaskan pengajar lewat formulir kursus</button>}
      </section>}
      {visibleTab === "peer-review" && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
        <div><h2 className="font-semibold text-slate-900 dark:text-white">Diskusi materi</h2><p className="mt-1 text-sm text-slate-500">Komentar materi dari peserta kursus. Alur penugasan ulasan sebaya terpisah belum tersedia; gunakan komentar dan pengumpulan tugas yang sudah ada.</p></div>
        {materialDiscussions.length ? <div className="divide-y divide-slate-100 dark:divide-white/5">{materialDiscussions.map((item) => <article key={item.id} className="py-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-medium text-slate-900 dark:text-white">{item.studentName}</p><p className="mt-1 text-xs text-slate-500">{item.courseTitle} · {item.materialTitle}</p></div><span className="text-xs text-slate-500">{new Date(item.createdAt).toLocaleString("id-ID")}</span></div><p className="mt-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">{item.comment}</p></article>)}</div> : <p className="text-sm text-slate-500">Belum ada komentar materi. Santri dapat menulis komentar saat membuka materi di Kursus & Materi.</p>}
      </section>}

      {visibleTab === "dashboard" && <section className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Materi kursus", value: dashboard.materialCount },
            { label: "Pendaftaran aktif", value: dashboard.enrollmentCount },
            { label: "Progres selesai", value: dashboard.completedProgressCount },
            { label: "Tugas terlambat", value: dashboard.overdueCount },
          ].map((item) => <article key={item.label} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"><p className="text-sm text-slate-500">{item.label}</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{item.value}</p></article>)}
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
            <h2 className="font-semibold text-slate-900 dark:text-white">Aktivitas kursus</h2>
            <p className="mt-1 text-sm text-slate-500">Ringkasan pendaftaran, materi, tugas, dan progres selesai per kursus pesantren.</p>
            {dashboard.courseActivity.length ? <div className="mt-4 divide-y divide-slate-100 dark:divide-white/5">{dashboard.courseActivity.map((course) => <div key={course.id} className="flex flex-wrap items-start justify-between gap-3 py-3"><div><p className="font-medium text-slate-900 dark:text-white">{course.title}</p><p className="mt-1 text-xs text-slate-500">{lmsStatusLabel(course.status)} · {course.enrollments} santri · {course.materials} materi</p></div><p className="text-xs text-slate-500">{course.assignments} tugas · {course.submissions} pengumpulan · {course.progressDone} progres selesai</p></div>)}</div> : <p className="mt-4 text-sm text-slate-500">Belum ada kursus pada cakupan akun ini.</p>}
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
            <h2 className="font-semibold text-slate-900 dark:text-white">Capaian per kelas</h2>
            <p className="mt-1 text-sm text-slate-500">Nilai yang sudah dinilai dan materi selesai, dikelompokkan dari daftar santri kelas.</p>
            {dashboard.classAchievement.length ? <div className="mt-4 divide-y divide-slate-100 dark:divide-white/5">{dashboard.classAchievement.map((item) => <div key={item.className} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium text-slate-900 dark:text-white">{item.className}</p><p className="mt-1 text-xs text-slate-500">{item.completedMaterials} materi selesai · {item.graded} nilai</p></div><p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{item.averageScore == null ? "Belum ada nilai" : `Rata-rata ${item.averageScore}`}</p></div>)}</div> : <p className="mt-4 text-sm text-slate-500">Belum ada capaian kelas dari progres atau nilai yang tersedia.</p>}
            <p className="mt-4 text-xs text-slate-500">Pengumpulan menunggu nilai: {dashboard.pendingGradeCount} · sudah dinilai: {dashboard.gradedCount} · santri dengan progres selesai: {dashboard.progressStudentCount}</p>
          </article>
        </div>
        <article className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
          <h2 className="font-semibold text-slate-900 dark:text-white">Tugas terlambat</h2>
          <p className="mt-1 text-sm text-slate-500">Tugas terbit yang tenggatnya sudah lewat pada data pesantren.</p>
          {dashboard.overdueAssignments.length ? <div className="mt-4 divide-y divide-slate-100 dark:divide-white/5">{dashboard.overdueAssignments.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium text-slate-900 dark:text-white">{item.title}</p><p className="mt-1 text-xs text-slate-500">{snapshot.courses.find((course) => course.id === item.courseId)?.title || "Kursus"} · tenggat {item.dueAt ? new Date(item.dueAt).toLocaleString("id-ID") : "—"}</p></div><button type="button" className="text-xs font-semibold text-indigo-700 dark:text-indigo-300" onClick={() => setTab("assessments")}>Buka tugas</button></div>)}</div> : <p className="mt-4 text-sm text-slate-500">Tidak ada tugas terlambat pada data yang dimuat.</p>}
        </article>
      </section>}
      {visibleTab === "courses" && <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(340px,0.78fr)]">
        <section className="space-y-3">{snapshot.courses.length ? snapshot.courses.map((item) => <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><div className="flex flex-wrap items-start justify-between gap-3"><button type="button" onClick={() => { setSelectedCourseId(item.id); setMaterialDraft((old) => ({ ...old, moduleId: "" })); }} className="text-left"><h2 className="font-semibold text-slate-900 dark:text-white">{item.title}</h2><p className="mt-1 text-sm text-slate-500">{item.category} · {item.grade || "Semua jenjang"} · {lmsStatusLabel(item.status)}</p></button><span className="rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">{item.enrollmentCount} santri</span></div>{item.description && <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{item.description}</p>}{selectedCourseId === item.id && <div className="mt-5 space-y-4 border-t border-slate-100 pt-4 dark:border-white/10">
          {item.modules.map((module) => <div key={module.id} className="rounded-xl bg-slate-50 p-4 dark:bg-white/5"><h3 className="font-medium text-slate-800 dark:text-slate-100">{module.display_order + 1}. {module.title}</h3>{module.description && <p className="mt-1 text-xs text-slate-500">{module.description}</p>}<div className="mt-3 space-y-3">{module.materials.map((material) => { const done = completedMaterialIds.has(material.id); const studentNoteList = snapshot.notes.filter((note) => note.materialId === material.id); const commentList = snapshot.comments.filter((comment) => comment.materialId === material.id); return <div key={material.id} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-slate-900"><div className="flex flex-wrap items-center justify-between gap-2"><div><div className="text-sm font-medium text-slate-800 dark:text-slate-100">{material.title}</div><div className="text-xs text-slate-500">{lmsMaterialTypeLabel(material.material_type)}</div></div>{material.resource_url && <a href={material.resource_url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-indigo-700 underline dark:text-indigo-300">Buka materi</a>}</div>{material.body && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{material.body}</p>}{canTrackProgress && <div className="mt-3 space-y-2"><button type="button" disabled={busy || done} onClick={() => void markComplete(material)} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800 disabled:opacity-50 dark:border-emerald-400/20 dark:text-emerald-200"><CircleCheck className="h-3.5 w-3.5" />{done ? "Selesai" : "Tandai selesai"}</button><div className="grid gap-2 sm:grid-cols-2"><div><textarea rows={2} maxLength={3000} aria-label="Catatan pribadi" placeholder="Catatan pribadi" className={INPUT} value={noteDraft[material.id] || ""} onChange={(e) => setNoteDraft((old) => ({ ...old, [material.id]: e.target.value }))} /><button type="button" disabled={busy || !noteDraft[material.id]?.trim()} onClick={() => void addLearningRecord("note", material.id)} className="mt-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">Simpan catatan</button>{studentNoteList.slice(0,2).map((note) => <p key={note.id} className="mt-1 text-xs text-slate-500">Catatan: {note.note}</p>)}</div><div><textarea rows={2} maxLength={3000} aria-label="Komentar materi" placeholder="Komentar untuk peserta kursus" className={INPUT} value={commentDraft[material.id] || ""} onChange={(e) => setCommentDraft((old) => ({ ...old, [material.id]: e.target.value }))} /><button type="button" disabled={busy || !commentDraft[material.id]?.trim()} onClick={() => void addLearningRecord("comment", material.id)} className="mt-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">Kirim komentar</button>{commentList.slice(-2).map((comment) => <p key={comment.id} className="mt-1 text-xs text-slate-500">{comment.studentName}: {comment.comment}</p>)}</div></div></div>}</div>; })}</div></div>)}
          {!item.modules.length && <p className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500 dark:border-white/10">Belum ada modul pembelajaran.</p>}
          {canManageContent && <div className="grid gap-4 lg:grid-cols-2"><form onSubmit={saveModule} className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-white/10"><h3 className="text-sm font-semibold">Tambah modul</h3><input required maxLength={180} className={INPUT} placeholder="Nama modul" value={moduleDraft.title} onChange={(e) => setModuleDraft({ ...moduleDraft, title: e.target.value })} /><input maxLength={3000} className={INPUT} placeholder="Deskripsi" value={moduleDraft.description} onChange={(e) => setModuleDraft({ ...moduleDraft, description: e.target.value })} /><button disabled={busy} className={PRIMARY}><Plus className="h-4 w-4" />Tambah modul</button></form><form onSubmit={saveMaterial} className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-white/10"><h3 className="text-sm font-semibold">Tambah materi</h3><select required className={INPUT} value={materialDraft.moduleId} onChange={(e) => setMaterialDraft({ ...materialDraft, moduleId: e.target.value })}><option value="">Pilih modul</option>{item.modules.map((module) => <option key={module.id} value={module.id}>{module.title}</option>)}</select><input required maxLength={180} className={INPUT} placeholder="Judul materi" value={materialDraft.title} onChange={(e) => setMaterialDraft({ ...materialDraft, title: e.target.value })} /><select className={INPUT} value={materialDraft.type} onChange={(e) => setMaterialDraft({ ...materialDraft, type: e.target.value })}><option value="video">Video</option><option value="pdf">PDF</option><option value="link">Tautan</option><option value="text">Teks</option></select>{materialDraft.type === "text" ? <textarea required rows={3} maxLength={12000} className={INPUT} placeholder="Isi materi" value={materialDraft.body} onChange={(e) => setMaterialDraft({ ...materialDraft, body: e.target.value })} /> : <input type="url" required pattern="https://.*" className={INPUT} placeholder="URL HTTPS materi" value={materialDraft.url} onChange={(e) => setMaterialDraft({ ...materialDraft, url: e.target.value })} />}<button disabled={busy || !item.modules.length} className={PRIMARY}><Plus className="h-4 w-4" />Simpan materi</button></form></div>}
        </div>}</article>) : <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900">Belum ada kursus yang diterbitkan atau ditugaskan untuk akun ini.</div>}</section>
        {canManageCourses && <aside className="space-y-5">{canManageCategories && <form onSubmit={saveCategory} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><h2 className="font-semibold">Kategori kursus</h2><label className={LABEL}>Nama pilihan<input required maxLength={100} className={INPUT} value={category.name} onChange={(e) => setCategory({ ...category, name: e.target.value })} /></label><label className={LABEL}>Deskripsi<textarea required minLength={8} maxLength={1000} rows={3} className={INPUT} placeholder="Jelaskan cakupan kategori; harus berbeda dari nama pilihan." value={category.description} onChange={(e) => setCategory({ ...category, description: e.target.value })} /></label><p className="text-xs text-slate-500">Nama kategori menjadi pilihan kursus; deskripsi menjelaskan cakupan dan penggunaannya.</p><button disabled={busy || !category.name.trim() || category.description.trim().length < 8 || category.description.trim().toLocaleLowerCase("id-ID") === category.name.trim().toLocaleLowerCase("id-ID")} className={PRIMARY}><Plus className="h-4 w-4" />Simpan kategori</button></form>}
          <form onSubmit={saveCourse} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><h2 className="font-semibold">Buat kursus</h2><label className={LABEL}>Judul<input required maxLength={180} className={INPUT} value={course.title} onChange={(e) => setCourse({ ...course, title: e.target.value })} /></label><label className={LABEL}>Kategori<select required className={INPUT} value={course.categoryId} onChange={(e) => setCourse({ ...course, categoryId: e.target.value })}><option value="">Pilih kategori kursus</option>{snapshot.categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><span className="mt-1 block text-xs font-normal text-slate-500">Kategori dipilih dari katalog pesantren. Admin dapat menambahkannya pada formulir Kategori kursus.</span>{!snapshot.categories.length && <span className="mt-1 block text-xs font-normal text-amber-700">Admin pesantren perlu membuat kategori kursus sebelum kursus baru dapat disimpan.</span>}</label><label className={LABEL}>Jenjang<select className={INPUT} value={course.gradeLevelReferenceId} onChange={(e) => setCourse({ ...course, gradeLevelReferenceId: e.target.value })}><option value="">Semua jenjang</option>{snapshot.gradeLevels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><span className="mt-1 block text-xs font-normal text-slate-500">Pilih jenjang dari katalog Akademik, atau biarkan “Semua jenjang”.</span></label>{isAdmin && <label className={LABEL}>Pengajar<select required className={INPUT} value={course.instructorUserId} onChange={(e) => setCourse({ ...course, instructorUserId: e.target.value })}><option value="">Pilih pengajar</option>{snapshot.instructors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}<label className={LABEL}>Deskripsi<textarea rows={3} maxLength={5000} className={INPUT} value={course.description} onChange={(e) => setCourse({ ...course, description: e.target.value })} /></label><label className={LABEL}>Status<select className={INPUT} value={course.status} onChange={(e) => setCourse({ ...course, status: e.target.value })}><option value="draft">Draf</option><option value="published">Terbit</option></select></label><button disabled={busy || !course.categoryId || !snapshot.categories.some((item) => item.id === course.categoryId) || (isAdmin && !snapshot.instructors.length)} className={PRIMARY}><Plus className="h-4 w-4" />Simpan kursus</button></form>
          {canManageEnrollments && <form onSubmit={enrollStudent} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><h2 className="font-semibold">Tugaskan santri ke kursus</h2><select required className={INPUT} value={enrollment.courseId} onChange={(e) => setEnrollment({ ...enrollment, courseId: e.target.value })}><option value="">Pilih kursus</option>{snapshot.courses.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select><select required className={INPUT} value={enrollment.studentId} onChange={(e) => setEnrollment({ ...enrollment, studentId: e.target.value })}><option value="">Pilih santri</option>{snapshot.students.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.className || item.grade}</option>)}</select><button disabled={busy || !snapshot.students.length} className={PRIMARY}><Users className="h-4 w-4" />Tugaskan</button></form>}
          {isAdmin && selectedCourse && isRolePermissionAllowed(role, "academic.tab.schedule", user?.modulePermissions) &&
            <LmsScheduleInstructor key={selectedCourse.id} courseId={selectedCourse.id} disabled={busy || loading}
              schedules={cursor => requestLms("/api/academic/records?" + new URLSearchParams({ kind: "schedule", ...(cursor ? { cursor } : {}) }))}
              manage={item => requestLms("/api/lms/catalog/instructor-link", { method: "POST", body: JSON.stringify({ item }) })}
              onChange={refresh} />}
          {isAdmin && canManageEnrollments && <LmsClassEnrollment
            courses={snapshot.courses}
            classes={snapshot.classes}
            disabled={busy || loading}
            request={item => requestLms("/api/lms/catalog/enroll-class", { method: "POST", body: JSON.stringify({ item }) })}
            rule={item => requestLms("/api/lms/catalog/class-rule", { method: "POST", body: JSON.stringify({ item }) })}
            onApplied={async added => { setNotice(added + " santri berhasil didaftarkan."); await refresh(); }}
          />}
          {isAdmin && canManageEnrollments && <LmsEnrollmentLifecycle courses={snapshot.courses}
            disabled={busy || loading} load={loadEnrollmentHistory} save={changeEnrollmentStatus} />}
        </aside>}
      </div>}
      {visibleTab === "assessments" && <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(340px,0.78fr)]"><section className="space-y-3">{publishedAssignments.length ? publishedAssignments.map((item) => { const submission = ownSubmission(item.id); const draft = submissionsDraft[item.id] || { responseText: submission?.responseText || "", resourceUrl: submission?.resourceUrl || "" }; return <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><h2 className="font-semibold text-slate-900 dark:text-white">{item.title}</h2><p className="mt-1 text-xs text-slate-500">{snapshot.courses.find((courseItem) => courseItem.id === item.courseId)?.title} · Batas nilai {item.maxScore}{item.dueAt ? ` · Tenggat ${new Date(item.dueAt).toLocaleString("id-ID")}` : ""}</p>{item.instructions && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{item.instructions}</p>}{role === "Santri" && <div className="mt-4 space-y-3">{submission?.score != null ? <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-100">Nilai: <strong>{submission.score}</strong> / {item.maxScore}{submission.feedback && <p className="mt-1">{submission.feedback}</p>}</div> : <><textarea rows={4} maxLength={12000} className={INPUT} placeholder="Jawaban atau uraian tugas" value={draft.responseText} onChange={(e) => setSubmissionsDraft((old) => ({ ...old, [item.id]: { ...draft, responseText: e.target.value } }))} /><input type="url" pattern="https://.*" className={INPUT} placeholder="Tautan hasil (opsional, HTTPS)" value={draft.resourceUrl} onChange={(e) => setSubmissionsDraft((old) => ({ ...old, [item.id]: { ...draft, resourceUrl: e.target.value } }))} /><button type="button" disabled={busy || (!draft.responseText.trim() && !draft.resourceUrl.trim())} onClick={() => void submitAssignment(item.id)} className={PRIMARY}><FilePlus2 className="h-4 w-4" />{submission ? "Perbarui pengumpulan" : "Kumpulkan tugas"}</button></>}</div>}</article>; }) : <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900">Belum ada tugas terbit untuk kursus yang tersedia.</div>}</section>{canManageAssignments && <form onSubmit={saveAssignment} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><h2 className="font-semibold">Terbitkan tugas</h2><label className={LABEL}>Kursus<select required className={INPUT} value={assignmentDraft.courseId} onChange={(e) => setAssignmentDraft({ ...assignmentDraft, courseId: e.target.value, moduleId: "" })}><option value="">Pilih kursus</option>{classCourseOptions.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label className={LABEL}>Modul<select className={INPUT} value={assignmentDraft.moduleId} onChange={(e) => setAssignmentDraft({ ...assignmentDraft, moduleId: e.target.value })}><option value="">Umum</option>{classCourseOptions.find((item) => item.id === assignmentDraft.courseId)?.modules.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label className={LABEL}>Judul<input required maxLength={180} className={INPUT} value={assignmentDraft.title} onChange={(e) => setAssignmentDraft({ ...assignmentDraft, title: e.target.value })} /></label><label className={LABEL}>Petunjuk<textarea rows={4} maxLength={12000} className={INPUT} value={assignmentDraft.instructions} onChange={(e) => setAssignmentDraft({ ...assignmentDraft, instructions: e.target.value })} /></label><div className="grid gap-3 sm:grid-cols-2"><label className={LABEL}>Tenggat<input type="datetime-local" className={INPUT} value={assignmentDraft.dueAt} onChange={(e) => setAssignmentDraft({ ...assignmentDraft, dueAt: e.target.value })} /></label><label className={LABEL}>Nilai maksimal<input type="number" min="0" max="1000" step="any" className={INPUT} value={assignmentDraft.maxScore} onChange={(e) => setAssignmentDraft({ ...assignmentDraft, maxScore: Number(e.target.value) })} /></label></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={assignmentDraft.allowLate} onChange={(e) => setAssignmentDraft({ ...assignmentDraft, allowLate: e.target.checked })} />Izinkan pengumpulan terlambat</label><button disabled={busy || !classCourseOptions.length} className={PRIMARY}><Plus className="h-4 w-4" />Terbitkan tugas</button></form>}</div>}
      {visibleTab === "submissions" && <section className="space-y-3">{snapshot.submissions.length ? snapshot.submissions.map((item) => { const draft = gradeDraft[item.id] || { score: item.score == null ? "" : String(item.score), feedback: item.feedback || "" }; return <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">{item.assignmentTitle}</h2><p className="mt-1 text-sm text-slate-500">{canReadSubmissionRoster ? item.studentName : "Pengumpulan saya"} · dikumpulkan {new Date(item.submittedAt).toLocaleString("id-ID")}</p></div>{item.score != null && <span className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200">Nilai {item.score}</span>}</div>{item.responseText && <p className="mt-4 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">{item.responseText}</p>}{item.resourceUrl && <a href={item.resourceUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-indigo-700 underline dark:text-indigo-300">Buka tautan pengumpulan</a>}{canGradeSubmissions && <div className="mt-4 grid gap-3 sm:grid-cols-[140px_1fr_auto]"><input type="number" min="0" max={snapshot.assignments.find((assignment) => assignment.id === item.assignmentId)?.maxScore || 100} step="any" className={INPUT + " mt-0"} placeholder="Nilai" value={draft.score} onChange={(e) => setGradeDraft((old) => ({ ...old, [item.id]: { ...draft, score: e.target.value } }))} /><input className={INPUT + " mt-0"} placeholder="Umpan balik" value={draft.feedback} onChange={(e) => setGradeDraft((old) => ({ ...old, [item.id]: { ...draft, feedback: e.target.value } }))} /><button type="button" disabled={busy || draft.score === ""} onClick={() => void gradeSubmission(item)} className={PRIMARY}><CheckCircle2 className="h-4 w-4" />Simpan nilai</button></div>}{isRolePermissionAllowed(role, "lms.field.student-submission-feedback", user?.modulePermissions) && item.feedback && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5">Umpan balik: {item.feedback}</p>}</article>; }) : <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900">Belum ada tugas yang dikumpulkan.</div>}</section>}
    </>}
    </ERPSectionNavigation>
  </main>;
}
