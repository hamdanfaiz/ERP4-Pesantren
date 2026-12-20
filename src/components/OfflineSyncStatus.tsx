import React, { useEffect, useState } from "react";
import { getAccessToken } from "../authSession";
import { withOfflineDeadline } from "../lib/offlineDeadline";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { supabase } from "../utils/supabase";
import { publicRuntimeConfigValue } from "../runtimeConfig";
import { supabaseRuntimeEnabled } from "../runtimeBackend";
import { saveOfflineProfile, clearOfflineProfilePointer } from "../lib/offlineProfile";
import { canReadOfflineBills } from "../lib/offlineFinanceBills";
import { canQueueLmsSubmission } from "../lib/offlineLmsSubmissions";
import { canQueueAssessment } from "../lib/offlineAcademicAssessment";
import { canQueueClassAttendance } from "../lib/offlineAcademicClassAttendance";
import { canQueueCommunicationTicket } from "../lib/offlineCommunicationTickets";
import { canQueueBoardingDiscipline } from "../lib/offlineBoardingDiscipline";
import { canQueueFinanceExpense } from "../lib/offlineFinanceExpenses";
import { describeOfflineConflict, offlineOperationLabels } from "../lib/offlineConflictReview";
import { clearOfflineReferences, discardBlockedOffline, listOfflineEntries, offlineDeviceEnabled, OUTBOX_CHANGED,
  pruneOfflineReferences, readBlockedOffline, retryBlockedOffline, setOfflineDeviceEnabled, syncOfflineOperations,
  type OfflineOperation, type OfflineScope, type OutboxSummary } from "../lib/offlineOutbox";

const blockMessages: Record<NonNullable<OutboxSummary["blockReason"]>, string> = {
  conflict: "Data di server telah berubah atau permintaan bertentangan. Periksa riwayat sebelum mencoba lagi.",
  access: "Hak akses untuk catatan ini ditolak. Hubungi administrator bila diperlukan.",
  invalid: "Data ditolak karena tidak memenuhi ketentuan. Periksa catatan di modul terkait.",
  local: "Catatan lokal tidak dapat dibaca. Periksa riwayat sebelum menghapusnya.",
  rejected: "Catatan ditolak. Periksa riwayat dan hak akses sebelum mencoba lagi.",
};

function BlockedOfflineReview({ entry, scope, handle }: {
  entry: OutboxSummary; scope: OfflineScope; handle: (id: string, discard: boolean) => Promise<void>;
}) {
  const [detail, setDetail] = useState<ReturnType<typeof describeOfflineConflict> | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function inspect() {
    setBusy(true); setMessage("");
    try {
      const item = await readBlockedOffline(scope, entry.id);
      if (!item) { setDetail(null); setMessage("Catatan sudah berubah atau tidak tersedia."); return; }
      setDetail(describeOfflineConflict(item.kind, item.record));
    } catch { setMessage("Rincian lokal belum dapat dibaca."); }
    finally { setBusy(false); }
  }
  return <div className="mt-2 rounded-lg border border-amber-500/30 p-2 text-xs">
    <p className="font-semibold">{offlineOperationLabels[entry.kind]}</p>
    <p>{new Date(entry.createdAt).toLocaleString("id-ID")} · {blockMessages[entry.blockReason || "rejected"]}</p>
    {detail && <div className="mt-2">
      {detail.date && <p>Tanggal catatan · {detail.date}</p>}
      <p>Referensi permintaan · <span className="break-all">{entry.id}</span></p>
      <p className="mt-1">Periksa catatan pada modul terkait sebelum mencoba lagi atau menghapus salinan lokal. Jika perlu koreksi, masukkan kembali melalui modul setelah memeriksa riwayat.</p>
    </div>}
    {message && <p role="alert">{message}</p>}
    <div className="mt-1 flex flex-wrap gap-3">
      <button className="underline" disabled={busy} onClick={() => void inspect()}>{detail ? "Periksa ulang" : "Lihat rincian"}</button>
      <button className="underline" onClick={() => void handle(entry.id, false)}>Coba lagi</button>
      <button className="underline" onClick={() => void handle(entry.id, true)}>Hapus lokal</button>
    </div>
  </div>;
}

