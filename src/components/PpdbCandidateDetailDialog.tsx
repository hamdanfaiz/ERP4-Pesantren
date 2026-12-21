import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function PpdbCandidateDetailDialog({ name, onClose, children }: {
  name: string; onClose: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);
  return <dialog ref={dialog} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose(); }}
    className="m-auto max-h-[92dvh] w-[min(96vw,70rem)] max-w-none overflow-y-auto rounded-2xl border border-slate-300 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
    <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <div><p className="text-sm text-slate-500 dark:text-slate-400">Detail calon santri</p><h2 id={titleId} className="text-lg font-semibold">{name}</h2></div>
      <button type="button" aria-label="Tutup detail calon santri" onClick={onClose} className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800"><X size={20} /></button>
    </header>
    <div className="space-y-4 p-4 md:p-6">{children}</div>
  </dialog>;
}
