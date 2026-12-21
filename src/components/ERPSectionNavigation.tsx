import { useId, type ReactNode } from "react";
import { ERPHierarchicalNavigation } from "./ERPHierarchicalNavigation";

export type ERPSectionItem = { id: string; label: string; group?: string };

export function groupERPSections(items: readonly ERPSectionItem[], groups: Record<string, readonly string[]>) {
  const groupById = new Map(Object.entries(groups).flatMap(([group, ids]) => ids.map(id => [id, group] as const)));
  return items.map(item => ({ ...item, group: groupById.get(item.id) }));
}

/** Responsive navigation for modules with many related sections. */
export function ERPSectionNavigation({ items, value, onChange, label, children }: {
  items: readonly ERPSectionItem[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  children: ReactNode;
}) {
  const selectId = useId();
  const groups = [...new Set(items.map(item => item.group || ""))];
  if (items.some(item => item.group)) return <ERPHierarchicalNavigation items={items} value={value} onChange={onChange} label={label}>{children}</ERPHierarchicalNavigation>;
  return <div className={`grid min-w-0 items-start gap-4 ${items.length ? "md:grid-cols-[minmax(12rem,15rem)_minmax(0,1fr)]" : ""}`}>
    {items.length > 0 && <>
      <div className="md:hidden">
        <label htmlFor={selectId} className="mb-1 block text-sm font-semibold">{label}</label>
        <select id={selectId} data-erp-section-select value={value} onChange={event => onChange(event.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900">
          {groups.map(group => <optgroup key={group || "default"} label={group || label}>
            {items.filter(item => (item.group || "") === group).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </optgroup>)}
        </select>
      </div>
      <nav aria-label={label} className="erp-section-navigation hidden max-h-[calc(100vh-2rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900 md:sticky md:top-4 md:block">
        {groups.map(group => <div key={group || "default"} className="mb-2 last:mb-0">
          {group && <p className="px-3 pb-1 pt-3 text-xs font-semibold text-slate-500 dark:text-slate-400">{group}</p>}
          {items.filter(item => (item.group || "") === group).map(item => <button key={item.id} type="button"
            aria-current={value === item.id ? "page" : undefined} aria-pressed={value === item.id} onClick={() => onChange(item.id)}
            className={`block w-full rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${value === item.id
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
              : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>{item.label}</button>)}
        </div>)}
      </nav>
    </>}
    <div className="min-w-0 space-y-4">{children}</div>
  </div>;
}
