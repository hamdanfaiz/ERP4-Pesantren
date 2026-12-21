import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { ERPSectionItem } from "./ERPSectionNavigation";

const normalize = (text: string) => text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("id-ID");

/** Search only the sections already available to the current account. */
export function ERPSectionSearch({ items, value, onChange }: {
  items: readonly ERPSectionItem[]; value: string; onChange: (id: string) => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const results = useMemo(() => {
    const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return items.filter(item => words.every(word => normalize(item.label + " " + (item.group || "")).includes(word)));
  }, [items, query]);
  const activeIndex = Math.min(index, Math.max(0, results.length - 1));
  const close = (restoreFocus: boolean) => {
    setOpen(false); setQuery(""); setIndex(0);
    if (restoreFocus) trigger.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        setOpen(false); setQuery(""); setIndex(0);
      }
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useEffect(() => {
    const container = list.current;
    const option = container?.children[activeIndex] as HTMLElement | undefined;
    if (!container || !option) return;
    if (option.offsetTop < container.scrollTop) container.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > container.scrollTop + container.clientHeight)
      container.scrollTop = option.offsetTop + option.offsetHeight - container.clientHeight;
  }, [activeIndex, results]);
  if (items.length < 6) return null;
  const select = (item: ERPSectionItem) => { onChange(item.id); close(true); };
  return <div ref={root} className="space-y-2 print:hidden" onBlur={event => {
    if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) close(false);
  }}>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls={open ? id + "-search" : undefined}
      onClick={() => open ? close(false) : setOpen(true)}
      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
      <Search size={16} aria-hidden="true" />Cari bagian
    </button>
    {open && <div id={id + "-search"} className="space-y-2 rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="sr-only">Cari submodul atau kategori</label>
        <input ref={input} id={id} role="combobox" aria-autocomplete="list" aria-expanded={results.length > 0}
          aria-controls={id + "-results"} aria-activedescendant={results.length ? id + "-option-" + activeIndex : undefined}
          value={query} placeholder="Cari submodul atau kategori…"
          onChange={event => { setQuery(event.target.value); setIndex(0); }}
          onKeyDown={event => {
            if (event.key === "Escape") { event.preventDefault(); close(true); }
            else if (event.key === "ArrowDown" && results.length) { event.preventDefault(); setIndex((activeIndex + 1) % results.length); }
            else if (event.key === "ArrowUp" && results.length) { event.preventDefault(); setIndex((activeIndex + results.length - 1) % results.length); }
            else if (event.key === "Enter") { event.preventDefault(); if (results[activeIndex]) select(results[activeIndex]); }
          }}
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-emerald-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
        <button type="button" onClick={() => close(true)} aria-label="Tutup pencarian" className="rounded-lg p-2"><X size={18} /></button>
      </div>
      <div ref={list} id={id + "-results"} role="listbox" aria-label="Hasil pencarian bagian" className="relative max-h-64 overflow-y-auto">
        {results.map((item, i) => <div key={item.id} id={id + "-option-" + i} role="option"
          aria-selected={i === activeIndex} onMouseDown={event => event.preventDefault()} onClick={() => select(item)}
          className={`cursor-pointer rounded-lg px-3 py-2 text-sm ${i === activeIndex ? "bg-emerald-100 text-emerald-900 dark:bg-slate-800 dark:text-emerald-300" : "text-slate-700 dark:text-slate-200"}`}>
          <span className="font-medium">{item.label}</span>{item.group && <span className="ml-2 text-xs">· {item.group}</span>}
          {item.id === value && <span className="ml-2 text-xs">· Sedang dibuka</span>}
        </div>)}
      </div>
      <p role="status" className="text-xs text-slate-500 dark:text-slate-400">{!query.trim() ? "Ketik nama bagian yang ingin dibuka."
        : results.length ? `${results.length} bagian ditemukan.` : "Tidak ada bagian yang cocok."}</p>
    </div>}
  </div>;
}
