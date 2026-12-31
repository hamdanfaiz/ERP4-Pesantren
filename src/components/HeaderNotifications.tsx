import React, { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { getAccessToken } from "../authSession";
import { isRolePermissionAllowed } from "../rbac";
import { hasPendingCounselingConsent, projectHeaderNotifications, type HeaderNotification } from "../lib/headerNotifications";

export function HeaderNotifications({ onOpenCommunication, onOpenCounselingConsent }: {
  onOpenCommunication: () => void;
  onOpenCounselingConsent: () => void;
}) {
  const { user, role } = useAuth();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [items, setItems] = useState<HeaderNotification[]>([]);
  const [billReminders, setBillReminders] = useState<{ id: string; scheduled_at: string; read_at: string | null }[]>([]);
  const [counselingConsentPending, setCounselingConsentPending] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const canAnnouncements = isRolePermissionAllowed(role, "communication.tab.announcements", user?.modulePermissions);
  const canAcknowledge = isRolePermissionAllowed(role, "communication.action.acknowledge-announcement", user?.modulePermissions);
  const canMessages = isRolePermissionAllowed(role, "communication.tab.messages", user?.modulePermissions)
    && isRolePermissionAllowed(role, "communication.field.direct-messages", user?.modulePermissions);
  const canBills = role === "Walisantri"
    && isRolePermissionAllowed(role, "finance.tab.bills", user?.modulePermissions)
    && isRolePermissionAllowed(role, "finance.field.student-billing", user?.modulePermissions);
  const canCounselingConsent = isRolePermissionAllowed(role, "boarding.tab.counseling-consent", user?.modulePermissions)
    && isRolePermissionAllowed(role, "boarding.action.respond-counseling-consent", user?.modulePermissions);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !user?.uid || (!canAnnouncements && !canMessages && !canBills && !canCounselingConsent)) return;
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    setItems([]);
    setBillReminders([]);
    setCounselingConsentPending(false);
    const load = async () => {
      const token = await getAccessToken();
      if (!token) throw new Error("Sesi berakhir");
      const read = async (path: string, field: string, optionalRuntime = false): Promise<unknown[]> => {
        const response = await fetch(path, {
          headers: { Authorization: "Bearer " + token, Accept: "application/json" },
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) {
          if (optionalRuntime && response.status === 503 && (await response.json().catch(() => ({}))).code === "FEATURE_UNAVAILABLE") return [];
          throw new Error("Data tidak tersedia");
        }
        const data = await response.json();
        return Array.isArray(data[field]) ? data[field] : [];
      };
      const [announcements, messages, reminders, counselingRequests] = await Promise.allSettled([
        canAnnouncements ? read("/api/communication/announcements", "announcements") : Promise.resolve([]),
        canMessages ? read("/api/communication/ops", "messages") : Promise.resolve([]),
        canBills ? read("/api/finance/my-bill-reminders", "reminders", true) : Promise.resolve([]),
        canCounselingConsent ? read("/api/boarding/counseling/consent-requests", "requests", true) : Promise.resolve([]),
      ]);
      if (controller.signal.aborted) return;
      setFailed(announcements.status === "rejected" || messages.status === "rejected"
        || reminders.status === "rejected" || counselingRequests.status === "rejected");
      if (reminders.status === "fulfilled") setBillReminders(reminders.value.filter((value): value is { id: string; scheduled_at: string; read_at: string | null } =>
        !!value && typeof value === "object" && typeof (value as any).id === "string" && typeof (value as any).scheduled_at === "string"));
      setItems(projectHeaderNotifications(
        announcements.status === "fulfilled" ? announcements.value : [],
        messages.status === "fulfilled" ? messages.value : [], user.uid, canAcknowledge,
      ));
      setCounselingConsentPending(counselingRequests.status === "fulfilled"
        && hasPendingCounselingConsent(counselingRequests.value, role));
    };
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [open, user?.uid, user?.tenantId, canAnnouncements, canMessages, canAcknowledge, canBills, canCounselingConsent, role]);

  async function markBillRead(id: string) {
    setReading(id);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Sesi berakhir");
      const response = await fetch("/api/finance/my-bill-reminders", { method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
      if (!response.ok || !(await response.json()).read) throw new Error("Notifikasi tidak tersedia");
      setBillReminders(old => old.map(item => item.id === id ? { ...item, read_at: new Date().toISOString() } : item));
    } catch { setFailed(true); } finally { setReading(null); }
  }
  if (!user || (!canAnnouncements && !canMessages && !canBills && !canCounselingConsent)) return null;
  return <div ref={container} className="relative">
    <button type="button" aria-label="Notifikasi" aria-expanded={open} aria-controls="header-notifications"
      title="Notifikasi" onClick={() => setOpen(value => !value)}
      className="rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-emerald-600 dark:text-slate-400 dark:hover:bg-white/10">
      <Bell className="h-5 w-5" aria-hidden="true" />
    </button>
    {open && <section id="header-notifications" aria-label="Notifikasi" className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[85vw] rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
      <div className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-100">Notifikasi</div>
      <div className="max-h-80 overflow-y-auto" aria-live="polite">
        {loading ? <p className="p-4 text-sm text-slate-500">Memuat notifikasi…</p> : <>
          {failed && <p className="p-4 text-sm text-amber-600 dark:text-amber-400">Sebagian notifikasi belum dapat dimuat.</p>}
          {!failed && items.length === 0 && billReminders.length === 0 && !counselingConsentPending
            && <p className="p-4 text-sm text-slate-500">Belum ada notifikasi.</p>}
          {billReminders.map(item => <div key={item.id} className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-500">Tagihan
              {!item.read_at && <span className="h-2 w-2 rounded-full bg-emerald-500" aria-label="Belum dibaca" />}</div>
            <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-slate-100">Pengingat tagihan</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Silakan periksa rincian pada menu Finance.</p>
            {!item.read_at && <button type="button" disabled={reading !== null} onClick={() => { void markBillRead(item.id); }}
              className="mt-2 text-sm font-semibold text-emerald-600 hover:underline dark:text-emerald-400">Tandai dibaca</button>}
          </div>)}
          {counselingConsentPending && <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <div className="text-xs text-slate-500">Persetujuan Konseling · perlu ditanggapi</div>
            <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">Ada permintaan sesi konseling yang menunggu tanggapan Anda.</p>
            <button type="button" onClick={() => { setOpen(false); onOpenCounselingConsent(); }}
              className="mt-2 text-sm font-semibold text-emerald-600 hover:underline dark:text-emerald-400">Tinjau persetujuan</button>
          </div>}
          {items.map(item => <div key={item.key} className="border-b border-slate-100 px-4 py-3 last:border-b-0 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>{item.kind === "announcement" ? "Pengumuman" : "Pesan langsung"}</span>
              {item.unread && <span className="h-2 w-2 rounded-full bg-emerald-500" aria-label="Belum dibaca" />}
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-slate-100">{item.title}</p>
            <p className="mt-1 break-words text-sm text-slate-600 dark:text-slate-300">{item.preview}</p>
          </div>)}
        </>}
      </div>
      {(canAnnouncements || canMessages) && <button type="button" onClick={() => { setOpen(false); onOpenCommunication(); }}
        className="w-full border-t border-slate-200 px-4 py-3 text-left text-sm font-semibold text-emerald-600 hover:underline dark:border-slate-700 dark:text-emerald-400">
        Buka Pusat Komunikasi
      </button>}
    </section>}
  </div>;
}
