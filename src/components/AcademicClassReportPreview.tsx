import React, { useState } from "react";
import { AcademicReportCardPreview } from "./AcademicReportCardPreview";
import { downloadAccountingPdfBatch, type ExportTable } from "../utils/accountingReportExport";
import { printReports } from "../utils/printReport";
import { toERPUserMessage } from "../utils/userMessages";

// All actions use the same authorized, published snapshot that was previewed.
export function AcademicClassReportPreview({ cards, filename, onClose }: {
  cards: ExportTable[]; filename: string; onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!cards.length) return null;
  const savePdf = async () => {
    if (busy) return;
    setBusy(true); setError("");
    try { await downloadAccountingPdfBatch(cards, filename); }
    catch (cause) { setError(toERPUserMessage(cause, "PDF rapor kelas belum dapat diunduh.")); }
    finally { setBusy(false); }
  };
  const print = () => {
    setError("");
    try { printReports(cards); }
    catch (cause) { setError(toERPUserMessage(cause, "Rapor kelas belum dapat dicetak.")); }
  };
  const button = "rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-50";
  return <AcademicReportCardPreview table={cards[index]} published onClose={onClose} actions={
    <div className="space-y-3">
      <nav aria-label="Navigasi rapor kelas" className="flex flex-wrap items-center gap-2">
        <button type="button" className={button} disabled={index === 0} onClick={() => setIndex(i => i - 1)}>Sebelumnya</button>
        <label className="text-sm">Rapor
          <select className="ml-2 rounded-lg border border-slate-300 p-2" value={index}
            onChange={event => setIndex(Number(event.target.value))}>
            {cards.map((_, i) => <option key={i} value={i}>{i + 1} dari {cards.length}</option>)}
          </select>
        </label>
        <button type="button" className={button} disabled={index === cards.length - 1} onClick={() => setIndex(i => i + 1)}>Berikutnya</button>
      </nav>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={busy} onClick={print}>Cetak semua rapor</button>
        <button type="button" className={button} disabled={busy} onClick={() => void savePdf()}>{busy ? "Menyiapkan PDF…" : "Unduh semua PDF"}</button>
      </div>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    </div>
  } />;
}
