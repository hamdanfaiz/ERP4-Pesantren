import React, { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { getAccessToken } from "../authSession";
import { isRolePermissionAllowed } from "../rbac";
import { projectHeaderNotifications, type HeaderNotification } from "../lib/headerNotifications";

export function HeaderNotifications({ onOpenCommunication }: { onOpenCommunication: () => void }) {
  const { user, role } = useAuth();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [items, setItems] = useState<HeaderNotification[]>([]);
  const container = useRef<HTMLDivElement>(null);
  const canAnnouncements = isRolePermissionAllowed(role, "communication.tab.announcements", user?.modulePermissions);
  const canAcknowledge = isRolePermissionAllowed(role, "communication.action.acknowledge-announcement", user?.modulePermissions);
  const canMessages = isRolePermissionAllowed(role, "communication.tab.messages", user?.modulePermissions)
    && isRolePermissionAllowed(role, "communication.field.direct-messages", user?.modulePermissions);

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
    if (!open || !user?.uid || (!canAnnouncements && !canMessages)) return;
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    setItems([]);
    const load = async () => {
      const token = await getAccessToken();
      if (!token) throw new Error("Sesi berakhir");
      const read = async (path: string, field: string): Promise<unknown[]> => {
        const response = await fetch(path, {
          headers: { Authorization: "Bearer " + token, Accept: "application/json" },
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error("Data tidak tersedia");
        const data = await response.json();
        return Array.isArray(data[field]) ? data[field] : [];
      };
      const [announcements, messages] = await Promise.allSettled([
        canAnnouncements ? read("/api/communication/announcements", "announcements") : Promise.resolve([]),
        canMessages ? read("/api/communication/ops", "messages") : Promise.resolve([]),
      ]);
      if (controller.signal.aborted) return;
      setFailed(announcements.status === "rejected" || messages.status === "rejected");
      setItems(projectHeaderNotifications(
        announcements.status === "fulfilled" ? announcements.value : [],
        messages.status === "fulfilled" ? messages.value : [], user.uid, canAcknowledge,
      ));
    };
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [open, user?.uid, user?.tenantId, canAnnouncements, canMessages, canAcknowledge]);

  if (!user || (!canAnnouncements && !canMessages)) return null;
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
          {!failed && items.length === 0 && <p className="p-4 text-sm text-slate-500">Belum ada notifikasi.</p>}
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
      <button type="button" onClick={() => { setOpen(false); onOpenCommunication(); }}
        className="w-full border-t border-slate-200 px-4 py-3 text-left text-sm font-semibold text-emerald-600 hover:underline dark:border-slate-700 dark:text-emerald-400">
        Buka Pusat Komunikasi
      </button>
    </section>}
  </div>;
}
