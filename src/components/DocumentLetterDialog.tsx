import React, { useEffect, useRef, useState } from "react";
import { getAccessToken } from "../authSession";
import { documentLetterTable, LETTER_TEMPLATES, type DocumentLetter, type LetterTemplate } from "../lib/documentLetter";
import { useReportLetterhead } from "../hooks/useReportLetterhead";
import { downloadAccountingPdf } from "../utils/accountingReportExport";
import { printReport } from "../utils/printReport";

const field = "w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const button = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700 disabled:opacity-50";

async function letterRequest(id: string, body?: object) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const response = await fetch("/api/documents/" + encodeURIComponent(id) + "/letter", {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: "Bearer " + token, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Surat belum dapat diproses.");
  return data;
}

export function DocumentLetterDialog({ documentId, canEdit, onClose }: {
  documentId: string; canEdit: boolean; onClose: () => void;
}) {
  const letterhead = useReportLetterhead();
  const [letter, setLetter] = useState<DocumentLetter | null>(null);
  const [template, setTemplate] = useState<LetterTemplate>("custom");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef<{ payload: string; id: string } | null>(null);

  useEffect(() => {
    let active = true;
    letterRequest(documentId).then((data: DocumentLetter) => {
      if (!active) return;
      setLetter(data); setTemplate(data.template || "custom"); setBody(data.body || "");
    }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [documentId]);

  const editable = canEdit && !!letter && ["registered", "rejected"].includes(letter.status);
  async function save() {
    if (!letter || !editable || !body.trim()) return;
    setBusy(true); setError(""); setNotice("");
    const payload = JSON.stringify({ version: letter.version, template, body: body.trim() });
    if (!pending.current || pending.current.payload !== payload) pending.current = { payload, id: crypto.randomUUID() };
    try {
      const result = await letterRequest(documentId, { ...JSON.parse(payload), requestId: pending.current.id });
      setLetter({ ...letter, version: result.version, template, body: body.trim() });
      pending.current = null; setNotice("Versi surat berhasil disimpan.");
    } catch (e) { setError(e instanceof Error ? e.message : "Surat belum dapat disimpan."); }
    finally { setBusy(false); }
  }
  async function output(format: "print" | "pdf") {
    if (!letter) return;
    setError("");
    try {
      const table = documentLetterTable(letter, letterhead);
      if (format === "print") printReport(table);
      else await downloadAccountingPdf(table, "surat-" + letter.documentId + ".pdf");
    } catch (e) { setError(e instanceof Error ? e.message : "Surat belum dapat dicetak."); }
  }
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
    <section role="dialog" aria-modal="true" aria-label="Surat keluar"
      className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-xl bg-white p-5 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Surat keluar</h2>
        <button type="button" className={button} onClick={onClose}>Tutup</button></div>
      {busy && !letter && <p role="status">Memuat surat…</p>}
      {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
      {letter && <>
        <div className="space-y-1"><p className="font-semibold">{letter.subject}</p>
          <p className="text-sm">{letter.number} · {letter.date} · Versi {letter.version}</p>
          {letter.recipient && <p className="text-sm">Kepada: {letter.recipient}</p>}</div>
        {editable && <div className="space-y-2">
          <label className="block text-sm">Templat
            <select className={field} value={template} onChange={e => setTemplate(e.target.value as LetterTemplate)}>
              {Object.entries(LETTER_TEMPLATES).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}
            </select></label>
          <button type="button" className={button} disabled={busy || template === "custom"}
            onClick={() => { setBody(LETTER_TEMPLATES[template].body); setNotice(""); }}>Ganti isi dengan templat</button>
        </div>}
        <label className="block text-sm">Isi surat
          <textarea className={field} rows={10} maxLength={12000} value={body} readOnly={!editable}
            onChange={e => { setBody(e.target.value); setNotice(""); }} /></label>
        {editable && <button type="button" className={button} disabled={busy || !body.trim()} onClick={() => void save()}>Simpan versi surat</button>}
        {letter.status === "approved" && <div className="flex gap-2">
          <button type="button" className={button} disabled={!letter.version || !letter.body} onClick={() => void output("print")}>Cetak surat</button>
          <button type="button" className={button} disabled={!letter.version || !letter.body} onClick={() => void output("pdf")}>Unduh PDF</button>
        </div>}
      </>}
    </section>
  </div>;
}
