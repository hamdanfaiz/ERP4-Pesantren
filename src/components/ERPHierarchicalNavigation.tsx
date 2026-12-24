import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { BookOpen, ChevronLeft, ChevronRight, FileText, Layers, Settings2, SlidersHorizontal, Workflow } from "lucide-react";
import type { ERPSectionItem } from "./ERPSectionNavigation";
import { ERPSectionSearch } from "./ERPSectionSearch";

const icons: Record<string, typeof Layers> = {
  Pengaturan: Settings2, "Buku & Rekonsiliasi": BookOpen, Laporan: FileText,
  Pengelolaan: SlidersHorizontal, "Jurnal Lintas Modul": Workflow,
};

/** Horizontal groups with a separate list of functions for the selected group. */
export function ERPHierarchicalNavigation({ items, value, onChange, label, children }: {
  items: readonly ERPSectionItem[]; value: string; onChange: (id: string) => void; label: string; children: ReactNode;
}) {
  const selectId = useId();
  const compactSelectId = useId();
  const compactGroupId = useId();
  const lastSelection = useRef(new Map<string, string>());
  const tabStrip = useRef<HTMLElement>(null);
  const categoryList = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const [scroll, setScroll] = useState({ left: false, right: false });
  const groups = [...new Set(items.map(item => item.group || "Umum"))];
  const groupSignature = groups.join("\u0000");
  const selectedItem = items.find(item => item.id === value);
  const activeGroup = selectedItem ? selectedItem.group || "Umum" : groups[0];
  const activeItems = items.filter(item => (item.group || "Umum") === activeGroup);
  useEffect(() => {
    if (selectedItem) lastSelection.current.set(selectedItem.group || "Umum", selectedItem.id);
  }, [selectedItem?.id, activeGroup]);
  useLayoutEffect(() => {
    if (!focusRequest || !content.current) return;
    const target = content.current;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [focusRequest]);
  useEffect(() => {
    const list = categoryList.current;
    const current = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !current || !list.clientHeight) return;
    const bounds = list.getBoundingClientRect(), item = current.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  }, [value, activeGroup]);
  useEffect(() => {
    const strip = tabStrip.current;
    if (!strip) return;
    const update = () => setScroll({ left: strip.scrollLeft > 1, right: strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1 });
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : undefined;
    const observeChildren = () => Array.from(strip.children).forEach(child => observer?.observe(child));
    const mutationObserver = typeof MutationObserver !== "undefined" ? new MutationObserver(() => {
      observeChildren();
      update();
    }) : undefined;
    observer?.observe(strip);
    observeChildren();
    mutationObserver?.observe(strip, { childList: true, subtree: true, characterData: true });
    strip.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
    return () => {
      observer?.disconnect(); mutationObserver?.disconnect();
      strip.removeEventListener("scroll", update); window.removeEventListener("resize", update);
    };
  }, [groupSignature]);
  useEffect(() => {
    const strip = tabStrip.current;
    const selected = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!strip || !selected) return;
    const bounds = strip.getBoundingClientRect(), tab = selected.getBoundingClientRect();
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    if (tab.left < bounds.left) strip.scrollBy({ left: tab.left - bounds.left, behavior });
    else if (tab.right > bounds.right) strip.scrollBy({ left: tab.right - bounds.right, behavior });
  }, [activeGroup]);
  const move = (direction: number) => {
    const strip = tabStrip.current;
    if (!strip) return;
    const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
    const targetScroll = Math.max(0, Math.min(maxScroll, strip.scrollLeft + direction * 200));
    strip.scrollBy({ left: direction * 200,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    setScroll({ left: targetScroll > 1, right: targetScroll < maxScroll - 1 });
  };
  const selectGroup = (group: string) => {
    const members = items.filter(item => (item.group || "Umum") === group);
    const first = members.find(item => item.id === lastSelection.current.get(group)) || members[0];
    if (first && group !== activeGroup) onChange(first.id);
  };
  const selectSearchResult = (id: string) => {
    onChange(id);
    setFocusRequest(count => count + 1);
  };
  return <div className="@container min-w-0 space-y-4">
    <ERPSectionSearch items={items} value={value} onChange={selectSearchResult} />
    {selectedItem && <nav aria-label="Posisi bagian" className="text-sm text-slate-600 dark:text-slate-400 print:hidden">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <li>{label}</li>
        {groups.length > 1 && <li className="inline-flex items-center gap-1.5"><ChevronRight size={14} aria-hidden="true" />{activeGroup}</li>}
        <li aria-current="page" className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300"><ChevronRight size={14} aria-hidden="true" />{selectedItem.label}</li>
      </ol>
    </nav>}
    <div className="space-y-2 @2xl:hidden">
      {groups.length > 1 && <div>
        <label htmlFor={compactGroupId} className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Bagian modul</label>
        <select id={compactGroupId} data-erp-group-select value={activeGroup} onChange={event => selectGroup(event.target.value)}
          className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          {groups.map(group => <option key={group} value={group}>{group}</option>)}
        </select>
      </div>}
      <div>
        <label htmlFor={compactSelectId} className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{groups.length > 1 ? "Kategori" : label}</label>
        <select id={compactSelectId} data-erp-section-select value={value} onChange={event => onChange(event.target.value)}
          className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          {activeItems.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </div>
    </div>
    <div className="hidden @2xl:block @4xl:hidden">
      <div>
        <label htmlFor={selectId} className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{groups.length > 1 ? "Kategori" : label}</label>
        <select id={selectId} data-erp-section-select value={value} onChange={event => onChange(event.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900">
          {activeItems.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </div>
    </div>
    {groups.length > 1 && <div className="hidden min-w-0 items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 p-1.5 dark:border-slate-700 dark:bg-slate-900 @2xl:flex">
      <span className="shrink-0 px-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Submodul</span>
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
    <div className="grid min-w-0 items-start @4xl:rounded-xl @4xl:border @4xl:border-slate-200 dark:@4xl:border-slate-700 @4xl:grid-cols-[minmax(11rem,15rem)_minmax(0,1fr)]">
      <div className="hidden min-w-0 border-r border-slate-200 p-3 dark:border-slate-700 @4xl:block">
        <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Kategori</p>
        <nav ref={categoryList} aria-label={label + " — kategori"} className="erp-section-navigation max-h-[65vh] space-y-1 overflow-y-auto">
          {activeItems.map(item => <button type="button" key={item.id} aria-current={value === item.id ? "page" : undefined}
            aria-pressed={value === item.id} onClick={() => onChange(item.id)}
            className={`block w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium ${value === item.id
              ? "bg-emerald-100 text-emerald-900 dark:bg-slate-800 dark:text-emerald-300"
              : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>{item.label}</button>)}
        </nav>
      </div>
      <div ref={content} tabIndex={-1} role="region" aria-label={selectedItem?.label || label}
        className="min-w-0 scroll-mt-24 space-y-4 @4xl:p-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600">{children}</div>
    </div>
  </div>;
}
