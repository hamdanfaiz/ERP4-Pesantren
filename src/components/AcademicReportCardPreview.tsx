import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import type { ExportTable } from "../utils/accountingReportExport";
import { letterheadDetails } from "../utils/reportLetterhead";
import { prepareReportLogo } from "../utils/reportLogo";

export function AcademicReportCardPreview({ table, published, onClose, actions }: {
  table: ExportTable; published: boolean; onClose: () => void; actions?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [logo, setLogo] = useState("");
  const [logoError, setLogoError] = useState("");
  const logoUrl = table.letterhead?.logoUrl;
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);
  useEffect(() => {
    let active = true;
    setLogo(""); setLogoError("");
    if (logoUrl) void prepareReportLogo(logoUrl).then(result => { if (active) setLogo(result.data); })
      .catch(error => { if (active) setLogoError(toERPUserMessage(error, "Permintaan belum dapat diproses. Silakan coba kembali.")); });
    return () => { active = false; };
  }, [logoUrl]);
  return <dialog ref={dialog} aria-label="Pratinjau rapor" onCancel={event => { event.preventDefault(); onClose(); }}
    className="fixed inset-0 m-auto max-h-[90vh] w-[min(94vw,52rem)] overflow-y-auto rounded-xl border border-slate-300 bg-white p-4 text-slate-900 shadow-xl backdrop:bg-black/60">
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="font-semibold">Pratinjau rapor</h2>
      <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">Tutup</button>
    </div>
    {actions && <div className="mb-4">{actions}</div>}
    {!published && <p className="mb-3 rounded-lg bg-amber-100 p-3 text-sm text-amber-950">Draf pratinjau · Belum diterbitkan. Nilai dapat berubah sebelum pengesahan.</p>}
    <article className="space-y-4 border border-slate-200 bg-white p-4 sm:p-6">
      {table.letterhead && <header className="border-b-2 border-emerald-700 pb-3">
        {logo && <img src={logo} alt="" className="mb-2 h-14 w-14 object-contain" />}
        <p className="font-bold text-emerald-900">{table.letterhead.name}</p>
        {letterheadDetails(table.letterhead).map(detail => <p key={detail} className="text-xs text-slate-600">{detail}</p>)}
        {logoError && <p role="alert" className="text-xs text-rose-700">{logoError}</p>}
      </header>}
      <div><h3 className="text-xl font-bold">{table.title}</h3><p className="text-sm text-slate-600">{table.subtitle}</p></div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {table.identity?.map(item => <div key={item.label} className="contents"><dt className="font-semibold">{item.label}</dt><dd>{item.value}</dd></div>)}
      </dl>
      {table.rows.length ? <div className="overflow-x-auto"><table className="w-full border-collapse text-left text-sm">
        <thead className="bg-emerald-50"><tr>{table.headers.map(header => <th key={header} className="border-b border-slate-300 p-2">{header}</th>)}</tr></thead>
        <tbody>{table.rows.map((row, index) => <tr key={index}>{row.map((cell, column) =>
          <td key={column} className="border-b border-slate-200 p-2">{cell.text}</td>)}</tr>)}</tbody>
      </table></div> : <p className="text-sm text-slate-600">Belum ada nilai pada rentang semester ini.</p>}
      {table.sections?.map(section => <section key={section.title} className="space-y-2">
        <h4 className="font-semibold">{section.title}</h4>
        <div className="overflow-x-auto"><table className="w-full border-collapse text-left text-sm">
          <thead className="bg-emerald-50"><tr>{section.headers.map(header => <th key={header} className="border-b border-slate-300 p-2">{header}</th>)}</tr></thead>
          <tbody>{section.rows.map((row, index) => <tr key={index}>{row.map((cell, column) => {
            const scale = section.scoreScale, value = Number(cell.text);
            const showBar = scale && column === scale.column && scale.max > 0 && Number.isFinite(value) && value >= 0 && value <= scale.max;
            return <td key={column} className="border-b border-slate-200 p-2">{cell.text}
              {showBar && <span aria-hidden="true" className="mt-1 block h-1.5 min-w-16 rounded bg-slate-200">
                <span className="block h-full rounded bg-emerald-700" style={{ width: value / scale.max * 100 + "%" }} />
              </span>}</td>;
          })}</tr>)}</tbody>
        </table></div>
      </section>)}
      {table.notes && <p className="whitespace-pre-wrap border-t border-slate-200 pt-3 text-sm">{table.notes}</p>}
      {!!table.signatureBlocks?.length && <section className="flex gap-4 pt-4 text-center text-sm">
        {table.signatureBlocks.map(label => <div key={label} className="flex-1"><p>{label}</p><div className="mx-auto mt-12 w-4/5 border-b border-slate-500" /></div>)}
      </section>}
    </article>
  </dialog>;
}