async function sendOperation(kind: OfflineOperation, record: Record<string, unknown>, scope: OfflineScope): Promise<number> {
  return withOfflineDeadline(async (signal) => {
    const token = await getAccessToken();
    if (signal.aborted) throw new Error("Waktu sinkronisasi terlampaui.");
    const libraryReturn = kind === "library-circulation" && record.action === "return";
    const path = kind === "lms-submission" ? "/api/lms/assignments/" + encodeURIComponent(String(record.assignmentId || "")) + "/submissions"
      : kind === "boarding-permit" ? "/api/boarding/permits"
      : kind === "boarding-discipline" ? "/api/boarding/discipline"
      : kind === "library-circulation" ? (libraryReturn ? "/api/library/returns" : "/api/library/checkout")
      : kind === "tahfidz" ? "/api/tahfidz/records"
      : kind === "tahsin" ? "/api/tahfidz/tahsin"
      : kind === "academic-journal" ? "/api/academic/journal"
      : kind === "academic-assessment" ? "/api/academic/assessment"
      : kind === "academic-class-attendance" ? "/api/academic/class-attendance"
      : kind === "communication-ticket" ? "/api/communication/tickets"
      : kind === "finance-expense" ? "/api/finance/expenses"
      : kind === "hris-attendance" ? "/api/hris/attendance" : "/api/boarding/attendance";
    const body = kind === "finance-expense" ? { expense: record, offlineScope: scope }
      : kind === "communication-ticket" || kind === "academic-class-attendance" || kind === "tahsin" ? { ...record, offlineScope: scope }
      : kind === "lms-submission" ? { requestId: record.clientRequestId, responseText: record.responseText, resourceUrl: record.resourceUrl, offlineScope: scope }
      : kind === "library-circulation"
      ? { [libraryReturn ? "return" : "checkout"]: record.payload, offlineScope: scope }
      : kind === "boarding-attendance" || kind === "boarding-permit" || kind === "boarding-discipline" || kind === "hris-attendance" ? { ...record, offlineScope: scope } : { record, offlineScope: scope };
    const response = await fetch(path, { method: "POST", signal,
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(body), cache: "no-store" });
    if (!response.ok) return response.status;
    const result = await response.json().catch(() => null);
    if (kind === "academic-class-attendance") return Number.isSafeInteger(result?.revision) ? response.status : 503;
    if (kind === "lms-submission") return typeof result?.id === "string" ? response.status : 503;
    if (kind === "boarding-permit") return typeof result?.permitId === "string" ? response.status : 503;
    if (kind === "boarding-discipline") return typeof result?.incidentId === "string" ? response.status : 503;
    if (kind === "tahsin") return typeof result?.recordId === "string" && typeof result?.alreadyRecorded === "boolean" ? response.status : 503;
    if (kind === "library-circulation") return result?.success === true && typeof result.circulationId === "string" ? response.status : 503;
    if (kind === "finance-expense") return result?.success === true && typeof result.expenseId === "string" ? response.status : 503;
    if (kind === "academic-journal" || kind === "academic-assessment" || kind === "hris-attendance" || kind === "communication-ticket") return typeof result?.id === "string" ? response.status : 503;
    const confirmed = kind === "tahfidz" ? result?.success === true : ["Hadir", "Ghaib"].includes(result?.status);
    return confirmed && typeof result.recordId === "string" ? response.status : 503;
  });
}

