import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { BookOpen, ChevronLeft, ChevronRight, FileText, Layers, Settings2, SlidersHorizontal, Workflow } from "lucide-react";
import type { ERPSectionItem } from "./ERPSectionNavigation";

const icons: Record<string, typeof Layers> = {
  Pengaturan: Settings2, "Buku & Rekonsiliasi": BookOpen, Laporan: FileText,
  Pengelolaan: SlidersHorizontal, "Jurnal Lintas Modul": Workflow,
};

/** Horizontal groups with a separate list of functions for the selected group. */
export function ERPHierarchicalNavigation({ items, value, onChange, label, children }: {
  items: readonly ERPSectionItem[]; value: string; onChange: (id: string) => void; label: string; children: ReactNode;
}) {
  const selectId = useId();
  const tabStrip = useRef<HTMLElement>(null);
  const [scroll, setScroll] = useState({ left: false, right: false });
  const groups = [...new Set(items.map(item => item.group || "Umum"))];
  const selectedItem = items.find(item => item.id === value);
  const activeGroup = selectedItem ? selectedItem.group || "Umum" : groups[0];
  const activeItems = items.filter(item => (item.group || "Umum") === activeGroup);
  useEffect(() => {
    const strip = tabStrip.current;
    if (!strip) return;
    const update = () => setScroll({ left: strip.scrollLeft > 1, right: strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1 });
    const observer = new ResizeObserver(update);
    observer.observe(strip); strip.addEventListener("scroll", update, { passive: true }); update();
    return () => { observer.disconnect(); strip.removeEventListener("scroll", update); };
  }, [groups.length]);
  useEffect(() => {
    const strip = tabStrip.current;
    const selected = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!strip || !selected) return;
    const bounds = strip.getBoundingClientRect(), tab = selected.getBoundingClientRect();
    if (tab.left < bounds.left) strip.scrollBy({ left: tab.left - bounds.left, behavior: "smooth" });
    else if (tab.right > bounds.right) strip.scrollBy({ left: tab.right - bounds.right, behavior: "smooth" });
  }, [activeGroup]);
  const move = (direction: number) => tabStrip.current?.scrollBy({ left: direction * 200, behavior: "smooth" });
  const selectGroup = (group: string) => {
    const first = items.find(item => (item.group || "Umum") === group);
    if (first && group !== activeGroup) onChange(first.id);
  };
  return <div className="@container min-w-0 space-y-4">
    {groups.length > 1 && <label className="block @2xl:hidden">
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Bagian</span>
      <select data-erp-group-select value={activeGroup} onChange={event => selectGroup(event.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900">
        {groups.map(group => <option key={group} value={group}>{group}</option>)}
      </select>
    </label>}
    {groups.length > 0 && <div className="hidden min-w-0 items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 p-1.5 dark:border-slate-700 dark:bg-slate-900 @2xl:flex">
      {scroll.left && <button type="button" aria-label="Gulir tab ke kiri" onClick={() => move(-1)} className="shrink-0 rounded-lg p-2"><ChevronLeft size={18} /></button>}
      <nav ref={tabStrip} data-erp-section-groups aria-label={label} className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
      {groups.map(group => {
        const Icon = icons[group] || Layers;
        return <button type="button" key={group} aria-pressed={activeGroup === group} onClick={() => {
          selectGroup(group);
        }} className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold ${activeGroup === group
          ? "bg-emerald-100 text-emerald-900 dark:bg-slate-800 dark:text-emerald-300"
          : "text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"}`}><Icon size={17} />{group}</button>;
      })}
      </nav>
      {scroll.right && <button type="button" aria-label="Gulir tab ke kanan" onClick={() => move(1)} className="shrink-0 rounded-lg p-2"><ChevronRight size={18} /></button>}
    </div>}
    <div className="grid min-w-0 items-start rounded-xl border border-slate-200 dark:border-slate-700 @2xl:grid-cols-[minmax(11rem,15rem)_minmax(0,1fr)]">
      <div className="border-b border-slate-200 p-3 dark:border-slate-700 @2xl:border-b-0 @2xl:border-r">
        <label htmlFor={selectId} className="mb-2 block px-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Kategori</label>
        <select id={selectId} data-erp-section-select value={value} onChange={event => onChange(event.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm dark:border-slate-700 dark:bg-slate-900 @2xl:hidden">
          {activeItems.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <nav aria-label={label + " — kategori"} className="erp-section-navigation hidden space-y-1 @2xl:block">
          {activeItems.map(item => <button type="button" key={item.id} aria-current={value === item.id ? "page" : undefined}
            aria-pressed={value === item.id} onClick={() => onChange(item.id)}
            className={`block w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium ${value === item.id
              ? "bg-emerald-100 text-emerald-900 dark:bg-slate-800 dark:text-emerald-300"
              : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>{item.label}</button>)}
        </nav>
      </div>
      <div className="min-w-0 space-y-4 p-3 md:p-4">{children}</div>
    </div>
  </div>;
}
