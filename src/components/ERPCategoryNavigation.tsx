import { useId } from "react";

/** Category list that leaves room for the working area on small screens. */
export function ERPCategoryNavigation({ categories, value, onChange }: {
  categories: readonly string[];
  value: string;
  onChange: (category: string) => void;
}) {
  const id = useId();
  if (!categories.length) return null;
  return <div className="w-full border-b border-slate-200 bg-black/20 p-4 dark:border-white/5 @2xl:w-56 @2xl:shrink-0 @2xl:border-b-0 @2xl:border-r print:hidden">
    <label htmlFor={id} className="mb-2 block text-xs font-semibold uppercase tracking-widest text-slate-500 @2xl:hidden">Kategori</label>
    <select id={id} value={value} onChange={event => onChange(event.target.value)}
      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 @2xl:hidden">
      {categories.map(category => <option key={category} value={category}>{category}</option>)}
    </select>
    <nav aria-label="Kategori" className="hidden @2xl:block">
      <p className="mb-3 px-2 text-xs font-semibold uppercase tracking-widest text-slate-500">Kategori</p>
      <div className="space-y-1">{categories.map(category => <button key={category} type="button"
        aria-current={category === value ? "page" : undefined} onClick={() => onChange(category)}
        className={`w-full rounded-md px-3 py-2 text-left text-sm transition-colors ${category === value
          ? "bg-slate-200 text-slate-800 shadow-sm dark:bg-white/10 dark:text-slate-200"
          : "text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-300"}`}>
        {category}
      </button>)}</div>
    </nav>
  </div>;
}