export function OfflineSyncStatus() {
  const { user, role } = useAuth();
  const [entries, setEntries] = useState<OutboxSummary[]>([]);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [error, setError] = useState("");
  const [enabled, setEnabled] = useState(false);
  const allowed = Boolean(user && (
    (supabaseRuntimeEnabled(publicRuntimeConfigValue("VITE_SUPABASE_TAHFIDZ_RUNTIME_ENABLED"))
      && isRolePermissionAllowed(role, "tahfidz.action.record-setoran", user.modulePermissions))
    || (supabaseRuntimeEnabled(publicRuntimeConfigValue("VITE_SUPABASE_BOARDING_ATTENDANCE_RUNTIME_ENABLED"))
      && isRolePermissionAllowed(role, "boarding.action.mark-attendance", user.modulePermissions))
    || (supabaseRuntimeEnabled(publicRuntimeConfigValue("VITE_SUPABASE_BOARDING_PERMITS_RUNTIME_ENABLED"))
      && isRolePermissionAllowed(role, "boarding.tab.permits", user.modulePermissions)
      && isRolePermissionAllowed(role, "boarding.action.request-permit", user.modulePermissions))
    || canQueueLmsSubmission(user)
    || canQueueAssessment(user)
    || canQueueClassAttendance(user)
    || canQueueCommunicationTicket(user)
    || canQueueFinanceExpense(user)
    || canQueueBoardingDiscipline(user)
    || canReadOfflineBills(user)
    || isRolePermissionAllowed(role, "academic.tab.schedule", user.modulePermissions)
    || (isRolePermissionAllowed(role, "hris.tab.attendance", user.modulePermissions)
      && isRolePermissionAllowed(role, "hris.action.record-attendance", user.modulePermissions)
      && isRolePermissionAllowed(role, "hris.field.employee-directory", user.modulePermissions)
      && isRolePermissionAllowed(role, "hris.field.attendance-records", user.modulePermissions))
    || (["Admin", "SuperAdmin", "Ustadz"].includes(role)
      && isRolePermissionAllowed(role, "library.tab.circulation", user.modulePermissions)
      && isRolePermissionAllowed(role, "library.field.circulation-roster", user.modulePermissions)
      && isRolePermissionAllowed(role, "library.action.manage-circulation", user.modulePermissions))
    || isRolePermissionAllowed(role, "academic.action.write-journal", user.modulePermissions)));
  const tenantId = user?.tenantId || "", actorId = user?.uid || "";
  useEffect(() => {
    if (!tenantId || !actorId) { setEntries([]); setError(""); return; }
    const scope = { tenantId, actorId };
    setEnabled(offlineDeviceEnabled(scope));
    let live = true, running = false;
    const refresh = async () => {
      try {
        await pruneOfflineReferences(scope);
        const rows = await listOfflineEntries(scope);
        if (live) setEntries(rows);
      } catch { if (live) setEntries([]); }
    };
    const sync = async () => {
      if (!live || running || !navigator.onLine || !allowed) return;
      running = true;
      try { await syncOfflineOperations(scope, sendOperation); if (live) setError(""); }
      catch { if (live) setError("Antrean lokal belum dapat diperiksa."); }
      finally { running = false; if (live) void refresh(); }
    };
    const update = () => { void refresh(); void sync(); };
    const connection = () => { setOnline(navigator.onLine); update(); };
    update();
    window.addEventListener(OUTBOX_CHANGED, update);
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    const timer = window.setInterval(update, 15000);
    return () => {
      live = false; window.clearInterval(timer);
      window.removeEventListener(OUTBOX_CHANGED, update);
      window.removeEventListener("online", connection); window.removeEventListener("offline", connection);
    };
  }, [tenantId, actorId, allowed]);
  async function handle(id: string, discard: boolean) {
    if (discard && !window.confirm("Hapus salinan lokal yang ditolak ini? Periksa riwayat pada modul terkait karena permintaan mungkin sudah tercatat.")) return;
    try {
      await (discard ? discardBlockedOffline : retryBlockedOffline)({ tenantId, actorId }, id);
      setError("");
    } catch { setError("Antrean lokal belum dapat diperbarui."); }
  }
  async function toggleOffline() {
    const scope = { tenantId, actorId };
    if (!enabled && !window.confirm("Aktifkan penggunaan offline pada perangkat tepercaya ini? Data yang diizinkan disimpan terenkripsi di browser selama paling lama 4 jam.")) return;
    try {
      setOfflineDeviceEnabled(scope, !enabled);
      setEnabled(!enabled);
      if (enabled) { clearOfflineProfilePointer(); await clearOfflineReferences(scope); }
      else if (user) {
        const { data } = await supabase.auth.getSession();
        await saveOfflineProfile(user, data.session?.expires_at);
      }
      setError("");
    } catch { setError("Pengaturan offline belum dapat disimpan."); }
  }
  if (!user || (!allowed && !entries.length && online && !error)) return null;
  return <aside aria-live="polite" className="fixed bottom-4 right-4 z-40 max-w-sm rounded-xl border border-amber-500/50 bg-slate-900 p-3 text-sm text-white shadow-lg">
    {!online && <p className="font-semibold">Koneksi terputus</p>}
    {entries.length > 0 && <p className="font-semibold">{entries.length} catatan dalam antrean lokal</p>}
    {allowed && <button className="mt-1 underline" disabled={!online && !enabled} onClick={() => void toggleOffline()}>
      {enabled ? "Nonaktifkan offline perangkat" : "Aktifkan offline perangkat"}
    </button>}
    {entries.some(e => e.state === "blocked") && <p>Sinkronisasi berikutnya menunggu catatan yang perlu ditinjau.</p>}
    {entries.filter(e => e.state === "blocked").map(e => <BlockedOfflineReview key={tenantId + ":" + actorId + ":" + e.id}
      entry={e} scope={{ tenantId, actorId }} handle={handle} />)}
    {error && <p role="alert">{error}</p>}
  </aside>;
}
