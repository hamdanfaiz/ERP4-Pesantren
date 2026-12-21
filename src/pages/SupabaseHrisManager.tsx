import { serviceIsOnline } from "../lib/serviceConnection";
import { toERPUserMessage } from "../utils/userMessages";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, AlertCircle, Award, CalendarClock, CalendarDays, CheckCircle2, ClipboardCheck, Loader2, MapPin, Plus, RefreshCw, Search, UserPlus, Users, Wallet, X } from "lucide-react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { normalizeTenantTimeZone, tenantDate } from "../lib/tenantTimeZone";
import { publicRuntimeConfigValue } from "../runtimeConfig";
import { ERPSectionNavigation, groupERPSections } from "../components/ERPSectionNavigation";
import { StaffAttendanceRecap } from "../components/StaffAttendanceRecap";
import { SupabaseModuleReferenceSettings } from "../components/SupabaseReferenceCatalogManager";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { clearOfflineReferences, enqueueOffline, offlineDeviceEnabled, readOfflineReference, writeOfflineReference, readQueuedOffline,
  OFFLINE_PREF_CHANGED, OUTBOX_CHANGED, OUTBOX_SYNCED } from "../lib/offlineOutbox";
import { getHrisVisibleTabIds, hasHrisPermission } from "../lib/hrisPermissions";
import type { RolePermissionId, UserRole } from "../rbac";

const SHIFT_SCHEDULING_ENABLED = publicRuntimeConfigValue("VITE_SUPABASE_HRIS_SHIFTS_RUNTIME_ENABLED") === "true";

type Employee = {
  id: string; employeeNumber: string; fullName: string; jobTitle: string; jobTitleReferenceId: string; department: string;
  organizationUnitId: string | null; email: string; phone: string; hireDate: string | null;
  employmentStatus: "active" | "on_leave" | "inactive" | "terminated"; linkedUserId?: string | null;
};
type LinkableAccount = { userId: string; displayName: string; role: string; status: string; selectable: boolean };
type OrganizationUnit = { id: string; code: string; name: string; unitType: string };
type JobTitleOption = { id: string; code: string; name: string; description: string };
type Attendance = {
  id: string; employeeId: string; workDate: string; status: "present" | "late" | "absent" | "leave" | "remote";
  checkInAt: string | null; checkOutAt: string | null;
};
type LeaveRequest = {
  id: string; employeeId: string; leaveType: "annual" | "sick" | "personal" | "maternity" | "other";
  startsOn: string; endsOn: string; reason: string; status: "pending" | "approved" | "rejected";
  requestedByUserId: string; reviewedByUserId: string | null; reviewNote: string; reviewedAt: string | null; createdAt: string;
};
type ShiftTemplate = {
  id: string; name: string; weekdayMask: number; startsAt: string; endsAt: string; breakMinutes: number; status: "active" | "inactive";
};
type ShiftAssignment = {
  id: string; employeeId: string; shiftTemplateId: string; startsOn: string; endsOn: string; status: "active" | "cancelled";
};
type ShiftSchedule = { templates: ShiftTemplate[]; assignments: ShiftAssignment[]; truncated: boolean };
type Snapshot = { employees: Employee[]; attendance: Attendance[]; leaveRequests: LeaveRequest[]; organizationUnits: OrganizationUnit[]; jobTitleOptions: JobTitleOption[] };
type AttendanceReference = { scopeKey: string; date: string; employees: Pick<Employee, "id" | "fullName" | "employeeNumber">[]; records: Attendance[] };
const attendanceReference = (date: string): `hris-attendance:${string}` => `hris-attendance:${date}`;
class HrisHttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const unavailable = (error: unknown) => error instanceof TypeError || (error instanceof HrisHttpError && error.status >= 500);
type EmployeeDraft = Employee & {
  isNewEmployee: boolean;
  employeeSaved: boolean;
  originalLinkedUserId: string | null;
  employeeRequestId: string;
  accountLinkRequestId: string;
};
type LeaveDraft = { employeeId: string; leaveType: LeaveRequest["leaveType"]; startsOn: string; endsOn: string; reason: string };
type HrisTab = "employees" | "attendance" | "leave" | "tracking" | "shifts" | "payroll" | "performance" | "hiring" | "analytics";
const HRIS_TABS: Array<{ id: HrisTab; label: string; icon: React.ReactNode }> = [
  { id: "employees", label: "Direktori Pegawai", icon: <Users className="h-4 w-4" /> },
  { id: "attendance", label: "Kehadiran", icon: <CalendarClock className="h-4 w-4" /> },
  { id: "leave", label: "Cuti", icon: <ClipboardCheck className="h-4 w-4" /> },
  { id: "tracking", label: "Pelacakan Langsung", icon: <MapPin className="h-4 w-4" /> },
  { id: "shifts", label: "Jadwal Shift", icon: <CalendarDays className="h-4 w-4" /> },
  { id: "payroll", label: "Penggajian", icon: <Wallet className="h-4 w-4" /> },
  { id: "performance", label: "Kinerja", icon: <Award className="h-4 w-4" /> },
  { id: "hiring", label: "Rekrutmen", icon: <UserPlus className="h-4 w-4" /> },
  { id: "analytics", label: "Analitik SDM", icon: <Activity className="h-4 w-4" /> },
];
const EMPTY_DRAFT: EmployeeDraft = {
  id: "", employeeNumber: "", fullName: "", jobTitle: "", jobTitleReferenceId: "", department: "", organizationUnitId: null, email: "", phone: "", hireDate: "", employmentStatus: "active",
  linkedUserId: null, isNewEmployee: true, employeeSaved: false, originalLinkedUserId: null,
  employeeRequestId: "", accountLinkRequestId: "",
};
const EMPTY_LEAVE_DRAFT: LeaveDraft = { employeeId: "", leaveType: "annual", startsOn: today(), endsOn: today(), reason: "" };

