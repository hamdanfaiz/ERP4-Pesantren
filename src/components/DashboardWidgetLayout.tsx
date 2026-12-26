import React, { useEffect, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, GripVertical, Settings2 } from "lucide-react";
import { DASHBOARD_WIDGETS, availableDashboardLayout, defaultDashboardLayout, isDashboardLayout, moveDashboardWidget, normalizeDashboardLayout,
  type DashboardLayoutItem, type DashboardWidgetId, type DashboardWidgetWidth } from "../lib/dashboardLayout";
import { getAccessToken } from "../authSession";

export function DashboardWidgetLayout({ tenantId, userId, widgets, onLayoutSaved }: {
  tenantId?: string; userId?: string; widgets: Partial<Record<DashboardWidgetId, ReactNode>>; onLayoutSaved?: () => void;
}) {
  const [layout, setLayout] = useState(defaultDashboardLayout);
  const [draft, setDraft] = useState<DashboardLayoutItem[] | null>(null);
  const [dragged, setDragged] = useState<DashboardWidgetId | null>(null);
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);
  const [customizable, setCustomizable] = useState(true);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!tenantId || !userId) return;
    const controller = new AbortController();
    setReady(false); setNotice(""); setDraft(null); setLayout(defaultDashboardLayout());
    void (async () => {
      try {
        const token = await getAccessToken();
        const response = await fetch("/api/dashboard/layout", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal });
        const payload = await response.json();
        if (!response.ok || !(payload.layout === null || isDashboardLayout(payload.layout))) throw new Error();
        if (!controller.signal.aborted) {
          setLayout(normalizeDashboardLayout(payload.layout));
          setCustomizable(payload.customizable !== false);
          setReady(true);
          if (payload.customizable === false) setNotice("Pengaturan dashboard pribadi belum tersedia. Ringkasan bawaan tetap ditampilkan.");
        }
      } catch { if (!controller.signal.aborted) setNotice("Pengaturan dashboard belum dapat dimuat."); }
    })();
    return () => controller.abort();
  }, [tenantId, userId, attempt]);
  const available = (item: DashboardLayoutItem) => widgets[item.id] != null;
  const availableIds = new Set(DASHBOARD_WIDGETS.filter(item => widgets[item.id] != null).map(item => item.id));
  const effectiveLayout = availableDashboardLayout(layout, availableIds);
  const adjusted = effectiveLayout !== layout;
  const editable = draft?.filter(available) || [];
  const displayed = effectiveLayout.filter(item => available(item) && item.visible);
  function update(id: DashboardWidgetId, patch: Partial<DashboardLayoutItem>) {
    setDraft(current => current?.map(item => item.id === id ? { ...item, ...patch } : item) || null);
  }
  function move(id: DashboardWidgetId, target: DashboardWidgetId) {
    setDraft(current => current ? moveDashboardWidget(current, id, target) : null);
  }
  async function save() {
    if (!draft || !userId || saving || !draft.some(item => available(item) && item.visible)) return;
    setSaving(true); setNotice("");
    try {
      const token = await getAccessToken();
      const response = await fetch("/api/dashboard/layout", { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ userId, layout: draft }) });
      const payload = await response.json();
      if (!response.ok || !isDashboardLayout(payload.layout)) throw new Error();
      setLayout(payload.layout); setDraft(null); setNotice("Tampilan dashboard berhasil disimpan."); onLayoutSaved?.();
    } catch { setNotice("Tampilan dashboard belum dapat disimpan. Silakan coba kembali."); }
    finally { setSaving(false); }
  }
  return <section className="space-y-4" aria-label="Widget dashboard">
    {tenantId && userId && customizable && <div className="flex justify-end">{!ready && notice && <button type="button" onClick={() => setAttempt(value => value + 1)} className="px-3 text-sm underline">Coba lagi</button>}
      <button type="button" disabled={!ready || saving || !availableIds.size} onClick={() => { setDraft(effectiveLayout); setNotice(""); }}
      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700"><Settings2 size={16} /> Atur dashboard</button></div>}
    {notice && <p role="status" className="text-sm text-slate-600 dark:text-slate-300">{notice}</p>}
    {adjusted && <p role="status" className="text-sm text-slate-600 dark:text-slate-300">Tampilan disesuaikan dengan akses akun Anda. Simpan pengaturan untuk menetapkan pilihan baru.</p>}
    {draft && <section aria-label="Pengaturan widget" className="space-y-3 rounded-xl border border-slate-300 p-4 dark:border-slate-700">
      <h2 className="font-semibold">Pengaturan widget</h2>
      <p className="text-sm text-slate-600 dark:text-slate-300">Pilih widget, ukuran, dan urutan. Seret atau gunakan tombol panah untuk mengurutkan.</p>
      <ul className="space-y-2">{editable.map((item, index) => <li key={item.id} draggable onDragStart={event => {
        event.dataTransfer.setData("text/plain", item.id); event.dataTransfer.effectAllowed = "move"; setDragged(item.id);
      }}
        onDragEnd={() => setDragged(null)} onDragOver={event => event.preventDefault()}
        onDrop={event => { event.preventDefault(); if (dragged) move(dragged, item.id); setDragged(null); }}
        className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2 dark:border-slate-700">
        <GripVertical size={16} aria-hidden="true" className="text-slate-400" />
        <label className="flex min-w-0 flex-1 items-center gap-2 text-sm"><input type="checkbox" checked={item.visible}
          onChange={event => update(item.id, { visible: event.target.checked })} />{DASHBOARD_WIDGETS.find(widget => widget.id === item.id)?.label}</label>
        <select aria-label={`Ukuran ${DASHBOARD_WIDGETS.find(widget => widget.id === item.id)?.label}`} value={item.width}
          onChange={event => update(item.id, { width: Number(event.target.value) as DashboardWidgetWidth })}
          className="rounded-md border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700">
          <option value={1}>Kecil</option><option value={2}>Sedang</option><option value={4}>Penuh</option></select>
        <button type="button" aria-label={`Naikkan ${item.id}`} disabled={index === 0} onClick={() => move(item.id, editable[index - 1].id)} className="p-2 disabled:opacity-30"><ArrowUp size={16} /></button>
        <button type="button" aria-label={`Turunkan ${item.id}`} disabled={index === editable.length - 1} onClick={() => move(item.id, editable[index + 1].id)} className="p-2 disabled:opacity-30"><ArrowDown size={16} /></button>
      </li>)}</ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={saving || !editable.some(item => item.visible)} onClick={() => void save()} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Menyimpan…" : "Simpan"}</button>
        <button type="button" onClick={() => setDraft(defaultDashboardLayout())} className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700">Pulihkan bawaan</button>
        <button type="button" onClick={() => { setDraft(null); setDragged(null); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700">Batal</button>
      </div>
    </section>}
    {displayed.length ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{displayed.map(item =>
      <div key={item.id} className={item.width === 4 ? "min-w-0 sm:col-span-2 xl:col-span-4" : item.width === 2 ? "min-w-0 sm:col-span-2 xl:col-span-2" : "min-w-0"}>{widgets[item.id]}</div>
    )}</div> : <p className="text-sm text-slate-600 dark:text-slate-300">Tidak ada ringkasan yang tersedia untuk akses akun Anda.</p>}
  </section>;
}
