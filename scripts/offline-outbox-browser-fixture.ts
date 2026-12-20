import { clearOfflineReferences, discardBlockedOffline, enqueueTahfidz, listOfflineEntries, offlineScopeKey, readBlockedOffline,
  enqueueOffline, readQueuedOffline, syncOfflineOperations,
  readOfflineReference, retryBlockedOffline, setOfflineDeviceEnabled, syncOfflineTahfidz, writeOfflineReference,
  replayDisposition, retryDelay, retryDelayWithJitter } from "../src/lib/offlineOutbox";
import { loadOfflineSchedule, projectOfflineSchedule, saveOfflineSchedule, scheduleAccessFingerprint } from "../src/lib/offlineAcademicSchedule";
import { describeOfflineConflict } from "../src/lib/offlineConflictReview";
import { clearOfflineTahfidzRoster, loadOfflineTahfidzRoster, saveOfflineTahfidzRoster } from "../src/lib/offlineTahfidzRoster";
import { canQueueJournal, loadOfflineJournal, saveOfflineJournal } from "../src/lib/offlineAcademicJournal";
import { canQueueAssessment, loadOfflineAssessment, saveOfflineAssessment } from "../src/lib/offlineAcademicAssessment";
import { canQueueClassAttendance, loadOfflineClassAttendance, queueOfflineClassAttendance, saveOfflineClassAttendance } from "../src/lib/offlineAcademicClassAttendance";
import { canQueueCommunicationTicket, queueCommunicationTicket } from "../src/lib/offlineCommunicationTickets";
import { loadOfflineLibraryCatalog, projectOfflineLibraryBooks, saveOfflineLibraryCatalog } from "../src/lib/offlineLibraryCatalog";
import { canQueueLibraryCirculation, loadOfflineLibraryCirculation, projectLibraryCirculation, saveOfflineLibraryCirculation, validateQueuedLibraryCirculation, withLibraryQueueLock } from "../src/lib/offlineLibraryCirculation";
import { loadOfflineLmsCatalog, projectOfflineLmsCatalog, saveOfflineLmsCatalog } from "../src/lib/offlineLmsCatalog";
import { canQueueLmsSubmission, loadOfflineLmsSubmissions, projectOfflineLmsAssignments, queueOfflineLmsSubmission, queuedLmsSubmissions, saveOfflineLmsSubmissions } from "../src/lib/offlineLmsSubmissions";
import { canQueueBoardingPermit, loadOfflinePermitStudents, projectPermitStudents, saveOfflinePermitStudents } from "../src/lib/offlineBoardingPermits";
import { canQueueBoardingDiscipline, loadOfflineDisciplineStudents, projectDisciplineStudents, saveOfflineDisciplineStudents } from "../src/lib/offlineBoardingDiscipline";
import { canReadOfflineBills, invalidateOfflineBills, loadOfflineBills, projectOfflineBills, saveOfflineBills } from "../src/lib/offlineFinanceBills";
import { canQueueFinanceExpense, clearOfflineExpenseOptions, listQueuedFinanceExpenses, loadOfflineExpenseOptions, projectExpenseOptions,
  queueFinanceExpense, saveOfflineExpenseOptions } from "../src/lib/offlineFinanceExpenses";
