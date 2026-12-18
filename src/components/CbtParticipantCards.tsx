import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { buildCbtParticipantCards, type CbtCardSource, type CbtParticipantCard } from "../lib/cbtParticipantCards";

export function CbtParticipantCards({ rows }: { rows: CbtCardSource[] }) {
  const available = rows.slice(0, 100);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [printing, setPrinting] = useState<CbtParticipantCard[] | null>(null);
  const cards = buildCbtParticipantCards(available, selected);
  useEffect(() => {
    if (!printing?.length) return;
    const done = () => setPrinting(null);
    window.addEventListener("afterprint", done);
    const timer = window.setTimeout(() => window.print(), 0);
    return () => { window.clearTimeout(timer); window.removeEventListener("afterprint", done); };
  }, [printing]);
  function toggle(id: string) {
    setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }
  return <details className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
    <summary className="cursor-pointer text-sm font-semibold">Kartu peserta ujian</summary>
    <div className="mt-3 space-y-3">
      <p className="text-sm text-slate-500">Pilih hingga 100 penugasan pertama yang sudah dimuat. Persempit pencarian untuk kartu lainnya. Kartu memuat nama, kelas, dan ujian. Gunakan dialog cetak untuk menyimpan PDF.</p>
      <div className="max-h-56 overflow-y-auto space-y-2">
        {available.map((row) => <label key={row.assignmentId} className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={selected.has(row.assignmentId)} onChange={() => toggle(row.assignmentId)} />
          <span>{row.studentName} · {row.className || "—"} · {row.examTitle}</span>
        </label>)}
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="text-sm font-semibold text-emerald-700 dark:text-emerald-300" onClick={() => setSelected(new Set(available.map(r => r.assignmentId)))}>Pilih semua yang ditampilkan</button>
        <button type="button" className="text-sm font-semibold" onClick={() => setSelected(new Set())}>Hapus pilihan</button>
        <button type="button" disabled={!cards.length} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" onClick={() => setPrinting(cards)}>Cetak {cards.length} kartu</button>
      </div>
    </div>
    {printing && createPortal(<div id="cbt-participant-cards-print">
      <style>{`#cbt-participant-cards-print { display: none; }
        @media print {
          body > *:not(#cbt-participant-cards-print) { display: none !important; }
          #cbt-participant-cards-print { display: block !important; color: #111; background: white; font: 12pt sans-serif; }
          #cbt-participant-cards-print .cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8mm; }
          #cbt-participant-cards-print article { border: 1px solid #333; padding: 5mm; min-height: 32mm; break-inside: avoid; }
          #cbt-participant-cards-print h2 { font-size: 14pt; font-weight: bold; margin: 0 0 3mm; }
          #cbt-participant-cards-print p { margin: 1mm 0; }
        }`}</style>
      <div className="cards">{printing.map((card) => <article key={card.assignmentId}>
        <h2>Kartu Peserta Ujian</h2><p>Nama · {card.studentName}</p><p>Kelas · {card.className || "—"}</p><p>Ujian · {card.examTitle}</p>
      </article>)}</div>
    </div>, document.body)}
  </details>;
}
