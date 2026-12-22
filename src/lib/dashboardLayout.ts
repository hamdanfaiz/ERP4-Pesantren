export const DASHBOARD_WIDGETS = [
  { id: "admissions", label: "Total pendaftar PPDB", width: 1 },
  { id: "students", label: "Santri aktif", width: 1 },
  { id: "outstanding", label: "Sisa tagihan", width: 1 },
  { id: "wallet", label: "Saldo titipan santri", width: 1 },
  { id: "cashflow", label: "Arus kas", width: 1 },
  { id: "admission-chart", label: "Alur pendaftaran PPDB", width: 2 },
  { id: "cashflow-chart", label: "Arus kas tercatat", width: 2 },
  { id: "cashflow-trend", label: "Perbandingan arus kas bulanan", width: 4 },
  { id: "payment-status", label: "Status pembayaran", width: 4 },
] as const;
export type DashboardWidgetId = typeof DASHBOARD_WIDGETS[number]["id"];
export type DashboardWidgetWidth = 1 | 2 | 4;
export type DashboardLayoutItem = { id: DashboardWidgetId; visible: boolean; width: DashboardWidgetWidth };

export function defaultDashboardLayout(): DashboardLayoutItem[] {
  return DASHBOARD_WIDGETS.map(({ id, width }) => ({ id, width, visible: true }));
}

export function normalizeDashboardLayout(value: unknown): DashboardLayoutItem[] {
  const defaults = defaultDashboardLayout();
  if (!Array.isArray(value)) return defaults;
  const result: DashboardLayoutItem[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const base = defaults.find(entry => entry.id === item.id);
    if (!base || result.some(entry => entry.id === base.id)) continue;
    result.push({ id: base.id, visible: typeof item.visible === "boolean" ? item.visible : true,
      width: [1, 2, 4].includes(item.width) ? item.width as DashboardWidgetWidth : base.width });
  }
  return [...result, ...defaults.filter(item => !result.some(entry => entry.id === item.id))];
}

export function moveDashboardWidget(items: DashboardLayoutItem[], id: DashboardWidgetId, target: DashboardWidgetId) {
  const from = items.findIndex(item => item.id === id), to = items.findIndex(item => item.id === target);
  if (from < 0 || to < 0 || from === to) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

// A saved layout can outlive the permissions that made its visible widgets
// available. Keep the saved preference intact and provide a usable view until
// the user explicitly saves a new layout.
export function availableDashboardLayout(items: DashboardLayoutItem[], available: ReadonlySet<DashboardWidgetId>): DashboardLayoutItem[] {
  if (!available.size || items.some(item => available.has(item.id) && item.visible)) return items;
  return items.map(item => available.has(item.id) ? { ...item, visible: true } : item);
}

export function isDashboardLayout(value: unknown): value is DashboardLayoutItem[] {
  if (!Array.isArray(value) || value.length !== DASHBOARD_WIDGETS.length) return false;
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object" || Object.keys(item).some(key => !["id", "visible", "width"].includes(key))
      || !DASHBOARD_WIDGETS.some(widget => widget.id === item.id) || seen.has(item.id)
      || typeof item.visible !== "boolean" || ![1, 2, 4].includes(item.width)) return false;
    seen.add(item.id);
  }
  return value.some(item => item.visible);
}