function today(timeZone?: string) {
  if (timeZone) return tenantDate(new Date(), normalizeTenantTimeZone(timeZone));
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
function shortTime(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
function attendanceText(status: Attendance["status"]) {
  return ({ present: "Hadir", late: "Terlambat", absent: "Tidak hadir", leave: "Cuti", remote: "Jarak jauh" })[status];
}
function employmentText(status: Employee["employmentStatus"]) {
  return ({ active: "Aktif", on_leave: "Cuti", inactive: "Nonaktif", terminated: "Berakhir" })[status];
}
function leaveTypeText(type: LeaveRequest["leaveType"]) {
  return ({ annual: "Tahunan", sick: "Sakit", personal: "Keperluan pribadi", maternity: "Melahirkan", other: "Lainnya" })[type];
}
function leaveStatusText(status: LeaveRequest["status"]) {
  return ({ pending: "Menunggu", approved: "Disetujui", rejected: "Ditolak" })[status];
}
function leaveDayCount(item: Pick<LeaveRequest, "startsOn" | "endsOn">) {
  return Math.round((Date.parse(item.endsOn + "T00:00:00Z") - Date.parse(item.startsOn + "T00:00:00Z")) / 86_400_000) + 1;
}
function createEmployeeDraft(employee?: Employee): EmployeeDraft {
  const linkedUserId = employee?.linkedUserId || null;
  return {
    ...(employee || EMPTY_DRAFT),
    id: employee?.id || crypto.randomUUID(),
    linkedUserId,
    isNewEmployee: !employee,
    employeeSaved: false,
    originalLinkedUserId: linkedUserId,
    employeeRequestId: crypto.randomUUID(),
    accountLinkRequestId: crypto.randomUUID(),
  };
}

async function hrisRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new HrisHttpError(response.status, body.error || "Data HRIS belum dapat diproses.");
  return body as T;
}

export function SupabaseHrisManager() {
  const { user } = useAuth();
  const tenantId = user?.tenantId || "", actorId = user?.uid || "";
  const hrisRole: UserRole = user?.role || "Public";
  const hrisPermissions = user?.modulePermissions;
  const attendanceAccessKey = JSON.stringify([tenantId, actorId, hrisRole, hrisPermissions || {}]);
  const visibleTabIds = useMemo(() => new Set(getHrisVisibleTabIds(hrisRole, hrisPermissions, SHIFT_SCHEDULING_ENABLED)), [hrisRole, hrisPermissions]);
  const visibleHrisTabs = useMemo(() => HRIS_TABS.filter((item) => visibleTabIds.has(item.id)), [visibleTabIds]);
  const canHris = useCallback((permissionId: RolePermissionId) => hasHrisPermission(hrisRole, permissionId, hrisPermissions), [hrisRole, hrisPermissions]);
  const canManageEmployees = canHris("hris.tab.employees")
    && canHris("hris.action.manage-employees")
    && canHris("hris.field.employee-directory")
    && canHris("hris.field.employee-contact")
    && canHris("hris.field.job-title-catalog");
  const canLinkEmployeeAccounts = canManageEmployees && canHris("hris.field.employee-account-link");
  const canRecordAttendance = canHris("hris.tab.attendance")
    && canHris("hris.action.record-attendance")
    && canHris("hris.field.employee-directory")
    && canHris("hris.field.attendance-records");
  const canRequestLeave = canHris("hris.tab.leave")
    && canHris("hris.action.request-leave")
    && canHris("hris.field.employee-directory")
    && canHris("hris.field.leave-records")
    && canHris("hris.field.leave-reasons");
  const canReviewLeave = canHris("hris.tab.leave")
    && canHris("hris.action.review-leave")
    && canHris("hris.field.employee-directory")
    && canHris("hris.field.leave-records")
    && canHris("hris.field.leave-reasons");
  const canManageShifts = canHris("hris.tab.shifts")
    && canHris("hris.action.manage-shifts")
    && canHris("hris.field.employee-directory")
    && canHris("hris.field.shift-schedule");
  const canManageJobTitles = canHris("hris.tab.employees")
    && canHris("hris.action.manage-job-titles")
    && canHris("hris.field.job-title-catalog");
  const canReadEmployeeContacts = canHris("hris.field.employee-contact");
  const [snapshot, setSnapshot] = useState<Snapshot>({ employees: [], attendance: [], leaveRequests: [], organizationUnits: [], jobTitleOptions: [] });
  const [tab, setTab] = useState<HrisTab>("employees");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshingSnapshot, setRefreshingSnapshot] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [employeeDraft, setEmployeeDraft] = useState<EmployeeDraft | null>(null);
  const [linkableAccounts, setLinkableAccounts] = useState<LinkableAccount[]>([]);
  const [loadingLinkableAccounts, setLoadingLinkableAccounts] = useState(false);
  const [linkableAccountsError, setLinkableAccountsError] = useState("");
  const snapshotRequestId = useRef(0);
  const linkableAccountsRequestId = useRef(0);
  const [workDate, setWorkDate] = useState(today());
  const [verifiedScope, setVerifiedScope] = useState("");
  const [snapshotVerifiedAt, setSnapshotVerifiedAt] = useState(0);
  const [allowCached, setAllowCached] = useState(false);
  const verifiedSnapshot = Boolean(tenantId && actorId && verifiedScope === attendanceAccessKey);
  const [cachedAttendance, setCachedAttendance] = useState<AttendanceReference | null>(null);
  const [queuedAttendance, setQueuedAttendance] = useState<Set<string>>(new Set());
  const [offlinePreference, setOfflinePreference] = useState(0);
  const [employeeId, setEmployeeId] = useState("");
  const [status, setStatus] = useState<Attendance["status"]>("present");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [leaveDraft, setLeaveDraft] = useState<LeaveDraft | null>(null);
  const [reviewingLeave, setReviewingLeave] = useState<LeaveRequest | null>(null);
  const [leaveDecision, setLeaveDecision] = useState<"approved" | "rejected">("approved");
  const [reviewNote, setReviewNote] = useState("");

  useEffect(() => {
    if (visibleHrisTabs.length > 0 && !visibleTabIds.has(tab)) setTab(visibleHrisTabs[0].id);
    if (!canManageEmployees) setEmployeeDraft(null);
    if (!canRequestLeave) setLeaveDraft(null);
    if (!canReviewLeave) setReviewingLeave(null);
    if (visibleHrisTabs.length === 0) setEmployeeDraft(null);
  }, [tab, visibleHrisTabs, visibleTabIds, canManageEmployees, canRequestLeave, canReviewLeave]);

  const applySnapshot = useCallback((result: Snapshot) => {
    setSnapshot({ employees: Array.isArray(result.employees) ? result.employees : [], attendance: Array.isArray(result.attendance) ? result.attendance : [], leaveRequests: Array.isArray(result.leaveRequests) ? result.leaveRequests : [], organizationUnits: Array.isArray(result.organizationUnits) ? result.organizationUnits : [], jobTitleOptions: Array.isArray(result.jobTitleOptions) ? result.jobTitleOptions : [] });
    setEmployeeId((current) => current || result.employees?.find((item) => item.employmentStatus === "active")?.id || "");
    setVerifiedScope(tenantId && actorId ? attendanceAccessKey : ""); setSnapshotVerifiedAt(Date.now()); setCachedAttendance(null); setAllowCached(false);
  }, [tenantId, actorId, attendanceAccessKey]);
  const loadSnapshot = useCallback(() => hrisRequest<Snapshot>("/api/hris/snapshot"), []);
  const refresh = useCallback(async () => {
    const requestId = ++snapshotRequestId.current;
    try {
      const result = await loadSnapshot();
      if (requestId !== snapshotRequestId.current) return false;
      applySnapshot(result);
      return true;
    } catch (error) {
      if (requestId === snapshotRequestId.current && !unavailable(error)) {
        setVerifiedScope(""); setAllowCached(false); setCachedAttendance(null);
        if (error instanceof HrisHttpError && [401, 403].includes(error.status) && tenantId && actorId) {
          void clearOfflineReferences({ tenantId, actorId }).catch(() => {});
        }
      }
      throw error;
    } finally {
      if (requestId === snapshotRequestId.current) setLoading(false);
    }
  }, [applySnapshot, loadSnapshot, tenantId, actorId]);

  const startNewEmployee = async () => {
    setError(""); setNotice(""); setRefreshingSnapshot(true);
    try {
      // Load the tenant catalog at the point of use so a recently added job title is selectable.
      const refreshed = await refresh();
      if (!refreshed) return;
      const requestId = ++linkableAccountsRequestId.current;
      setLoadingLinkableAccounts(canLinkEmployeeAccounts); setLinkableAccountsError("");
      if (canLinkEmployeeAccounts) {
        try {
          const result = await hrisRequest<{ accounts: LinkableAccount[] }>("/api/hris/linkable-accounts");
          if (requestId !== linkableAccountsRequestId.current) return;
          setLinkableAccounts(Array.isArray(result.accounts) ? result.accounts : []);
        } catch (accountError: any) {
          if (requestId !== linkableAccountsRequestId.current) return;
          setLinkableAccounts([]);
          setLinkableAccountsError(toERPUserMessage(accountError, "Daftar akun Pegawai belum dapat dimuat."));
        } finally { if (requestId === linkableAccountsRequestId.current) setLoadingLinkableAccounts(false); }
      } else {
        setLinkableAccounts([]);
      }
      if (requestId !== linkableAccountsRequestId.current) return;
      setEmployeeDraft(createEmployeeDraft());
    } catch (loadError: any) {
      setError(toERPUserMessage(loadError, "Pilihan jabatan terbaru belum dapat dimuat. Muat ulang modul SDM."));
    } finally { setRefreshingSnapshot(false); }
  };

  const startEditEmployee = async (employee: Employee) => {
    const requestId = ++linkableAccountsRequestId.current;
    setError(""); setNotice(""); setEmployeeDraft(null); setLoadingLinkableAccounts(true); setLinkableAccountsError("");
    if (!canLinkEmployeeAccounts) {
      setLoadingLinkableAccounts(false);
      setLinkableAccounts([]);
      setEmployeeDraft(createEmployeeDraft(employee));
      return;
    }
    try {
      const result = await hrisRequest<{ accounts: LinkableAccount[] }>(`/api/hris/linkable-accounts?employeeId=${encodeURIComponent(employee.id)}`);
      if (requestId !== linkableAccountsRequestId.current) return;
      setLinkableAccounts(Array.isArray(result.accounts) ? result.accounts : []);
    } catch (accountError: any) {
      if (requestId !== linkableAccountsRequestId.current) return;
      setLinkableAccounts([]);
      setLinkableAccountsError(toERPUserMessage(accountError, "Daftar akun Pegawai belum dapat dimuat."));
    } finally {
      if (requestId === linkableAccountsRequestId.current) {
        setLoadingLinkableAccounts(false);
        setEmployeeDraft(createEmployeeDraft(employee));
      }
    }
  };

  const updateEmployeeDraft = (patch: Partial<EmployeeDraft>) => {
    setEmployeeDraft((current) => current ? {
      ...current, ...patch, employeeSaved: false,
      employeeRequestId: crypto.randomUUID(), accountLinkRequestId: crypto.randomUUID(),
    } : current);
  };

  useEffect(() => {
    let mounted = true;
    const requestId = ++snapshotRequestId.current;
    setLoading(true); setError(""); setNotice("");
    setVerifiedScope(""); setAllowCached(false); setCachedAttendance(null);
    setSnapshot({ employees: [], attendance: [], leaveRequests: [], organizationUnits: [], jobTitleOptions: [] });
    setEmployeeId(""); setEmployeeDraft(null); setLeaveDraft(null); setReviewingLeave(null);
    linkableAccountsRequestId.current += 1;
    setLinkableAccounts([]); setLinkableAccountsError(""); setLoadingLinkableAccounts(false);
    void loadSnapshot()
      .then((result) => {
        if (!mounted || requestId !== snapshotRequestId.current) return;
        applySnapshot(result);
      })
      .catch((loadError: any) => {
        if (!mounted || requestId !== snapshotRequestId.current) return;
        if (unavailable(loadError) && canRecordAttendance) { setAllowCached(true); setTab("attendance"); }
        else {
          if (loadError instanceof HrisHttpError && [401, 403].includes(loadError.status) && tenantId && actorId) {
            void clearOfflineReferences({ tenantId, actorId }).catch(() => {});
          }
          setError(toERPUserMessage(loadError, "Data HRIS belum dapat dimuat."));
        }
      })
      .finally(() => { if (mounted && requestId === snapshotRequestId.current) setLoading(false); });
    return () => {
      mounted = false;
      if (requestId === snapshotRequestId.current) snapshotRequestId.current += 1;
      linkableAccountsRequestId.current += 1;
    };
  }, [user?.uid, user?.role, hrisPermissions, applySnapshot, loadSnapshot, canRecordAttendance, tenantId, actorId]);

  useEffect(() => {
    const changed = () => setOfflinePreference(value => value + 1);
    window.addEventListener(OFFLINE_PREF_CHANGED, changed);
    return () => window.removeEventListener(OFFLINE_PREF_CHANGED, changed);
  }, []);
  useEffect(() => {
    let active = true;
    if (!tenantId || !actorId || !canRecordAttendance || !workDate) return;
    const scope = { tenantId, actorId };
    if (verifiedSnapshot) {
      const reference: AttendanceReference = { scopeKey: attendanceAccessKey, date: workDate,
        employees: snapshot.employees.filter(item => item.employmentStatus === "active")
          .map(({ id, fullName, employeeNumber }) => ({ id, fullName, employeeNumber })),
        records: snapshot.attendance.filter(item => item.workDate === workDate) };
      const validUntil = snapshotVerifiedAt + 4 * 60 * 60 * 1000;
      if (Date.now() < validUntil) void writeOfflineReference(scope, attendanceReference(workDate), reference, validUntil).catch(() => {});
    } else if (allowCached) {
      setCachedAttendance(null);
      void readOfflineReference<AttendanceReference>(scope, attendanceReference(workDate)).then(saved => {
        if (!active) return;
        const valid = saved?.date === workDate && saved.scopeKey === attendanceAccessKey;
        setCachedAttendance(valid ? saved : null);
        if (valid) setEmployeeId(current => current || saved.employees[0]?.id || "");
      }).catch(() => {});
    }
    return () => { active = false; };
  }, [tenantId, actorId, attendanceAccessKey, canRecordAttendance, workDate, verifiedSnapshot, snapshotVerifiedAt, allowCached, snapshot, offlinePreference]);
  useEffect(() => {
    let active = true;
    const update = () => {
      if (!tenantId || !actorId) return;
      void readQueuedOffline({ tenantId, actorId }, "hris-attendance").then(rows => {
        if (active) setQueuedAttendance(new Set(rows.filter(row => row.record.workDate === workDate)
          .map(row => String(row.record.employeeId))));
      }).catch(() => {});
    };
    setQueuedAttendance(new Set()); update();
    window.addEventListener(OUTBOX_CHANGED, update);
    return () => { active = false; window.removeEventListener(OUTBOX_CHANGED, update); };
  }, [tenantId, actorId, workDate]);
  useEffect(() => {
    const reload = () => { void refresh().catch(() => {}); };
    window.addEventListener(OUTBOX_SYNCED, reload);
    const timer = !verifiedSnapshot && cachedAttendance ? window.setInterval(reload, 30000) : undefined;
    return () => { window.removeEventListener(OUTBOX_SYNCED, reload); if (timer) window.clearInterval(timer); };
  }, [refresh, verifiedSnapshot, cachedAttendance]);

  const filteredEmployees = useMemo(() => {
    const text = query.trim().toLocaleLowerCase("id-ID");
    return snapshot.employees.filter((employee) => !text || [employee.employeeNumber, employee.fullName, employee.jobTitle, employee.department, employee.email]
      .some((value) => String(value || "").toLocaleLowerCase("id-ID").includes(text)));
  }, [snapshot.employees, query]);
  const employeeById = useMemo(() => new Map(snapshot.employees.map((item) => [item.id, item])), [snapshot.employees]);
  const offlineReference = cachedAttendance?.scopeKey === attendanceAccessKey && cachedAttendance.date === workDate ? cachedAttendance : null;
  const attendanceEmployees = verifiedSnapshot ? snapshot.employees.filter(item => item.employmentStatus === "active") : offlineReference?.employees || [];
  const selectedDayAttendance = verifiedSnapshot ? snapshot.attendance.filter(item => item.workDate === workDate) : offlineReference?.records || [];
  const attendanceEmployeeById = new Map(attendanceEmployees.map(item => [item.id, item]));

  const saveEmployee = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!employeeDraft) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const draft = employeeDraft;
      if (!draft.employeeSaved) {
        const { isNewEmployee, employeeSaved, originalLinkedUserId, employeeRequestId, accountLinkRequestId, linkedUserId, ...employee } = draft;
        await hrisRequest("/api/hris/employees", {
          method: "POST",
          body: JSON.stringify({ employee: { ...employee, clientRequestId: employeeRequestId } }),
        });
        setEmployeeDraft((current) => current?.id === draft.id ? { ...current, employeeSaved: true } : current);
      }
      if (canLinkEmployeeAccounts && (draft.linkedUserId || null) !== draft.originalLinkedUserId) {
        await hrisRequest(`/api/hris/employees/${encodeURIComponent(draft.id)}/link-account`, {
          method: "POST",
          body: JSON.stringify({ linkedUserId: draft.linkedUserId || null, clientRequestId: draft.accountLinkRequestId }),
        });
      }
      setEmployeeDraft(null);
      setNotice(draft.isNewEmployee ? "Data pegawai berhasil disimpan. Nomor pegawai dibuat otomatis." : "Perubahan data pegawai berhasil disimpan.");
      try { await refresh(); } catch { setError("Perubahan tersimpan, tetapi data terbaru belum dapat dimuat. Muat ulang modul SDM."); }
    } catch (saveError: any) { setError(toERPUserMessage(saveError, "Data pegawai belum dapat disimpan.")); }
    finally { setSaving(false); }
  };

  const saveAttendance = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!employeeId || !canRecordAttendance || queuedAttendance.has(employeeId)) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const checkInAt = checkIn ? new Date(`${workDate}T${checkIn}`).toISOString() : null;
      const checkOutAt = checkOut ? new Date(`${workDate}T${checkOut}`).toISOString() : null;
      const payload = { employeeId, workDate, status, checkInAt, checkOutAt };
      const lease = await pendingMutationIds.acquire(`hris-attendance:${tenantId}:${actorId}`, payload);
      const queue = async () => {
        if (!tenantId || !actorId || !offlineDeviceEnabled({ tenantId, actorId })) {
          throw new Error("Aktifkan mode offline dan muat data kehadiran saat terhubung terlebih dahulu.");
        }
        const reference = await readOfflineReference<AttendanceReference>({ tenantId, actorId }, attendanceReference(workDate));
        if (!reference || reference.scopeKey !== attendanceAccessKey || reference.date !== workDate
          || !reference.employees.some(item => item.id === employeeId)) {
          throw new Error("Data kehadiran tersimpan belum tersedia atau kedaluwarsa. Muat ulang saat terhubung.");
        }
        if (reference.records.some(item => item.employeeId === employeeId)) {
          throw new Error("Kehadiran sudah tercatat. Perubahan catatan memerlukan koneksi dan peninjauan data terbaru.");
        }
        await enqueueOffline({ tenantId, actorId }, lease.requestId, "hris-attendance", { ...payload, clientRequestId: lease.requestId });
        lease.clear(); setQueuedAttendance(current => new Set(current).add(employeeId));
        setNotice("Kehadiran masuk antrean lokal untuk disinkronkan.");
      };
      if (!serviceIsOnline()) { await queue(); return; }
      let result: { id?: string };
      try {
        result = await hrisRequest<{ id?: string }>("/api/hris/attendance", {
          method: "POST", body: JSON.stringify({ ...payload, clientRequestId: lease.requestId }),
        });
      } catch (error) {
        if (unavailable(error) && tenantId && actorId && offlineDeviceEnabled({ tenantId, actorId })) { await queue(); return; }
        throw error;
      }
      if (!result.id) throw new Error("Penyimpanan kehadiran belum dapat dikonfirmasi. Coba lagi.");
      lease.clear();
      setNotice("Kehadiran tersimpan dan perubahannya tercatat pada riwayat.");
      try { await refresh(); } catch { setError("Kehadiran tersimpan, tetapi data terbaru belum dapat dimuat."); }
    } catch (saveError: any) { setError(toERPUserMessage(saveError, "Kehadiran belum dapat disimpan.")); }
    finally { setSaving(false); }
  };

  const saveLeave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!leaveDraft) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire(`hris-leave:${tenantId}:${actorId}`, leaveDraft);
      const result = await hrisRequest<{ id?: string }>("/api/hris/leave-requests", {
        method: "POST",
        body: JSON.stringify({ leaveRequest: { ...leaveDraft, clientRequestId: lease.requestId } }),
      });
      if (!result.id) throw new Error("Pengajuan cuti belum dapat dikonfirmasi. Coba lagi.");
      lease.clear();
      setLeaveDraft(null); setNotice("Catatan cuti berhasil disimpan."); await refresh();
    } catch (saveError: any) { setError(toERPUserMessage(saveError, "Catatan cuti belum dapat disimpan.")); }
    finally { setSaving(false); }
  };

  const submitLeaveReview = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reviewingLeave) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const payload = { leaveRequestId: reviewingLeave.id, status: leaveDecision, reviewNote };
      const lease = await pendingMutationIds.acquire(`hris-leave-review:${tenantId}:${actorId}`, payload);
      const result = await hrisRequest<{ id?: string }>(`/api/hris/leave-requests/${encodeURIComponent(reviewingLeave.id)}/review`, {
        method: "POST",
        body: JSON.stringify({ status: leaveDecision, reviewNote, clientRequestId: lease.requestId }),
      });
      if (!result.id) throw new Error("Keputusan cuti belum dapat dikonfirmasi. Coba lagi.");
      lease.clear();
      setReviewingLeave(null); setReviewNote(""); setNotice(`Pengajuan cuti ${leaveStatusText(leaveDecision).toLocaleLowerCase("id-ID")} dan tercatat.`); await refresh();
    } catch (reviewError: any) { setError(toERPUserMessage(reviewError, "Keputusan cuti belum dapat disimpan.")); }
    finally { setSaving(false); }
  };

  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 p-4 md:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h1 className="text-2xl font-bold text-slate-900 dark:text-white">HCM</h1></div>
        <button type="button" onClick={() => { setLoading(true); void refresh().catch((e: any) => setError(toERPUserMessage(e, "Gagal memuat ulang."))); }} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Muat ulang</button>
      </header>

      <div role="status" className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">Kelola data pegawai, kehadiran, dan cuti di sini. Saldo cuti dan jadwal kehadiran belum diperbarui otomatis. Untuk menjaga privasi, gunakan alasan cuti umum dan hindari mencantumkan rincian diagnosis kesehatan.</div>
      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"><CheckCircle2 className="h-4 w-4" />{notice}</div>}

      <ERPSectionNavigation label="Bagian Sumber Daya Manusia" items={groupERPSections(allowCached && !verifiedSnapshot ? visibleHrisTabs.filter(item => item.id === "attendance") : visibleHrisTabs, { "Data Pegawai": ["employees", "hiring"], "Operasional": ["attendance", "tracking", "shifts", "leave"], "Pengelolaan": ["payroll", "performance", "analytics"] })} value={tab} onChange={id => setTab(id as HrisTab)}>
      {canManageJobTitles && !allowCached && <SupabaseModuleReferenceSettings domains={["hris_job_title"]} label="Pengaturan jabatan pegawai" defaultOpen onSaved={async () => {
        setError(""); setNotice(""); setRefreshingSnapshot(true);
        try {
          const refreshed = await refresh();
          if (refreshed) setNotice("Pilihan jabatan terbaru sudah tersedia pada formulir pegawai.");
        } catch (refreshError: any) {
          setError(toERPUserMessage(refreshError, "Jabatan tersimpan, tetapi pilihan terbaru belum dapat dimuat. Muat ulang modul SDM."));
        } finally {
          setRefreshingSnapshot(false);
        }
      }} />}

      {loading ? <div role="status" className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 p-12 text-sm text-slate-500 dark:border-white/10"><Loader2 className="h-4 w-4 animate-spin" />Memuat data pesantren…</div> : visibleHrisTabs.length === 0 ? <div role="status" className="rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-white/10">Bagian SDM belum diberikan kepada akun ini.</div> : <>
        {tab === "employees" && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900 md:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-md"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama, nomor, jabatan, atau unit" className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm dark:border-white/10 dark:bg-slate-950" /></div>
            {canManageEmployees && <button type="button" onClick={() => void startNewEmployee()} disabled={refreshingSnapshot || loading} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"><Plus className="h-4 w-4" />{refreshingSnapshot ? "Memuat pilihan jabatan…" : "Tambah pegawai"}</button>}
          </div>
          <div className="grid gap-3 sm:grid-cols-3"><Metric label="Jumlah pegawai" value={snapshot.employees.length} /><Metric label="Aktif" value={snapshot.employees.filter((item) => item.employmentStatus === "active").length} /><Metric label="Tidak aktif / cuti" value={snapshot.employees.filter((item) => item.employmentStatus !== "active").length} /></div>
          {filteredEmployees.length === 0 ? <EmptyState text={snapshot.employees.length ? "Tidak ada data yang cocok dengan pencarian." : hrisRole === "Pegawai" ? "Akun ini belum ditautkan ke data pegawai. Hubungi Admin pesantren." : "Belum ada pegawai pada pesantren ini. Tambahkan data pegawai untuk memulai."} /> : <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-4 py-3">Pegawai</th><th className="px-4 py-3">Nomor</th><th className="px-4 py-3">Jabatan / unit</th>{canReadEmployeeContacts && <th className="px-4 py-3">Kontak</th>}<th className="px-4 py-3">Status</th><th className="px-4 py-3"></th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{filteredEmployees.map((employee) => <tr key={employee.id}><td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{employee.fullName}</td><td className="px-4 py-3 text-slate-600 dark:text-slate-300">{employee.employeeNumber}</td><td className="px-4 py-3 text-slate-600 dark:text-slate-300">{employee.jobTitle}<div className="text-xs text-slate-400">{employee.department}</div></td>{canReadEmployeeContacts && <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{employee.email || "—"}<div className="text-xs text-slate-400">{employee.phone || "—"}</div></td>}<td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${employee.employmentStatus === "active" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300"}`}>{employmentText(employee.employmentStatus)}</span></td><td className="px-4 py-3 text-right">{canManageEmployees && <button type="button" disabled={loadingLinkableAccounts} onClick={() => void startEditEmployee(employee)} className="rounded-md px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-950/30">Ubah</button>}</td></tr>)}</tbody></table></div>}
        </section>}

        {tab === "attendance" && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900 md:p-5">
          {canRecordAttendance && <form onSubmit={(event) => void saveAttendance(event)} className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-slate-950/50 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Tanggal<input required type="date" value={workDate} onChange={(e) => setWorkDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-900" /></label>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300 sm:col-span-2">Pegawai<select required value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-900"><option value="">Pilih pegawai…</option>{attendanceEmployees.map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.employeeNumber}</option>)}</select></label>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Status<select value={status} onChange={(e) => { const next = e.target.value as Attendance["status"]; setStatus(next); if (next === "absent" || next === "leave") { setCheckIn(""); setCheckOut(""); } }} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-900"><option value="present">Hadir</option><option value="late">Terlambat</option><option value="remote">Jarak jauh</option><option value="absent">Tidak hadir</option><option value="leave">Cuti</option></select></label>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Jam masuk<input type="time" required={status === "present" || status === "late" || status === "remote"} disabled={status === "absent" || status === "leave"} value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-50 dark:border-white/10 dark:bg-slate-900" /></label>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Jam pulang<input type="time" disabled={status === "absent" || status === "leave"} value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-50 dark:border-white/10 dark:bg-slate-900" /></label>
            <button type="submit" disabled={saving || loading || !employeeId || queuedAttendance.has(employeeId)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 sm:col-span-2 lg:col-span-6">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Simpan kehadiran</button>
          </form>}
          {offlineReference && <p role="status" className="text-sm text-amber-600">Menampilkan data tersimpan sementara. Kehadiran baru akan disinkronkan saat koneksi tersedia.</p>}
          {queuedAttendance.size > 0 && <p role="status" className="text-sm text-amber-600">{queuedAttendance.size} catatan menunggu sinkronisasi.</p>}
          {selectedDayAttendance.length === 0 ? <EmptyState text={`Belum ada catatan kehadiran untuk ${workDate}.`} /> : <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-4 py-3">Pegawai</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Masuk</th><th className="px-4 py-3">Pulang</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{selectedDayAttendance.map((item) => <tr key={item.id}><td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{attendanceEmployeeById.get(item.employeeId)?.fullName || employeeById.get(item.employeeId)?.fullName || "Pegawai tidak tersedia"}<div className="text-xs text-slate-400">{attendanceEmployeeById.get(item.employeeId)?.employeeNumber || employeeById.get(item.employeeId)?.employeeNumber || ""}</div></td><td className="px-4 py-3">{attendanceText(item.status)}</td><td className="px-4 py-3">{shortTime(item.checkInAt)}</td><td className="px-4 py-3">{shortTime(item.checkOutAt)}</td></tr>)}</tbody></table></div>}
          {verifiedSnapshot && canHris("hris.field.employee-directory") && canHris("hris.field.attendance-records") && <StaffAttendanceRecap employees={snapshot.employees} records={snapshot.attendance} units={snapshot.organizationUnits} today={today()} />}
        </section>}

        {tab === "leave" && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900 md:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 className="text-lg font-semibold text-slate-900 dark:text-white">Catatan dan persetujuan cuti</h2><p className="mt-1 text-sm text-slate-500">Admin mencatat pengajuan atas nama pegawai dan memutus pengajuan yang masih menunggu.</p></div>
            {canRequestLeave && <button type="button" disabled={!snapshot.employees.some((item) => item.employmentStatus === "active")} onClick={() => { setError(""); setLeaveDraft({ ...EMPTY_LEAVE_DRAFT, employeeId: snapshot.employees.find((item) => item.employmentStatus === "active")?.id || "" }); }} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"><Plus className="h-4 w-4" />Catat cuti</button>}
          </div>
          <div className="grid gap-3 sm:grid-cols-3"><Metric label="Total catatan" value={snapshot.leaveRequests.length} /><Metric label="Menunggu keputusan" value={snapshot.leaveRequests.filter((item) => item.status === "pending").length} /><Metric label="Disetujui" value={snapshot.leaveRequests.filter((item) => item.status === "approved").length} /></div>
          {snapshot.leaveRequests.length === 0 ? <EmptyState text="Belum ada catatan cuti pada pesantren ini." /> : <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10"><table className="w-full min-w-[820px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-4 py-3">Pegawai</th><th className="px-4 py-3">Jenis</th><th className="px-4 py-3">Periode</th><th className="px-4 py-3">Alasan</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"></th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{snapshot.leaveRequests.map((item) => <tr key={item.id}><td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{employeeById.get(item.employeeId)?.fullName || "Pegawai tidak tersedia"}<div className="text-xs text-slate-400">{employeeById.get(item.employeeId)?.employeeNumber || ""}</div></td><td className="px-4 py-3">{leaveTypeText(item.leaveType)}</td><td className="px-4 py-3 text-slate-600 dark:text-slate-300">{item.startsOn} – {item.endsOn}<div className="text-xs text-slate-400">{leaveDayCount(item)} hari kalender</div></td><td className="max-w-xs whitespace-normal px-4 py-3 text-slate-600 dark:text-slate-300">{item.reason}</td><td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${item.status === "approved" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : item.status === "rejected" ? "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"}`}>{leaveStatusText(item.status)}</span>{item.reviewNote && <div className="mt-1 max-w-[180px] whitespace-normal text-xs text-slate-400">{item.reviewNote}</div>}</td><td className="px-4 py-3 text-right">{canReviewLeave && item.status === "pending" && <button type="button" onClick={() => { setError(""); setReviewingLeave(item); setLeaveDecision("approved"); setReviewNote(""); }} className="rounded-md px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/30">Tinjau</button>}</td></tr>)}</tbody></table></div>}
        </section>}

        {tab === "analytics" && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900 md:p-5">
          <div><h2 className="text-lg font-semibold text-slate-900 dark:text-white">Ringkasan SDM pesantren</h2><p className="mt-1 text-sm text-slate-500">Angka dihitung dari data pegawai, kehadiran, dan cuti yang sudah termuat.</p></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Pegawai aktif" value={snapshot.employees.filter((item) => item.employmentStatus === "active").length} />
            <Metric label="Kehadiran hari ini" value={snapshot.attendance.filter((item) => item.workDate === today() && (item.status === "present" || item.status === "late" || item.status === "remote")).length} />
            <Metric label="Cuti menunggu" value={snapshot.leaveRequests.filter((item) => item.status === "pending").length} />
            <Metric label="Unit kerja tertaut" value={new Set(snapshot.employees.map((item) => item.organizationUnitId).filter(Boolean)).size} />
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-4 py-3">Unit kerja</th><th className="px-4 py-3 text-right">Pegawai</th><th className="px-4 py-3 text-right">Aktif</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {snapshot.organizationUnits.length === 0 ? <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-500">Belum ada unit organisasi. Tambahkan unit di Manajemen Multi-Unit.</td></tr>
                  : snapshot.organizationUnits.map((unit) => {
                    const linked = snapshot.employees.filter((item) => item.organizationUnitId === unit.id);
                    return <tr key={unit.id}><td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{unit.name}<div className="text-xs text-slate-400">{unit.code}</div></td><td className="px-4 py-3 text-right tabular-nums">{linked.length}</td><td className="px-4 py-3 text-right tabular-nums">{linked.filter((item) => item.employmentStatus === "active").length}</td></tr>;
                  })}
              </tbody>
            </table>
          </div>
        </section>}

        {tab === "shifts" && <ShiftSchedulingView employees={snapshot.employees} tenantId={user?.tenantId || ""} actorId={user?.uid || ""} tenantTimeZone={user?.tenantTimeZone} canManage={canManageShifts} />}

        {tab === "tracking" && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900 md:p-5">
          <div><h2 className="text-lg font-semibold text-slate-900 dark:text-white">Kehadiran terakhir pegawai</h2><p className="mt-1 text-sm text-slate-500">Ringkasan kehadiran terkini per pegawai aktif. Pelacakan lokasi belum tersedia.</p></div>
          {snapshot.employees.filter((item) => item.employmentStatus === "active").length === 0 ? <EmptyState text="Belum ada pegawai aktif." />
            : <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10"><table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-4 py-3">Pegawai</th><th className="px-4 py-3">Unit</th><th className="px-4 py-3">Kehadiran terakhir</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Masuk</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{snapshot.employees.filter((item) => item.employmentStatus === "active").map((employee) => {
              const latest = [...snapshot.attendance].filter((item) => item.employeeId === employee.id).sort((a, b) => b.workDate.localeCompare(a.workDate))[0];
              return <tr key={employee.id}><td className="px-4 py-3 font-medium">{employee.fullName}</td><td className="px-4 py-3 text-slate-600 dark:text-slate-300">{employee.department || "—"}</td><td className="px-4 py-3">{latest?.workDate || "—"}</td><td className="px-4 py-3">{latest ? attendanceText(latest.status) : "Belum ada"}</td><td className="px-4 py-3">{latest ? shortTime(latest.checkInAt) : "—"}</td></tr>;
            })}</tbody></table></div>}
        </section>}

        {tab === "payroll" && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900 md:p-5">
          <div><h2 className="text-lg font-semibold text-slate-900 dark:text-white">Penerima penggajian</h2><p className="mt-1 text-sm text-slate-500">Register dan jurnal penggajian tersedia di Keuangan dan Anggaran → Akuntansi → Penggajian bagi pengguna berizin.</p></div>
          <div className="grid gap-3 sm:grid-cols-3"><Metric label="Calon penerima aktif" value={snapshot.employees.filter((item) => item.employmentStatus === "active").length} /><Metric label="Sedang cuti" value={snapshot.employees.filter((item) => item.employmentStatus === "on_leave").length} /><Metric label="Nonaktif / berakhir" value={snapshot.employees.filter((item) => item.employmentStatus === "inactive" || item.employmentStatus === "terminated").length} /></div>
          {snapshot.employees.length === 0 ? <EmptyState text="Tambahkan pegawai di Direktori Pegawai sebelum menyusun penggajian." />
            : <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10"><table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-4 py-3">Pegawai</th><th className="px-4 py-3">Nomor</th><th className="px-4 py-3">Jabatan</th><th className="px-4 py-3">Status</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{snapshot.employees.map((employee) => <tr key={employee.id}><td className="px-4 py-3 font-medium">{employee.fullName}</td><td className="px-4 py-3">{employee.employeeNumber}</td><td className="px-4 py-3">{employee.jobTitle || "—"}</td><td className="px-4 py-3">{employmentText(employee.employmentStatus)}</td></tr>)}</tbody></table></div>}
        </section>}

        {tab === "performance" && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900 md:p-5">
          <div><h2 className="text-lg font-semibold text-slate-900 dark:text-white">Indikator kehadiran pegawai</h2><p className="mt-1 text-sm text-slate-500">Dihitung dari catatan kehadiran dan cuti. Penilaian sasaran kerja belum tersedia.</p></div>
          {snapshot.employees.length === 0 ? <EmptyState text="Belum ada pegawai untuk dianalisis." />
            : <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-4 py-3">Pegawai</th><th className="px-4 py-3 text-right">Hadir</th><th className="px-4 py-3 text-right">Terlambat</th><th className="px-4 py-3 text-right">Tidak hadir</th><th className="px-4 py-3 text-right">Cuti disetujui</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{snapshot.employees.map((employee) => {
              const rows = snapshot.attendance.filter((item) => item.employeeId === employee.id);
              const leaves = snapshot.leaveRequests.filter((item) => item.employeeId === employee.id && item.status === "approved").length;
              return <tr key={employee.id}><td className="px-4 py-3 font-medium">{employee.fullName}</td><td className="px-4 py-3 text-right tabular-nums">{rows.filter((item) => item.status === "present" || item.status === "remote").length}</td><td className="px-4 py-3 text-right tabular-nums">{rows.filter((item) => item.status === "late").length}</td><td className="px-4 py-3 text-right tabular-nums">{rows.filter((item) => item.status === "absent").length}</td><td className="px-4 py-3 text-right tabular-nums">{leaves}</td></tr>;
            })}</tbody></table></div>}
        </section>}

        {tab === "hiring" && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900 md:p-5">
          <div><h2 className="text-lg font-semibold text-slate-900 dark:text-white">Kebutuhan jabatan</h2><p className="mt-1 text-sm text-slate-500">Dihitung dari daftar jabatan dan pegawai yang terdaftar. Pengelolaan lowongan dan proses kandidat belum tersedia.</p></div>
          {snapshot.jobTitleOptions.length === 0 ? <EmptyState text="Tambahkan jabatan di pengaturan kategori modul SDM." />
            : <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10"><table className="w-full min-w-[520px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-4 py-3">Jabatan</th><th className="px-4 py-3 text-right">Terisi</th><th className="px-4 py-3 text-right">Aktif</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{snapshot.jobTitleOptions.map((title) => {
              const linked = snapshot.employees.filter((item) => item.jobTitleReferenceId === title.id);
              return <tr key={title.id}><td className="px-4 py-3 font-medium">{title.name}<div className="text-xs text-slate-400">{title.code}</div></td><td className="px-4 py-3 text-right tabular-nums">{linked.length}</td><td className="px-4 py-3 text-right tabular-nums">{linked.filter((item) => item.employmentStatus === "active").length}</td></tr>;
            })}</tbody></table></div>}
        </section>}
      </>}

      {employeeDraft && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"><form onSubmit={(event) => void saveEmployee(event)} className="max-h-[92vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-slate-900">
        <div><h2 className="text-lg font-bold text-slate-900 dark:text-white">{employeeDraft.isNewEmployee ? "Tambah pegawai" : "Ubah data pegawai"}</h2><p className="mt-1 text-sm text-slate-500">Perubahan dicatat dengan akun Admin pesantren.</p></div>
        <div className="grid gap-3 sm:grid-cols-2">{!employeeDraft.isNewEmployee
          ? <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Nomor pegawai<input readOnly value={employeeDraft.employeeNumber} className="mt-1 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3 py-2.5 text-sm text-slate-600 dark:border-white/10 dark:bg-slate-950 dark:text-slate-300" /><span className="mt-1 block font-normal">Nomor identitas yang sudah diterbitkan tidak dapat diubah.</span></label>
          : <p role="note" className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs leading-relaxed text-sky-900 dark:border-sky-500/20 dark:bg-sky-950/30 dark:text-sky-200 sm:col-span-2">Nomor pegawai dibuat otomatis dan diperiksa unik saat data disimpan.</p>}
          {(["fullName", "email", "phone"] as const).map((field) => <label key={field} className="text-xs font-medium text-slate-600 dark:text-slate-300">{{ fullName: "Nama lengkap", email: "Email", phone: "Telepon" }[field]}<input required={field !== "email" && field !== "phone"} type={field === "email" ? "email" : "text"} maxLength={field === "fullName" ? 180 : 120} value={employeeDraft[field] || ""} onChange={(e) => updateEmployeeDraft({ [field]: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950" /> </label>)}
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Jabatan<select required disabled={refreshingSnapshot} value={employeeDraft.jobTitleReferenceId || ""} onChange={(e) => { const selected = snapshot.jobTitleOptions.find((option) => option.id === e.target.value); updateEmployeeDraft({ jobTitleReferenceId: e.target.value, jobTitle: selected?.name || "" }); }} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950"><option value="">Pilih jabatan</option>{snapshot.jobTitleOptions.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select><span className="mt-1 block font-normal">Jabatan harus berasal dari katalog pesantren agar nama dan laporan SDM konsisten.</span>{!snapshot.jobTitleOptions.length && <span className="mt-1 block font-normal text-amber-700">Buka Pengaturan kategori modul SDM untuk menambahkan jabatan.</span>}</label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Unit kerja<select required value={employeeDraft.organizationUnitId || ""} onChange={(e) => updateEmployeeDraft({ organizationUnitId: e.target.value || null })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950"><option value="">Pilih unit kerja</option>{snapshot.organizationUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · {unit.code}</option>)}</select><span className="mt-1 block font-normal">Unit kerja terhubung ke struktur organisasi pesantren.</span>{!snapshot.organizationUnits.length && <span className="mt-1 block font-normal text-amber-700">Tambahkan unit di Manajemen Multi-Unit sebelum mendaftarkan pegawai.</span>}</label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Tanggal mulai<input type="date" value={employeeDraft.hireDate || ""} onChange={(e) => updateEmployeeDraft({ hireDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950" /></label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Status kerja<select value={employeeDraft.employmentStatus} onChange={(e) => updateEmployeeDraft({ employmentStatus: e.target.value as Employee["employmentStatus"] })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950"><option value="active">Aktif</option><option value="on_leave">Cuti</option><option value="inactive">Nonaktif</option><option value="terminated">Berakhir</option></select></label>
          {canLinkEmployeeAccounts && <label className="text-xs font-medium text-slate-600 dark:text-slate-300 sm:col-span-2">Akun pengguna Pegawai (opsional)<select disabled={loadingLinkableAccounts || Boolean(linkableAccountsError)} value={employeeDraft.linkedUserId || ""} onChange={(e) => updateEmployeeDraft({ linkedUserId: e.target.value || null })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950"><option value="">Tidak ditautkan</option>{employeeDraft.linkedUserId && !linkableAccounts.some((account) => account.userId === employeeDraft.linkedUserId) && <option value={employeeDraft.linkedUserId}>Akun tertaut saat ini</option>}{linkableAccounts.map((account) => <option key={account.userId} value={account.userId} disabled={!account.selectable}>{account.displayName} · {account.role === "pegawai" ? "Pegawai" : account.role} · {account.status === "active" ? "Aktif" : "Nonaktif"}</option>)}</select><span className="mt-1 block font-normal">Hanya akun Pegawai aktif di pesantren ini yang dapat ditautkan. Tautan membatasi tampilan dan pencatatan kehadiran ke data pegawai ini.</span>{loadingLinkableAccounts && <span className="mt-1 block font-normal">Memuat akun yang dapat ditautkan…</span>}{linkableAccountsError && <span className="mt-1 block font-normal text-amber-700">{linkableAccountsError} Tautan saat ini dipertahankan; coba buka kembali formulir setelah daftar akun tersedia.</span>}</label>}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-white/10"><button type="button" onClick={() => setEmployeeDraft(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-white/10">Batal</button><button type="submit" disabled={saving || refreshingSnapshot || !employeeDraft.organizationUnitId || !employeeDraft.jobTitleReferenceId} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Menyimpan…" : "Simpan"}</button></div>
      </form></div>}
      {leaveDraft && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"><form onSubmit={(event) => void saveLeave(event)} className="max-h-[92vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-slate-900">
        <div><h2 className="text-lg font-bold text-slate-900 dark:text-white">Catat cuti pegawai</h2><p className="mt-1 text-sm text-slate-500">Pengajuan dicatat Admin atas nama pegawai aktif; periode maksimal 120 hari kalender.</p></div>
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Pegawai<select required value={leaveDraft.employeeId} onChange={(e) => setLeaveDraft({ ...leaveDraft, employeeId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950"><option value="">Pilih pegawai…</option>{snapshot.employees.filter((item) => item.employmentStatus === "active").map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.employeeNumber}</option>)}</select></label>
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Jenis cuti<select value={leaveDraft.leaveType} onChange={(e) => setLeaveDraft({ ...leaveDraft, leaveType: e.target.value as LeaveRequest["leaveType"] })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950"><option value="annual">Tahunan</option><option value="sick">Sakit</option><option value="personal">Keperluan pribadi</option><option value="maternity">Melahirkan</option><option value="other">Lainnya</option></select></label>
        <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-medium text-slate-600 dark:text-slate-300">Mulai<input required type="date" value={leaveDraft.startsOn} onChange={(e) => setLeaveDraft({ ...leaveDraft, startsOn: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950" /></label><label className="text-xs font-medium text-slate-600 dark:text-slate-300">Sampai<input required type="date" min={leaveDraft.startsOn} value={leaveDraft.endsOn} onChange={(e) => setLeaveDraft({ ...leaveDraft, endsOn: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950" /></label></div>
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Alasan umum<textarea required minLength={3} maxLength={1000} value={leaveDraft.reason} onChange={(e) => setLeaveDraft({ ...leaveDraft, reason: e.target.value })} rows={3} placeholder="Hindari memasukkan diagnosis atau rincian kesehatan sensitif." className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950" /></label>
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-white/10"><button type="button" disabled={saving} onClick={() => setLeaveDraft(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-white/10">Batal</button><button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving && <Loader2 className="h-4 w-4 animate-spin" />}Simpan catatan</button></div>
      </form></div>}
      {reviewingLeave && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"><form onSubmit={(event) => void submitLeaveReview(event)} className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-slate-900">
        <div><h2 className="text-lg font-bold text-slate-900 dark:text-white">Tinjau catatan cuti</h2><p className="mt-1 text-sm text-slate-500">{employeeById.get(reviewingLeave.employeeId)?.fullName || "Pegawai"} · {reviewingLeave.startsOn} – {reviewingLeave.endsOn}</p></div>
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Keputusan<select value={leaveDecision} onChange={(e) => setLeaveDecision(e.target.value as "approved" | "rejected")} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950"><option value="approved">Setujui</option><option value="rejected">Tolak</option></select></label>
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Catatan review{leaveDecision === "rejected" && <span className="text-rose-600"> · wajib diisi</span>}<textarea required={leaveDecision === "rejected"} minLength={leaveDecision === "rejected" ? 3 : undefined} maxLength={1000} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-950" /></label>
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-white/10"><button type="button" disabled={saving} onClick={() => setReviewingLeave(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-white/10">Batal</button><button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving && <Loader2 className="h-4 w-4 animate-spin" />}Simpan keputusan</button></div>
      </form></div>}
      </ERPSectionNavigation>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-slate-950/50"><div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div><div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{value}</div></div>;
}
function EmptyState({ text }: { text: string }) {
  return <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-white/15"><Users className="mx-auto mb-3 h-7 w-7 text-slate-300" />{text}</div>;
}

const SHIFT_DAYS = [
  { label: "Senin", short: "Sen", bit: 1 }, { label: "Selasa", short: "Sel", bit: 2 },
  { label: "Rabu", short: "Rab", bit: 4 }, { label: "Kamis", short: "Kam", bit: 8 },
  { label: "Jumat", short: "Jum", bit: 16 }, { label: "Sabtu", short: "Sab", bit: 32 },
  { label: "Minggu", short: "Min", bit: 64 },
];

function addCalendarDays(date: string, amount: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

function mondayOfWeek(date: string) {
  const day = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  return addCalendarDays(date, -((day + 6) % 7));
}

function shiftWeekdays(mask: number) {
  return SHIFT_DAYS.filter((day) => (mask & day.bit) !== 0).map((day) => day.short).join(", ");
}

function ShiftSchedulingView({ employees, tenantId, actorId, tenantTimeZone, canManage }: { employees: Employee[]; tenantId: string; actorId: string; tenantTimeZone?: string; canManage: boolean }) {
  const [weekStart, setWeekStart] = useState(() => mondayOfWeek(today(tenantTimeZone)));
  const weekEnd = addCalendarDays(weekStart, 6);
  const [schedule, setSchedule] = useState<ShiftSchedule>({ templates: [], assignments: [], truncated: false });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [templateDraft, setTemplateDraft] = useState({ name: "", weekdayMask: 31, startsAt: "08:00", endsAt: "16:00", breakMinutes: "0" });
  const [assignmentDraft, setAssignmentDraft] = useState({
    employeeId: employees.find((item) => item.employmentStatus === "active")?.id || "",
    shiftTemplateId: "", startsOn: weekStart, endsOn: weekEnd,
  });

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const query = new URLSearchParams({ from: weekStart, to: weekEnd });
    const result = await hrisRequest<ShiftSchedule>(`/api/hris/shifts/snapshot?${query}`, { signal });
    setSchedule({
      templates: Array.isArray(result.templates) ? result.templates : [],
      assignments: Array.isArray(result.assignments) ? result.assignments : [],
      truncated: Boolean(result.truncated),
    });
  }, [weekStart, weekEnd]);

  useEffect(() => {
    if (!SHIFT_SCHEDULING_ENABLED) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void refresh(controller.signal).catch((loadError: any) => {
      if (!controller.signal.aborted) setError(toERPUserMessage(loadError, "Jadwal shift belum dapat dimuat."));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => { controller.abort(); };
  }, [refresh]);

  useEffect(() => {
    setAssignmentDraft((current) => ({ ...current, startsOn: weekStart, endsOn: weekEnd }));
  }, [weekStart, weekEnd]);

  const activeEmployees = employees.filter((item) => item.employmentStatus === "active");
  const activeTemplates = schedule.templates.filter((item) => item.status === "active");
  const templateById = useMemo(() => new Map(schedule.templates.map((item) => [item.id, item])), [schedule.templates]);
  const employeeById = useMemo(() => new Map(employees.map((item) => [item.id, item])), [employees]);

  const refreshAfterSave = async (message: string) => {
    setError("");
    setNotice("");
    setSaving(true);
    try {
      await refresh();
      setNotice(message);
    } catch (saveError: any) {
      setError(toERPUserMessage(saveError, "Perubahan tersimpan, tetapi jadwal terbaru belum dapat dimuat. Muat ulang halaman."));
    } finally {
      setSaving(false);
    }
  };

  const saveTemplate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!templateDraft.weekdayMask) { setError("Pilih setidaknya satu hari kerja."); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      const payload = { tenantId, actorId, name: templateDraft.name.trim(), weekdayMask: templateDraft.weekdayMask,
        startsAt: templateDraft.startsAt, endsAt: templateDraft.endsAt, breakMinutes: Number(templateDraft.breakMinutes) };
      const lease = await pendingMutationIds.acquire(`hris-shift-template:${tenantId}:${actorId}`, payload);
      await hrisRequest("/api/hris/shifts/templates", {
        method: "POST",
        body: JSON.stringify({ template: {
          id: lease.requestId, clientRequestId: lease.requestId, name: payload.name,
          weekdayMask: payload.weekdayMask, startsAt: payload.startsAt, endsAt: payload.endsAt,
          breakMinutes: payload.breakMinutes,
        } }),
      });
      lease.clear();
      setTemplateDraft({ name: "", weekdayMask: 31, startsAt: "08:00", endsAt: "16:00", breakMinutes: "0" });
      await refreshAfterSave("Pola shift berhasil disimpan.");
    } catch (saveError: any) {
      setError(toERPUserMessage(saveError, "Pola shift belum dapat disimpan."));
      setSaving(false);
    }
  };

  const assignShift = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!assignmentDraft.employeeId || !assignmentDraft.shiftTemplateId) { setError("Pilih pegawai dan pola shift."); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      const payload = { tenantId, actorId, ...assignmentDraft };
      const lease = await pendingMutationIds.acquire(`hris-shift-assignment:${tenantId}:${actorId}`, payload);
      await hrisRequest("/api/hris/shifts/assignments", {
        method: "POST",
        body: JSON.stringify({ assignment: {
          id: lease.requestId, clientRequestId: lease.requestId, ...assignmentDraft,
        } }),
      });
      lease.clear();
      await refreshAfterSave("Jadwal berhasil ditetapkan. Bentrok waktu diperiksa sebelum tersimpan.");
    } catch (saveError: any) {
      setError(toERPUserMessage(saveError, "Jadwal shift belum dapat ditetapkan."));
      setSaving(false);
    }
  };

  const deactivateTemplate = async (template: ShiftTemplate) => {
    if (!window.confirm(`Nonaktifkan pola “${template.name}”? Penugasan yang sudah tersimpan tetap berlaku.`)) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire(`hris-shift-template-deactivate:${tenantId}:${actorId}`, {
        tenantId, actorId, shiftTemplateId: template.id,
      });
      await hrisRequest(`/api/hris/shifts/templates/${encodeURIComponent(template.id)}/deactivate`, {
        method: "POST", body: JSON.stringify({ clientRequestId: lease.requestId }),
      });
      lease.clear();
      await refreshAfterSave("Pola dinonaktifkan untuk penugasan baru.");
    } catch (saveError: any) {
      setError(toERPUserMessage(saveError, "Pola shift belum dapat dinonaktifkan."));
      setSaving(false);
    }
  };

  const cancelAssignment = async (assignment: ShiftAssignment) => {
    if (!window.confirm("Batalkan penugasan shift ini? Riwayatnya tetap tersimpan.")) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const lease = await pendingMutationIds.acquire(`hris-shift-assignment-cancel:${tenantId}:${actorId}`, {
        tenantId, actorId, shiftAssignmentId: assignment.id,
      });
      await hrisRequest(`/api/hris/shifts/assignments/${encodeURIComponent(assignment.id)}/cancel`, {
        method: "POST", body: JSON.stringify({ clientRequestId: lease.requestId }),
      });
      lease.clear();
      await refreshAfterSave("Penugasan shift dibatalkan dan tercatat.");
    } catch (saveError: any) {
      setError(toERPUserMessage(saveError, "Penugasan shift belum dapat dibatalkan."));
      setSaving(false);
    }
  };

  if (!SHIFT_SCHEDULING_ENABLED) {
    return <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Jadwal shift belum tersedia</h2>
      <p className="mt-1 text-sm text-slate-500">Bagian ini belum diaktifkan untuk pesantren Anda.</p>
    </section>;
  }

  return <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900 md:p-5">
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><h2 className="text-lg font-semibold text-slate-900 dark:text-white">Jadwal shift pegawai</h2><p className="mt-1 text-sm text-slate-500">Pola berulang mingguan dan penugasan tanggal. Sistem menolak jadwal yang bertabrakan.</p></div>
      <div className="flex items-end gap-2">
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Pekan mulai<input type="date" value={weekStart} onChange={(event) => setWeekStart(mondayOfWeek(event.target.value))} className="mt-1 block rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-950" /></label>
        <button type="button" onClick={() => { setLoading(true); void refresh().catch((e: any) => setError(toERPUserMessage(e, "Jadwal shift belum dapat dimuat."))).finally(() => setLoading(false)); }} disabled={loading || saving} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-white/10"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Muat ulang</button>
      </div>
    </header>
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">{error}</div>}
    {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">{notice}</div>}

    {canManage && (
    <form onSubmit={(event) => void saveTemplate(event)} className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-slate-950/50">
      <div><h3 className="font-semibold text-slate-900 dark:text-white">Pola shift mingguan</h3><p className="text-xs text-slate-500">Waktu selesai sebelum waktu mulai berarti shift melewati tengah malam.</p></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300 lg:col-span-2">Nama pola<input required minLength={2} maxLength={80} value={templateDraft.name} onChange={(event) => setTemplateDraft({ ...templateDraft, name: event.target.value })} placeholder="Contoh: Piket malam" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-900" /></label>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Mulai<input required type="time" value={templateDraft.startsAt} onChange={(event) => setTemplateDraft({ ...templateDraft, startsAt: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-900" /></label>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Selesai<input required type="time" value={templateDraft.endsAt} onChange={(event) => setTemplateDraft({ ...templateDraft, endsAt: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-900" /></label>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Istirahat (menit)<input required type="number" min={0} max={240} step={1} value={templateDraft.breakMinutes} onChange={(event) => setTemplateDraft({ ...templateDraft, breakMinutes: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-900" /></label>
      </div>
      <fieldset><legend className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">Hari kerja</legend><div className="flex flex-wrap gap-2">{SHIFT_DAYS.map((day) => <label key={day.bit} className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-900"><input type="checkbox" checked={(templateDraft.weekdayMask & day.bit) !== 0} onChange={(event) => setTemplateDraft({ ...templateDraft, weekdayMask: event.target.checked ? templateDraft.weekdayMask | day.bit : templateDraft.weekdayMask & ~day.bit })} />{day.label}</label>)}</div></fieldset>
      <div className="flex justify-end"><button type="submit" disabled={saving || loading || !templateDraft.weekdayMask} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Plus className="h-4 w-4" />Simpan pola</button></div>
    </form>
    )}

    <div className="grid gap-4 xl:grid-cols-2">
      <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-white/10">
        <div><h3 className="font-semibold text-slate-900 dark:text-white">Pola tersedia</h3><p className="text-xs text-slate-500">Menonaktifkan pola hanya mencegah penugasan baru.</p></div>
        {loading ? <div role="status" className="py-6 text-center text-sm text-slate-500">Memuat pola shift…</div>
          : schedule.templates.length === 0 ? <EmptyState text="Belum ada pola shift. Buat pola mingguan untuk memulai." />
            : <div className="space-y-2">{schedule.templates.map((template) => <div key={template.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between dark:border-white/10"><div><div className="font-medium text-slate-900 dark:text-white">{template.name}</div><div className="text-xs text-slate-500">{shiftWeekdays(template.weekdayMask)} · {template.startsAt}–{template.endsAt}{template.breakMinutes ? ` · istirahat ${template.breakMinutes} menit` : ""}</div></div>{template.status === "active" ? canManage ? <button type="button" disabled={saving} onClick={() => void deactivateTemplate(template)} className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-800 disabled:opacity-50 dark:border-amber-800 dark:text-amber-300">Nonaktifkan</button> : null : <span className="w-fit rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600 dark:bg-white/10 dark:text-slate-300">Nonaktif</span>}</div>)}</div>}
      </div>

      {canManage && (
      <form onSubmit={(event) => void assignShift(event)} className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-white/10">
        <div><h3 className="font-semibold text-slate-900 dark:text-white">Tetapkan jadwal</h3><p className="text-xs text-slate-500">Masa tugas maksimal satu tahun. Hari kerja mengikuti pola yang dipilih.</p></div>
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Pegawai<select required value={assignmentDraft.employeeId} onChange={(event) => setAssignmentDraft({ ...assignmentDraft, employeeId: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-950"><option value="">Pilih pegawai</option>{activeEmployees.map((employee) => <option key={employee.id} value={employee.id}>{employee.fullName} · {employee.employeeNumber}</option>)}</select></label>
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Pola shift<select required value={assignmentDraft.shiftTemplateId} onChange={(event) => setAssignmentDraft({ ...assignmentDraft, shiftTemplateId: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-950"><option value="">Pilih pola</option>{activeTemplates.map((template) => <option key={template.id} value={template.id}>{template.name} · {shiftWeekdays(template.weekdayMask)} · {template.startsAt}–{template.endsAt}</option>)}</select></label>
        <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-medium text-slate-600 dark:text-slate-300">Mulai tugas<input required type="date" value={assignmentDraft.startsOn} onChange={(event) => setAssignmentDraft({ ...assignmentDraft, startsOn: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-950" /></label><label className="text-xs font-medium text-slate-600 dark:text-slate-300">Sampai<input required type="date" min={assignmentDraft.startsOn} value={assignmentDraft.endsOn} onChange={(event) => setAssignmentDraft({ ...assignmentDraft, endsOn: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-950" /></label></div>
        <div className="flex justify-end"><button type="submit" disabled={saving || loading || !activeEmployees.length || !activeTemplates.length} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Tetapkan shift</button></div>
      </form>
      )}
    </div>

    <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-white/10">
      <div><h3 className="font-semibold text-slate-900 dark:text-white">Penugasan {weekStart} – {weekEnd}</h3><p className="text-xs text-slate-500">Daftar mencakup tugas yang rentang tanggalnya bersinggungan dengan pekan ini.</p></div>
      {schedule.truncated && <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">Daftar sangat panjang untuk periode ini. Pilih pekan yang lebih sempit atau hubungi administrator untuk penelusuran lanjutan.</div>}
      {loading ? <div role="status" className="py-6 text-center text-sm text-slate-500">Memuat penugasan…</div>
        : schedule.assignments.length === 0 ? <EmptyState text="Belum ada penugasan shift pada pekan ini." />
          : <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/10"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr><th className="px-4 py-3">Pegawai</th><th className="px-4 py-3">Pola dan hari</th><th className="px-4 py-3">Periode</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"></th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/5">{schedule.assignments.map((assignment) => { const template = templateById.get(assignment.shiftTemplateId); const employee = employeeById.get(assignment.employeeId); return <tr key={assignment.id}><td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{employee?.fullName || "Pegawai tidak tersedia"}<div className="text-xs text-slate-400">{employee?.employeeNumber || ""}</div></td><td className="px-4 py-3">{template?.name || "Pola shift tidak tersedia"}<div className="text-xs text-slate-500">{template ? `${shiftWeekdays(template.weekdayMask)} · ${template.startsAt}–${template.endsAt}` : ""}</div></td><td className="px-4 py-3">{assignment.startsOn} – {assignment.endsOn}</td><td className="px-4 py-3">{assignment.status === "active" ? "Aktif" : "Dibatalkan"}</td><td className="px-4 py-3 text-right">{canManage && assignment.status === "active" && <button type="button" disabled={saving} onClick={() => void cancelAssignment(assignment)} className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 disabled:opacity-50 dark:border-rose-900/50 dark:text-rose-300">Batalkan</button>}</td></tr>; })}</tbody></table></div>}
    </div>
  </section>;
}