import { clearCbtDraft, loadCbtDraft, openCbtDraftTab, resolveCbtDraft, saveCbtDraft } from "../src/lib/offlineCbtDraft";
import React from "react";
import { createRoot } from "react-dom/client";
import { OfflineAcademicJournal } from "../src/components/OfflineAcademicJournal";
import { OfflineAcademicAssessment } from "../src/components/OfflineAcademicAssessment";
import { PayrollPph21Assistant } from "../src/components/PayrollPph21Assistant";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
async function run() {
  const scope = { tenantId: "11111111-1111-4111-8111-111111111111", actorId: "22222222-2222-4222-8222-222222222222" };
  const other = { ...scope, actorId: "33333333-3333-4333-8333-333333333333" };
  const id = crypto.randomUUID(), record = { clientRequestId: id, notes: "rahasia sintetis" };
  assert(offlineScopeKey(scope) !== offlineScopeKey(other), "scope");
  assert(replayDisposition(401) === "auth" && replayDisposition(403) === "block" && replayDisposition(503) === "retry", "status");
  assert(retryDelay(100) === 300000, "backoff bound");
  assert(retryDelayWithJitter(1, 0) === 1500 && retryDelayWithJitter(1, 1) === 2000
    && retryDelayWithJitter(100, 1) === 300000, "jitter bounds");
  setOfflineDeviceEnabled(scope, true);
  const expenseUser = { uid: scope.actorId, tenantId: scope.tenantId, role: "Pegawai" as const, unitId: "unit-a",
    modulePermissions: { finance: true, "finance.tab.expenses": true, "finance.field.expense-requests": true,
      "finance.action.submit-expense": true } };
  const unit = crypto.randomUUID(), category = crypto.randomUUID(), expenseId = crypto.randomUUID();
  assert(canQueueFinanceExpense(expenseUser), "expense permission");
  assert(!canQueueFinanceExpense({ ...expenseUser, modulePermissions: { ...expenseUser.modulePermissions, "finance.action.submit-expense": false } }), "expense permission revoked");
  assert(projectExpenseOptions([{ id: unit, name: "Unit", extra: "private" }, { id: "bad", name: "Bad" }]).length === 1, "expense projection");
  await saveOfflineExpenseOptions(expenseUser, [{ id: unit, name: "Unit" }], [{ id: category, name: "Kategori" }]);
  assert((await loadOfflineExpenseOptions(expenseUser))?.units[0].id === unit, "expense reference");
  assert(await loadOfflineExpenseOptions({ ...expenseUser, uid: other.actorId }) === null, "expense account isolation");
  assert(await loadOfflineExpenseOptions({ ...expenseUser, unitId: "unit-b" }) === null, "expense unit isolation");
  await queueFinanceExpense(expenseUser, expenseId, { unitId: unit, categoryReferenceId: category, description: "Uji",
    amount: 100, expenseDate: "2027-01-01" });
  assert((await readQueuedOffline(other, "finance-expense")).length === 0, "expense queue isolation");
  const expenseQueue = await listQueuedFinanceExpenses(expenseUser);
  assert(expenseQueue.length === 1 && expenseQueue[0].id === expenseId && expenseQueue[0].amount === 100
    && expenseQueue[0].category === "Kategori" && expenseQueue[0].state === "pending", "expense queue projection");
  assert((await listQueuedFinanceExpenses({ ...expenseUser, uid: other.actorId })).length === 0
    && (await listQueuedFinanceExpenses({ ...expenseUser, unitId: "unit-b" })).length === 0
    && (await listQueuedFinanceExpenses({ ...expenseUser, modulePermissions: { ...expenseUser.modulePermissions, "finance.field.expense-requests": false } })).length === 0,
  "expense queue projection scope");
  await syncOfflineOperations(scope, async (kind, payload) => {
    assert(kind === "finance-expense" && payload.clientRequestId === expenseId && payload.amount === 100, "expense replay");
    return 201;
  });
  assert((await readQueuedOffline(scope, "finance-expense")).length === 0, "expense acknowledged");
  assert((await listQueuedFinanceExpenses(expenseUser)).length === 0, "expense queue projection acknowledged");
  await clearOfflineExpenseOptions(expenseUser);
  assert(await loadOfflineExpenseOptions(expenseUser) === null, "expense reference cleared");
  const tab = await openCbtDraftTab();
  assert(tab, "CBT draft tab lock");
  const duplicated = await openCbtDraftTab();
  assert(duplicated && duplicated.id !== tab.id, "duplicated tabs isolate drafts");
  const attemptId = crypto.randomUUID(), questionId = crypto.randomUUID();
  await saveCbtDraft(scope, attemptId, tab.id, {}, { [questionId]: 1 }, Date.now() + 60000);
  const draft = await loadCbtDraft(scope, attemptId, tab.id);
  assert(resolveCbtDraft({}, draft).state === "restore", "restore unsynced CBT draft");
  assert(resolveCbtDraft({ [questionId]: 1 }, draft).state === "synced", "CBT response replay");
  assert(resolveCbtDraft({ [questionId]: 0 }, draft).state === "conflict", "CBT remote change detected");
  assert(await loadCbtDraft(other, attemptId, tab.id) === null, "CBT draft account isolation");
  assert(await loadCbtDraft(scope, attemptId, duplicated.id) === null, "CBT draft tab isolation");
  await clearCbtDraft(scope, attemptId, tab.id);
  assert(await loadCbtDraft(scope, attemptId, tab.id) === null, "CBT draft removed");
  tab.close(); duplicated.close();
  await writeOfflineReference(scope, "tahfidz-roster", [{ name: "Santri sintetis" }]);
  assert((await readOfflineReference<any[]>(scope, "tahfidz-roster"))?.[0].name === "Santri sintetis", "reference");
  assert(await readOfflineReference(other, "tahfidz-roster") === null, "reference isolation");
  await writeOfflineReference(scope, "hris-attendance:2026-11-01", { employees: [] }, Date.now() - 1);
  assert(await readOfflineReference(scope, "hris-attendance:2026-11-01") === null, "staff reference expiry");
  const teacher = { tenantId: scope.tenantId, uid: scope.actorId, role: "Ustadz" as const,
    unitId: "unit-a", organizationUnitId: "org-a", modulePermissions: { "academic.tab.schedule": true } };
  const attendanceUser = { ...teacher, modulePermissions: { "academic.tab.attendance": true,
    "academic.field.attendance-roster": true, "academic.action.record-attendance": true } };
  const attendanceStudent = crypto.randomUUID();
  const attendanceInput = { date: "2026-11-01", classId: "KELAS-A", className: "Kelas A", revision: 3, locked: false,
    students: [{ id: attendanceStudent, name: "Santri Uji", status: null },
      { id: crypto.randomUUID(), name: "Sudah Dicatat", status: "Hadir" as const }] };
  assert(canQueueClassAttendance(attendanceUser), "class attendance permission");
  await saveOfflineClassAttendance(attendanceUser, attendanceInput);
  const classRef = await loadOfflineClassAttendance(attendanceUser);
  assert(classRef?.students.length === 1 && classRef.students[0].id === attendanceStudent && classRef.revision === 3, "unmarked class projection");
  assert(await loadOfflineClassAttendance({ ...attendanceUser, uid: other.actorId }) === null, "class account isolation");
  assert(await loadOfflineClassAttendance({ ...attendanceUser, unitId: "unit-b" }) === null, "class unit isolation");
  assert(await loadOfflineClassAttendance({ ...attendanceUser, modulePermissions: { ...attendanceUser.modulePermissions,
    "academic.action.record-attendance": false } }) === null, "class permission revoked");
  const queuedClass = await Promise.allSettled([
    queueOfflineClassAttendance(attendanceUser, { [attendanceStudent]: "Hadir" }),
    queueOfflineClassAttendance(attendanceUser, { [attendanceStudent]: "Izin" }),
  ]);
  assert(queuedClass.filter(r => r.status === "fulfilled").length === 1, "class concurrent queue lock");
  const classQueue = await readQueuedOffline(scope, "academic-class-attendance");
  assert(classQueue.length === 1 && classQueue[0].record.requestId === classQueue[0].record.clientRequestId
    && classQueue[0].record.revision === 3, "class stable request and revision");
  await syncOfflineOperations(scope, async kind => { assert(kind === "academic-class-attendance", "class routing"); return 409; });
  assert((await readQueuedOffline(scope, "academic-class-attendance"))[0].state === "blocked", "class conflict held");
  await discardBlockedOffline(scope, classQueue[0].id);
  const schedule = [{ id: "schedule-1", subject: "Matematika", day: "Senin", time: "07:00 - 08:00",
    className: "A", teacherName: "Pengajar", room: "R1", organizationUnitName: "Unit A", secret: "jangan simpan" }];
  assert(!("secret" in projectOfflineSchedule(schedule)[0]), "schedule projection");
  await saveOfflineSchedule(teacher, schedule, true);
  const saved = await loadOfflineSchedule(teacher);
  assert(saved?.partial && saved.rows[0].subject === "Matematika", "schedule cache");
  assert(await loadOfflineSchedule({ ...teacher, uid: other.actorId }) === null, "schedule isolation");
  assert(await loadOfflineSchedule({ ...teacher, unitId: "unit-b" }) === null, "schedule unit change");
  assert(await loadOfflineSchedule({ ...teacher, organizationUnitId: "org-b" }) === null, "schedule organization change");
  assert(await loadOfflineSchedule({ ...teacher, modulePermissions: { "academic.tab.schedule": false } }) === null, "schedule permission revoked");
  assert(scheduleAccessFingerprint({ ...teacher, modulePermissions: { b: true, a: false } })
    === scheduleAccessFingerprint({ ...teacher, modulePermissions: { a: false, b: true } }), "stable permissions");
  const assessor = { ...teacher, modulePermissions: { "academic.tab.assessment": true,
    "academic.field.student-roster": true, "academic.action.write-assessment": true } };
  const studentId = crypto.randomUUID(), subjectId = crypto.randomUUID(), typeId = crypto.randomUUID();
  const assessmentData = { unitsEnabled: false, threshold: 75, partial: true,
    students: [{ id: studentId, name: "Santri Uji", className: "VII", privateNote: "rahasia" }],
    teachers: [], subjects: [{ id: subjectId, name: "Matematika" }], types: [{ id: typeId, name: "Kuis" }], rules: [] };
  assert(canQueueAssessment(assessor), "assessment permission");
  await saveOfflineAssessment(assessor, assessmentData);
  const assessmentRef = await loadOfflineAssessment(assessor);
  assert(assessmentRef?.partial && assessmentRef.threshold === 75 && assessmentRef.students[0].id === studentId
    && !("privateNote" in assessmentRef.students[0]), "assessment projection");
  assert(await loadOfflineAssessment({ ...assessor, uid: other.actorId }) === null, "assessment isolation");
  assert(await loadOfflineAssessment({ ...assessor, modulePermissions: { ...assessor.modulePermissions, "academic.action.write-assessment": false } }) === null, "assessment permission revoked");
  const assessmentId = crypto.randomUUID();
  await enqueueOffline(scope, assessmentId, "academic-assessment", { clientRequestId: assessmentId, studentId });
  let assessmentSent = 0;
  await syncOfflineOperations(scope, async (kind, payload) => {
    if (kind === "academic-assessment") { assert(payload.clientRequestId === assessmentId, "assessment replay identity"); assessmentSent++; }
    return 200;
  });
  assert(assessmentSent === 1, "assessment replay");
  const permitUser = { ...teacher, linkedSantriId: "student-link", modulePermissions: {
    "boarding.tab.permits": true, "boarding.action.request-permit": true,
  } };
  const student = { id: "44444444-4444-4444-8444-444444444444", name: "Santri Uji", nis: "001", roomId: null, privateNote: "rahasia" };
  assert(canQueueBoardingPermit(permitUser) && !canQueueBoardingPermit({ ...permitUser,
    modulePermissions: { ...permitUser.modulePermissions, "boarding.action.request-permit": false } }), "permit permission");
  assert(!("privateNote" in projectPermitStudents([student])[0]), "permit projection");
  await saveOfflinePermitStudents(permitUser, [student]);
  assert((await loadOfflinePermitStudents(permitUser))?.students[0].name === "Santri Uji", "permit cache");
  assert(await loadOfflinePermitStudents({ ...permitUser, uid: other.actorId }) === null, "permit isolation");
  assert(await loadOfflinePermitStudents({ ...permitUser, linkedSantriId: "changed" }) === null, "permit link change");
  assert(await loadOfflinePermitStudents({ ...permitUser, modulePermissions: { ...permitUser.modulePermissions, "boarding.tab.permits": false } }) === null, "permit permission revoked");
  const permitId = crypto.randomUUID();
  await enqueueOffline(scope, permitId, "boarding-permit", { clientRequestId: permitId, studentId: student.id, reason: "Uji" });
  let permitSent = 0;
  await syncOfflineOperations(scope, async (kind, payload) => {
    if (kind === "boarding-permit") { assert(payload.clientRequestId === permitId, "permit request id"); permitSent++; }
    return 200;
  });
  assert(permitSent === 1, "permit replay");
  const disciplineUser = { ...teacher, modulePermissions: {
    "boarding.tab.discipline": true, "boarding.action.record-discipline": true,
  } };
  assert(canQueueBoardingDiscipline(disciplineUser), "discipline permission");
  assert(!canQueueBoardingDiscipline({ ...disciplineUser, role: "Santri" }), "discipline role");
  assert(!canQueueBoardingDiscipline({ ...disciplineUser, modulePermissions: {
    ...disciplineUser.modulePermissions, "boarding.action.record-discipline": false } }), "discipline action revoked");
  assert(!("nis" in projectDisciplineStudents([student])[0]) && !("privateNote" in projectDisciplineStudents([student])[0]), "discipline projection");
  assert(projectDisciplineStudents([{ ...student, id: "invalid" }]).length === 0, "discipline invalid identity");
  await saveOfflineDisciplineStudents(disciplineUser, [student]);
  assert((await loadOfflineDisciplineStudents(disciplineUser))?.students[0].id === student.id, "discipline cache");
  assert(await loadOfflineDisciplineStudents({ ...disciplineUser, uid: other.actorId }) === null, "discipline account isolation");
  assert(await loadOfflineDisciplineStudents({ ...disciplineUser, organizationUnitId: "org-b" }) === null, "discipline unit isolation");
  assert(await loadOfflineDisciplineStudents({ ...disciplineUser, modulePermissions: {
    ...disciplineUser.modulePermissions, "boarding.tab.discipline": false } }) === null, "discipline permission revoked");
  await saveOfflineDisciplineStudents(disciplineUser, Array.from({ length: 501 }, () => student));
  assert((await loadOfflineDisciplineStudents(disciplineUser))?.partial, "discipline bound");
  const disciplineId = crypto.randomUUID();
  await enqueueOffline(scope, disciplineId, "boarding-discipline", { clientRequestId: disciplineId, studentId: student.id, offense: "Uji" });
  let disciplineSent = 0;
  await syncOfflineOperations(scope, async (kind, payload) => {
    if (kind === "boarding-discipline") { assert(payload.clientRequestId === disciplineId, "discipline request id"); disciplineSent++; }
    return 200;
  });
  assert(disciplineSent === 1, "discipline replay");
  const financeUser = { ...teacher, role: "Admin" as const, modulePermissions: {
    "finance.tab.bills": true, "finance.field.student-billing": true,
  } };
  const bill = { id: "55555555-5555-4555-8555-555555555555", santriName: "Santri Uji", type: "SPP",
    period: "Desember", amount: 100000, paidAmount: 20000, status: "partial", dueDate: "2026-12-31",
    unitName: "SMP", proofFile: "private.pdf", receiptNo: "secret" };
  assert(canReadOfflineBills(financeUser) && !canReadOfflineBills({ ...financeUser,
    modulePermissions: { ...financeUser.modulePermissions, "finance.field.student-billing": false } }), "bill permission");
  assert(!("proofFile" in projectOfflineBills([bill])[0]) && !("receiptNo" in projectOfflineBills([bill])[0]), "bill projection");
  assert(projectOfflineBills([{ ...bill, paidAmount: 200000 }, { ...bill, amount: NaN }]).length === 0, "bill invalid amounts");
  await saveOfflineBills(financeUser, [bill]);
  assert((await loadOfflineBills(financeUser))?.bills[0].amount === 100000, "bill cache");
  assert(await loadOfflineBills({ ...financeUser, uid: other.actorId }) === null, "bill account isolation");
  assert(await loadOfflineBills({ ...financeUser, organizationUnitId: "org-b" }) === null, "bill unit isolation");
  assert(await loadOfflineBills({ ...financeUser, modulePermissions: { ...financeUser.modulePermissions, "finance.tab.bills": false } }) === null, "bill access revoked");
  await Promise.all([saveOfflineBills(financeUser, [bill]), invalidateOfflineBills(financeUser)]);
  assert(await loadOfflineBills(financeUser) === null, "bill invalidation follows pending cache writes");
  const tahfidzUser = { ...teacher, modulePermissions: { "tahfidz.action.record-setoran": true } };
  await saveOfflineTahfidzRoster(tahfidzUser, [{ id: "student-1", name: "Santri Uji", nis: "001", halaqahId: "group-1", privateNote: "jangan simpan" }]);
  const tahfidzRoster = await loadOfflineTahfidzRoster(tahfidzUser);
  assert(tahfidzRoster?.[0].name === "Santri Uji" && !("privateNote" in tahfidzRoster[0]), "Tahfidz projection");
  assert(await loadOfflineTahfidzRoster({ ...tahfidzUser, uid: other.actorId }) === null, "Tahfidz account isolation");
  assert(await loadOfflineTahfidzRoster({ ...tahfidzUser, unitId: "unit-b" }) === null, "Tahfidz unit change");
  assert(await loadOfflineTahfidzRoster({ ...tahfidzUser, organizationUnitId: "org-b" }) === null, "Tahfidz organization change");
  assert(await loadOfflineTahfidzRoster({ ...tahfidzUser, modulePermissions: { "tahfidz.action.record-setoran": false } }) === null, "Tahfidz permission revoked");
  assert(await loadOfflineTahfidzRoster({ ...tahfidzUser, modulePermissions: { ...tahfidzUser.modulePermissions, "tahfidz.field.student": false } }) === null, "Tahfidz field scope changed");
  await clearOfflineTahfidzRoster(tahfidzUser);
  assert(await loadOfflineTahfidzRoster(tahfidzUser) === null, "Tahfidz cache cleared");
  const librarian = { ...teacher, modulePermissions: { "library.tab.catalog": true } };
  const books = [{ id: "book-1", title: "Buku Uji", author: "Penulis", category: "Fikih", categoryReferenceId: "cat-1",
    isbn: "123", shelf: "A1", totalCopies: 4, availableCopies: 3, studentName: "jangan simpan" }];
  assert(!("studentName" in projectOfflineLibraryBooks(books)[0]), "library projection");
  await saveOfflineLibraryCatalog(librarian, books);
  assert((await loadOfflineLibraryCatalog(librarian))?.books[0].title === "Buku Uji", "library cache");
  assert(await loadOfflineLibraryCatalog({ ...librarian, uid: other.actorId }) === null, "library isolation");
  assert(await loadOfflineLibraryCatalog({ ...librarian, modulePermissions: { "library.tab.catalog": false } }) === null, "library permission revoked");
  await saveOfflineLibraryCatalog(librarian, Array.from({ length: 501 }, () => books[0]));
  const libraryCache = await loadOfflineLibraryCatalog(librarian);
  assert(libraryCache?.partial && libraryCache.books.length === 500, "library bound");
  const circulationUser = { ...teacher, modulePermissions: { "library.tab.circulation": true,
    "library.field.circulation-roster": true, "library.action.manage-circulation": true } };
  const circulation = { id: "loan-1", bookId: "book-1", bookTitle: "Buku Uji", studentId: "student-1",
    student: "Santri Uji", nis: "001", borrowDate: "2026-11-01", dueDate: "2026-11-15", status: "Active", secret: "jangan simpan" };
  const circulationData = { businessDate: "2026-11-02", books, students: [{ id: "student-1", name: "Santri Uji", nis: "001", secret: "jangan simpan" }],
    circulations: [circulation, { ...circulation, id: "returned", status: "Returned" }] };
  assert(canQueueLibraryCirculation(circulationUser), "circulation permission");
  assert(!canQueueLibraryCirculation({ ...circulationUser, modulePermissions: { ...circulationUser.modulePermissions,
    "library.field.circulation-roster": false } }), "circulation roster permission");
  const projection = projectLibraryCirculation(circulationData);
  assert(projection.circulations.length === 1 && !("secret" in projection.students[0])
    && !("secret" in projection.circulations[0]), "circulation projection");
  const rejects = (operation: () => void) => { try { operation(); return false; } catch { return true; } };
  const checkout = { bookId: "book-1", studentId: "student-1", borrowedOn: "2026-11-02", dueOn: "2026-11-16" };
  validateQueuedLibraryCirculation(projection, "checkout", checkout, []);
  assert(rejects(() => validateQueuedLibraryCirculation(projection, "checkout", checkout,
    [{ action: "checkout", payload: checkout }])), "duplicate checkout blocked");
  assert(rejects(() => validateQueuedLibraryCirculation(projection, "checkout", { ...checkout, studentId: "other" }, [])), "unknown student blocked");
  assert(rejects(() => validateQueuedLibraryCirculation(projection, "checkout", { ...checkout, dueOn: "2027-11-16" }, [])), "due date bound");
  const returned = { circulationId: "loan-1", returnedOn: "2026-11-02" };
  validateQueuedLibraryCirculation(projection, "return", returned, []);
  assert(rejects(() => validateQueuedLibraryCirculation(projection, "return", returned,
    [{ action: "return", payload: returned }])), "duplicate return blocked");
  assert(rejects(() => validateQueuedLibraryCirculation(projection, "return", { ...returned, returnedOn: "2026-10-01" }, [])), "return date bound");
  await saveOfflineLibraryCirculation(circulationUser, circulationData);
  assert((await loadOfflineLibraryCirculation(circulationUser))?.circulations[0].id === "loan-1", "circulation cache");
  assert(await loadOfflineLibraryCirculation({ ...circulationUser, uid: other.actorId }) === null, "circulation isolation");
  assert(await loadOfflineLibraryCirculation({ ...circulationUser, unitId: "unit-b" }) === null, "circulation unit change");
  assert(await loadOfflineLibraryCirculation({ ...circulationUser, modulePermissions: { ...circulationUser.modulePermissions,
    "library.action.manage-circulation": false } }) === null, "circulation permission revoked");
  let inside = 0, maxInside = 0;
  await Promise.all(Array.from({ length: 4 }, () => withLibraryQueueLock(scope, async () => {
    inside++; maxInside = Math.max(maxInside, inside);
    await new Promise(resolve => setTimeout(resolve, 10)); inside--;
  })));
  assert(maxInside === 1, "circulation queue serialized");
  const loanRequest = crypto.randomUUID();
  await enqueueOffline(scope, loanRequest, "library-circulation", { clientRequestId: loanRequest, action: "checkout",
    payload: { clientRequestId: loanRequest, bookId: "book-1", studentId: "student-1" } });
  await syncOfflineOperations(scope, async (kind, record) => {
    assert(kind === "library-circulation" && record.action === "checkout", "circulation replay routing"); return 201;
  });
  assert((await listOfflineEntries(scope)).length === 0, "circulation acknowledged");
  const lmsUser = { ...teacher, modulePermissions: { "lms.tab.courses": true } };
  const courses = [{ id: "course-1", title: "Fikih", grade: "Kelas A", category: "Diniyah", status: "published",
    modules: [{ materials: ["private"] }], studentName: "jangan simpan" }];
  assert(!("modules" in projectOfflineLmsCatalog(courses)[0]) && !("studentName" in projectOfflineLmsCatalog(courses)[0]), "LMS projection");
  await saveOfflineLmsCatalog(lmsUser, courses);
  assert((await loadOfflineLmsCatalog(lmsUser))?.courses[0].title === "Fikih", "LMS cache");
  assert(await loadOfflineLmsCatalog({ ...lmsUser, uid: other.actorId }) === null, "LMS isolation");
  assert(await loadOfflineLmsCatalog({ ...lmsUser, unitId: "unit-b" }) === null, "LMS unit change");
  assert(await loadOfflineLmsCatalog({ ...lmsUser, modulePermissions: { "lms.tab.courses": false } }) === null, "LMS permission revoked");
  await saveOfflineLmsCatalog(lmsUser, Array.from({ length: 501 }, () => courses[0]));
  const lmsCache = await loadOfflineLmsCatalog(lmsUser);
  assert(lmsCache?.partial && lmsCache.courses.length === 500, "LMS bound");
  const learner = { ...teacher, role: "Santri" as const, modulePermissions: { lms: true } };
  const assignment = { id: crypto.randomUUID(), title: "Tugas uji", instructions: "Uraikan", status: "published", secret: "private" };
  assert(canQueueLmsSubmission(learner) && !canQueueLmsSubmission(teacher), "LMS offline role");
  assert(projectOfflineLmsAssignments([assignment], [{ assignmentId: assignment.id }]).length === 0, "existing submission excluded");
  assert(!("secret" in projectOfflineLmsAssignments([assignment], [])[0]), "LMS assignment projection");
  await saveOfflineLmsSubmissions(learner, [assignment], []);
  assert((await loadOfflineLmsSubmissions(learner))?.assignments[0].id === assignment.id, "LMS assignment cache");
  assert(await loadOfflineLmsSubmissions({ ...learner, uid: other.actorId }) === null, "LMS assignment isolation");
  assert(await loadOfflineLmsSubmissions({ ...learner, modulePermissions: { lms: false } }) === null, "LMS assignment permission");
  const submissions = await Promise.allSettled([
    queueOfflineLmsSubmission(learner, assignment.id, "Jawaban pertama"),
    queueOfflineLmsSubmission(learner, assignment.id, "Jawaban bersamaan")
  ]);
  assert(submissions.filter(s => s.status === "fulfilled").length === 1, "LMS concurrent duplicate prevented");
  assert((await queuedLmsSubmissions(learner))[assignment.id] === "pending", "LMS queued state restored");
  assert(Object.keys(await queuedLmsSubmissions({ ...learner, uid: other.actorId })).length === 0, "LMS queue isolation");
  await queueOfflineLmsSubmission({ ...learner, modulePermissions: { lms: false } }, assignment.id, "Ditolak")
    .then(() => { throw new Error("LMS permission bypass"); }, () => {});
  await syncOfflineOperations(scope, async (kind, record) => {
    assert(kind === "lms-submission" && record.assignmentId === assignment.id, "LMS submission replay"); return 201;
  });
  assert((await listOfflineEntries(scope)).length === 0, "LMS submission acknowledged");
  assert((await queuedLmsSubmissions(learner))[assignment.id] === "queued", "LMS acknowledgement keeps local marker");
  await queueOfflineLmsSubmission(learner, assignment.id, "Jawaban ulang")
    .then(() => { throw new Error("LMS repeated submission after acknowledgement"); }, () => {});
  await saveOfflineLmsSubmissions(learner, [assignment], [{ assignmentId: assignment.id }]);
  assert((await loadOfflineLmsSubmissions(learner))?.assignments.length === 0, "LMS online refresh removes submitted assignment");
  assert(canQueueJournal(teacher), "journal permission");
  await saveOfflineJournal(teacher, { unitsEnabled: true, unitId: "unit-a", unitName: "Unit A",
    classes: [{ id: "class-a", name: "Kelas A", organizationUnitId: "unit-a", secret: "private" },
      { id: "class-b", name: "Kelas B", organizationUnitId: "unit-b" }],
    subjects: [{ id: "subject-a", name: "Fikih" }],
    teachers: [{ id: scope.actorId, name: "Pengajar", organizationUnitId: "unit-a" }], moreClasses: true });
  const journal = await loadOfflineJournal(teacher);
  assert(journal?.partial && journal.classes.length === 1 && !("secret" in journal.classes[0]), "journal projection");
  assert(await loadOfflineJournal({ ...teacher, uid: other.actorId }) === null, "journal isolation");
  assert(await loadOfflineJournal({ ...teacher, unitId: "unit-b" }) === null, "journal unit change");
  assert(await loadOfflineJournal({ ...teacher, organizationUnitId: "org-b" }) === null, "journal organization change");
  assert(await loadOfflineJournal({ ...teacher, modulePermissions: { "academic.action.write-journal": false } }) === null, "journal permission revoked");
  const host = document.createElement("div"); document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(OfflineAcademicJournal, { user: teacher as any }));
  for (let i = 0; i < 100 && !host.querySelector("form"); i++) await new Promise(resolve => setTimeout(resolve, 20));
  const form = host.querySelector("form");
  assert(form, "offline journal form");
  const selects = [...form.querySelectorAll("select")];
  assert(selects.length === 2 && !form.textContent?.includes("Kelas B"), "offline journal choices");
  for (const [select, value] of [[selects[0], "class-a"], [selects[1], "subject-a"]] as const) {
    select.value = value; select.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const topic = form.querySelector("textarea")!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(topic, "Materi sintetis");
  topic.dispatchEvent(new Event("input", { bubbles: true }));
  form.requestSubmit();
  for (let i = 0; i < 100 && !(await listOfflineEntries(scope)).length; i++) await new Promise(resolve => setTimeout(resolve, 20));
  const journalQueue = await readQueuedOffline(scope, "academic-journal");
  assert(journalQueue.length === 1 && journalQueue[0].record.topic === "Materi sintetis", "offline journal form submission");
  await syncOfflineOperations(scope, async kind => { assert(kind === "academic-journal", "journal form routing"); return 201; });
  root.unmount(); host.remove();
  const gradeHost = document.createElement("div"); document.body.appendChild(gradeHost);
  const gradeRoot = createRoot(gradeHost);
  gradeRoot.render(React.createElement(OfflineAcademicAssessment, { user: assessor as any }));
  for (let i = 0; i < 100 && !gradeHost.querySelector("form"); i++) await new Promise(resolve => setTimeout(resolve, 20));
  const gradeForm = gradeHost.querySelector("form");
  assert(gradeForm, "offline assessment form");
  for (const [index, value] of [[0, studentId], [1, subjectId], [2, typeId]] as const) {
    const select = gradeForm.querySelectorAll("select")[index];
    select.value = value; select.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  const gradeInput = gradeForm.querySelector("input")!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(gradeInput, "88");
  gradeInput.dispatchEvent(new Event("input", { bubbles: true }));
  await new Promise(resolve => setTimeout(resolve, 30));
  gradeForm.requestSubmit();
  for (let i = 0; i < 100 && !(await listOfflineEntries(scope)).length; i++) await new Promise(resolve => setTimeout(resolve, 20));
  const gradeQueue = await readQueuedOffline(scope, "academic-assessment");
  assert(gradeQueue.length === 1 && gradeQueue[0].record.studentId === studentId
    && gradeQueue[0].record.expectedClassName === "VII" && gradeQueue[0].record.score === "88", "assessment form queue");
  await syncOfflineOperations(scope, async kind => { assert(kind === "academic-assessment", "assessment route"); return 201; });
  gradeRoot.unmount(); gradeHost.remove();
  const taxHost = document.createElement("div"); document.body.append(taxHost);
  const taxRoot = createRoot(taxHost); let appliedTax = "";
  taxRoot.render(React.createElement(PayrollPph21Assistant, {
    employees: [{ id: "emp-1", full_name: "Pegawai Uji", employee_number: "P01" }], selectedIds: ["emp-1"],
    onApply: (_id: string, tax: string) => { appliedTax = tax; },
  }));
  for (let i = 0; i < 100 && !taxHost.querySelector("select"); i++) await new Promise(resolve => setTimeout(resolve, 20));
  const taxSelects = taxHost.querySelectorAll("select");
  const taxChange = (el: HTMLSelectElement, value: string) => { el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); };
  taxChange(taxSelects[0], "emp-1"); taxChange(taxSelects[1], "TK/0"); taxChange(taxSelects[2], "last");
  const taxInput = taxHost.querySelector("input")!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(taxInput, "5500000");
  taxInput.dispatchEvent(new Event("input", { bubbles: true }));
  await new Promise(resolve => setTimeout(resolve, 50));
  (taxHost.querySelector('input[type="checkbox"]') as HTMLInputElement).click();
  await new Promise(resolve => setTimeout(resolve, 50));
  (taxHost.querySelector("button") as HTMLButtonElement).click();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert(Boolean(taxHost.querySelector('[role="alert"]')) && !appliedTax, "payroll final period blocked");
  taxChange(taxSelects[2], "regular"); await new Promise(resolve => setTimeout(resolve, 50));
  (taxHost.querySelector('input[type="checkbox"]') as HTMLInputElement).click();
  await new Promise(resolve => setTimeout(resolve, 50));
  (taxHost.querySelector("button") as HTMLButtonElement).click(); await new Promise(resolve => setTimeout(resolve, 50));
  const applyTax = taxHost.querySelectorAll("button")[1] as HTMLButtonElement;
  assert(Boolean(applyTax), "payroll estimate preview"); applyTax.click();
  assert(appliedTax === "13750", "payroll estimate application"); taxRoot.unmount(); taxHost.remove();
  await enqueueTahfidz(scope, id, record);
  assert((await listOfflineEntries(other)).length === 0, "queue isolation");
  const stored = await new Promise<any>((resolve, reject) => {
    const db = indexedDB.open("erp4-offline-v1", 2);
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const transaction = db.result.transaction("entries", "readonly");
      const get = transaction.objectStore("entries").get(id);
      get.onsuccess = () => resolve(get.result);
      transaction.oncomplete = () => db.result.close();
    };
  });
  assert(stored.ciphertext instanceof ArrayBuffer && !JSON.stringify(stored).includes("rahasia sintetis"), "encrypted");
  const applied = new Set<string>(); let calls = 0;
  const send = async (r: Record<string, unknown>) => {
    calls++; applied.add(String(r.clientRequestId));
    if (calls === 1) throw new Error("ack lost");
    return 201;
  };
  await Promise.all([syncOfflineTahfidz(scope, send), syncOfflineTahfidz(scope, send)]);
  assert(calls === 1 && applied.size === 1, "concurrent claim");
  const later = crypto.randomUUID();
  await enqueueTahfidz(scope, later, { clientRequestId: later });
  await syncOfflineTahfidz(scope, send);
  assert(Number(calls) === 1, "later write cannot overtake delayed retry");
  await new Promise(resolve => setTimeout(resolve, 2200));
  await syncOfflineTahfidz(scope, send);
  assert(Number(calls) === 3 && Number(applied.size) === 2 && (await listOfflineEntries(scope)).length === 0, "ordered idempotent retry");
  const retryScope = { tenantId: scope.tenantId, actorId: crypto.randomUUID() };
  setOfflineDeviceEnabled(retryScope, true);
  const retryIds = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  await enqueueOffline(retryScope, retryIds[0], "tahfidz", { clientRequestId: retryIds[0] });
  await enqueueOffline(retryScope, retryIds[1], "tahsin", { clientRequestId: retryIds[1] });
  await enqueueOffline(retryScope, retryIds[2], "hris-attendance", { clientRequestId: retryIds[2] });
  const retryCalls: string[] = [];
  await Promise.all(Array.from({ length: 4 }, () => syncOfflineOperations(retryScope, async (kind, payload) => {
    retryCalls.push(String(payload.clientRequestId));
    return kind === "tahfidz" ? 503 : 201;
  })));
  assert(retryCalls.filter(id => id === retryIds[0]).length === 1 && !retryCalls.includes(retryIds[1])
    && retryCalls.includes(retryIds[2]), "transient failure holds its lane while unrelated domains synchronize");
  assert((await listOfflineEntries(retryScope)).length === 2, "retry retains ordered lane");
  await new Promise(resolve => setTimeout(resolve, 2200));
  const recovered: string[] = [];
  await syncOfflineOperations(retryScope, async (_kind, payload) => { recovered.push(String(payload.clientRequestId)); return 201; });
  assert(recovered.join() === retryIds.slice(0, 2).join() && (await listOfflineEntries(retryScope)).length === 0,
    "recovered lane resumes in order");
  setOfflineDeviceEnabled(retryScope, false);
  const selectiveScope = { tenantId: scope.tenantId, actorId: crypto.randomUUID() };
  setOfflineDeviceEnabled(selectiveScope, true);
  const selectiveStaffId = crypto.randomUUID(), tahfidzId = crypto.randomUUID();
  await enqueueOffline(selectiveScope, selectiveStaffId, "hris-attendance", { clientRequestId: selectiveStaffId });
  await enqueueOffline(selectiveScope, tahfidzId, "tahfidz", { clientRequestId: tahfidzId });
  await syncOfflineTahfidz(selectiveScope, async () => 201);
  const remaining = await listOfflineEntries(selectiveScope);
  assert(remaining.length === 1 && remaining[0].id === selectiveStaffId && remaining[0].attempts === 0,
    "selective sender leaves unrelated entries untouched");
  await syncOfflineOperations(selectiveScope, async () => 201);
  setOfflineDeviceEnabled(selectiveScope, false);
  const blocked = crypto.randomUUID();
  await enqueueTahfidz(scope, blocked, { clientRequestId: blocked });
  await syncOfflineTahfidz(scope, async () => 403);
  assert((await listOfflineEntries(scope))[0].state === "blocked", "conflict blocked");
  await retryBlockedOffline(other, blocked);
  assert((await listOfflineEntries(scope))[0].state === "blocked", "retry isolation");
  await retryBlockedOffline(scope, blocked);
  await syncOfflineTahfidz(scope, async () => 409);
  assert((await listOfflineEntries(scope))[0].blockReason === "conflict", "conflict reason");
  assert(await readBlockedOffline(other, blocked) === null, "blocked review scope isolation");
  const blockedReview = await readBlockedOffline(scope, blocked);
  assert(blockedReview?.kind === "tahfidz" && blockedReview.record.clientRequestId === blocked, "blocked review decrypts own entry");
  const safeReview = describeOfflineConflict("boarding-attendance", {
    attendanceDate: "2026-11-01", studentId: "private", notes: "private",
  });
  assert(safeReview.date === "2026-11-01" && !JSON.stringify(safeReview).includes("private"), "review excludes private fields");
  assert(describeOfflineConflict("hris-attendance", { workDate: "2026-02-30" }).date === null, "review rejects invalid dates");
  assert(await readBlockedOffline(scope, "invalid") === null, "invalid review id");
  const afterConflict = crypto.randomUUID();
  await enqueueTahfidz(scope, afterConflict, { clientRequestId: afterConflict });
  let overtook = false;
  await Promise.all(Array.from({ length: 4 }, () => syncOfflineTahfidz(scope, async () => { overtook = true; return 201; })));
  assert(!overtook && (await listOfflineEntries(scope)).length === 2, "blocked write prevents overtaking");
  const academic = crypto.randomUUID(), boarding = crypto.randomUUID();
  await enqueueOffline(scope, academic, "academic-journal", { clientRequestId: academic });
  await enqueueOffline(scope, boarding, "boarding-permit", { clientRequestId: boarding });
  const independent: string[] = [];
  await Promise.all(Array.from({ length: 8 }, () => syncOfflineOperations(scope, async (_kind, record) => {
    independent.push(String(record.clientRequestId)); return 201;
  })));
  assert(independent.join(",") === [academic, boarding].join(",") && (await listOfflineEntries(scope)).length === 2,
    "unrelated domains sync once while blocked domain retains order");
  await retryBlockedOffline(scope, blocked);
  assert(await readBlockedOffline(scope, blocked) === null, "pending entry is not reviewable");
  const deliveredAfterReview: string[] = [];
  await syncOfflineTahfidz(scope, async payload => { deliveredAfterReview.push(String(payload.clientRequestId)); return 201; });
  assert(deliveredAfterReview.join(",") === [blocked, afterConflict].join(","), "resume in order after review");
  const discard = crypto.randomUUID();
  await enqueueTahfidz(scope, discard, { clientRequestId: discard });
  await syncOfflineTahfidz(scope, async () => 403);
  assert((await listOfflineEntries(scope))[0].blockReason === "access", "access reason");
  await discardBlockedOffline(scope, discard);
  assert((await listOfflineEntries(scope)).length === 0, "discard");
  const attendance = crypto.randomUUID();
  await enqueueOffline(scope, attendance, "boarding-attendance", { clientRequestId: attendance, status: "Hadir" });
  assert((await readQueuedOffline(scope, "boarding-attendance"))[0].record.status === "Hadir", "boarding payload");
  assert((await readQueuedOffline(other, "boarding-attendance")).length === 0, "boarding isolation");
  await syncOfflineOperations(scope, async (kind, payload) => {
    assert(kind === "boarding-attendance" && payload.clientRequestId === attendance, "operation routing");
    return 200;
  });
  assert((await listOfflineEntries(scope)).length === 0, "boarding acknowledged");
  const tahsinId = crypto.randomUUID();
  await enqueueOffline(scope, tahsinId, "tahsin", { clientRequestId: tahsinId, bookCode: "iqra", pageStart: 3 });
  assert((await readQueuedOffline(other, "tahsin")).length === 0, "tahsin queue isolation");
  let tahsinCalls = 0;
  await Promise.all([syncOfflineOperations(scope, async (kind, payload) => {
    assert(kind === "tahsin" && payload.clientRequestId === tahsinId && payload.bookCode === "iqra", "tahsin routing");
    tahsinCalls++; return 201;
  }), syncOfflineOperations(scope, async () => { tahsinCalls++; return 201; })]);
  assert(tahsinCalls === 1 && (await listOfflineEntries(scope)).length === 0, "tahsin concurrent acknowledgement");
  const journalId = crypto.randomUUID();
  const ticketUser = { ...teacher, modulePermissions: { "communication.tab.helpdesk": true, "communication.action.create-ticket": true } };
  assert(canQueueCommunicationTicket(ticketUser), "ticket permission");
  assert(!canQueueCommunicationTicket({ ...ticketUser, modulePermissions: { ...ticketUser.modulePermissions, "communication.action.create-ticket": false } }), "ticket permission revoked");
  const ticketId = crypto.randomUUID();
  await queueCommunicationTicket(ticketUser, ticketId, { subject: "Koneksi", category: "Teknis", description: "Uji sintetis" });
  assert((await readQueuedOffline(other, "communication-ticket")).length === 0, "ticket queue isolation");
  await Promise.all([syncOfflineOperations(scope, async (kind, payload) => {
    assert(kind === "communication-ticket" && payload.clientRequestId === ticketId && payload.category === "Teknis", "ticket routing");
    return 201;
  }), syncOfflineOperations(scope, async () => 503)]);
  assert((await listOfflineEntries(scope)).length === 0, "ticket acknowledged");
  await enqueueOffline(scope, journalId, "academic-journal", { clientRequestId: journalId, topic: "Materi sintetis" });
  assert((await readQueuedOffline(other, "academic-journal")).length === 0, "journal queue isolation");
  let journalCalls = 0;
  await Promise.all([syncOfflineOperations(scope, async (kind, payload) => {
    assert(kind === "academic-journal" && payload.clientRequestId === journalId, "journal routing");
    journalCalls++; return 201;
  }), syncOfflineOperations(scope, async () => { journalCalls++; return 201; })]);
  assert(journalCalls === 1 && (await listOfflineEntries(scope)).length === 0, "journal concurrent claim");
  const staffId = crypto.randomUUID();
  await enqueueOffline(scope, staffId, "hris-attendance", { clientRequestId: staffId, employeeId: "pegawai-uji", workDate: "2026-11-01", status: "present" });
  assert((await readQueuedOffline(other, "hris-attendance")).length === 0, "staff attendance isolation");
  await Promise.all([syncOfflineOperations(scope, async (kind, payload) => {
    assert(kind === "hris-attendance" && payload.clientRequestId === staffId, "staff attendance routing");
    return 409;
  }), syncOfflineOperations(scope, async () => 409)]);
  assert((await readQueuedOffline(scope, "hris-attendance"))[0].state === "blocked", "staff conflict blocked");
  await discardBlockedOffline(scope, staffId);
  const burst = Array.from({ length: 24 }, () => crypto.randomUUID());
  await Promise.all(burst.map(id => enqueueTahfidz(scope, id, { clientRequestId: id })));
  const deliveries = new Map<string, number>();
  const deliver = async (kind: string, payload: Record<string, unknown>) => {
    assert(kind === "tahfidz", "burst operation");
    const id = String(payload.clientRequestId);
    deliveries.set(id, (deliveries.get(id) || 0) + 1);
    await new Promise(resolve => setTimeout(resolve, 2));
    return 201;
  };
  await Promise.all(Array.from({ length: 16 }, () => syncOfflineOperations(scope, deliver)));
  assert(deliveries.size === burst.length && [...deliveries.values()].every(n => n === 1)
    && (await listOfflineEntries(scope)).length === 0, "parallel reconnect delivers each queued write once");
  setOfflineDeviceEnabled(scope, false); await clearOfflineReferences(scope);
  assert(await readOfflineReference(scope, "tahfidz-roster") === null, "reference cleared");
}
void run().then(() => { document.body.dataset.result = "ok"; })
  .catch(error => { document.body.dataset.result = "error"; document.body.dataset.error = String(error?.stack || error); });
