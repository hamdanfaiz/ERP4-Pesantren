import React, { useEffect, useRef, useState } from "react";
import { getAccessToken } from "../authSession";
import { documentLetterTable, initialLetterheadUnit, LETTER_TEMPLATES, unitReportLetterhead, type DocumentLetter, type LetterTemplate, type LetterheadUnit } from "../lib/documentLetter";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { useReportLetterhead } from "../hooks/useReportLetterhead";
import { LetterPrintPreview } from "./LetterPrintPreview";
import { downloadAccountingPdf } from "../utils/accountingReportExport";
import { printReport } from "../utils/printReport";
import { listLetterTemplates, type TenantLetterTemplate } from "../services/documentLetterTemplates";
import { fillLetterTemplate, hasUnresolvedLetterFields } from "../lib/documentLetterTemplateFields";
import { toERPUserMessage } from "../utils/userMessages";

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
  if (!response.ok) throw new Error(toERPUserMessage(data.error, "Surat belum dapat diproses."));
  return data;
}

export function DocumentLetterDialog({ documentId, canEdit, onClose }: {
  documentId: string; canEdit: boolean; onClose: () => void;
}) {
  const letterhead = useReportLetterhead();
  const { role, user } = useAuth();
  const canSelectUnit = canEdit && isRolePermissionAllowed(role, "document.action.select-letterhead", user?.modulePermissions);
  const canSelectSignatory = canEdit && isRolePermissionAllowed(role, "document.action.select-signatory", user?.modulePermissions);
  const [letter, setLetter] = useState<DocumentLetter | null>(null);
  const [template, setTemplate] = useState<LetterTemplate>("custom");
  const [tenantTemplates, setTenantTemplates] = useState<TenantLetterTemplate[]>([]);
  const [selection, setSelection] = useState("custom");
  const [applied, setApplied] = useState<{ id: string; version: number } | null>(null);
  const [templateError, setTemplateError] = useState("");
  const [body, setBody] = useState("");
  const [units, setUnits] = useState<LetterheadUnit[]>([]);
  const [profileUnitId, setProfileUnitId] = useState<string | null | undefined>(undefined);
  const [unitId, setUnitId] = useState("");
  const initializedUnit = useRef<string | null>(null);
  const [unitError, setUnitError] = useState("");
  const [signerId, setSignerId] = useState("");
  const [signatories, setSignatories] = useState<Array<{ id: string; name: string }>>([]);
  const [signerError, setSignerError] = useState("");
  const [signersLoaded, setSignersLoaded] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef<{ payload: string; id: string } | null>(null);

  useEffect(() => {
    let active = true;
    letterRequest(documentId).then((data: DocumentLetter) => {
      if (!active) return;
      setLetter(data); setTemplate(data.template || "custom"); setBody(data.body || "");
      setUnitId(data.unitLetterhead?.id || "");
      setSignerId(data.signatory?.id || "");
      if (data.templateId && data.templateVersion) {
        setApplied({ id: data.templateId, version: data.templateVersion });
        setSelection("tenant:" + data.templateId + ":" + data.templateVersion);
      } else { setApplied(null); setSelection(data.template || "custom"); }
    }).catch(e => { if (active) setError(toERPUserMessage(e, "Surat belum dapat dimuat.")); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [documentId]);

  useEffect(() => {
    let active = true;
    if (canEdit) listLetterTemplates().then(rows => { if (active) setTenantTemplates(rows.filter(t => t.active)); })
      .catch(() => { if (active) setTemplateError("Templat lembaga belum dapat dimuat."); });
    return () => { active = false; };
  }, [canEdit]);

  useEffect(() => {
    let active = true;
    if (canSelectUnit) void (async () => {
      const token = await getAccessToken();
      if (!token) throw new Error();
      const response = await fetch("/api/document-letterhead-units", {
        headers: { Authorization: "Bearer " + token }, cache: "no-store",
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (active) { setUnits(data.units || []); setProfileUnitId(data.defaultUnitId || null); }
    })().catch(() => { if (active) setUnitError("Daftar kop unit belum dapat dimuat."); });
    return () => { active = false; };
  }, [canSelectUnit]);

  useEffect(() => {
    if (!canSelectUnit || !letter || letter.documentId !== documentId || profileUnitId === undefined
      || initializedUnit.current === documentId) return;
    initializedUnit.current = documentId;
    if (!letter.unitLetterhead) setUnitId(initialLetterheadUnit(letter, units, profileUnitId));
  }, [canSelectUnit, documentId, letter, profileUnitId, units]);

  useEffect(() => {
    let active = true;
    setSignatories([]); setSignersLoaded(false); setSignerError("");
    if (canSelectSignatory && letter) void (async () => {
      const token = await getAccessToken();
      if (!token) throw new Error();
      const query = unitId ? "?unitId=" + encodeURIComponent(unitId) : "";
      const response = await fetch("/api/document-letter-signatories" + query, {
        headers: { Authorization: "Bearer " + token }, cache: "no-store",
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (active) { setSignatories(data.signatories || []); setSignersLoaded(true); }
    })().catch(() => { if (active) setSignerError("Daftar penandatangan belum dapat dimuat."); });
    return () => { active = false; };
  }, [canSelectSignatory, documentId, unitId, !!letter]);

  const tenantOption = (item: TenantLetterTemplate) => "tenant:" + item.id + ":" + item.version;
  function applyTemplate() {
    if (!letter) return;
    const item = tenantTemplates.find(t => tenantOption(t) === selection);
    if (item) { setBody(fillLetterTemplate(item.body, letter)); setTemplate("custom"); setApplied({ id: item.id, version: item.version }); }
    else if (selection in LETTER_TEMPLATES) {
      const code = selection as LetterTemplate;
      setBody(fillLetterTemplate(LETTER_TEMPLATES[code].body, letter)); setTemplate(code); setApplied(null);
    }
    setNotice("");
  }

  const editable = canEdit && !!letter && ["registered", "rejected"].includes(letter.status);
  const selectedUnit = units.find(unit => unit.id === unitId)
    || (letter?.unitLetterhead?.id === unitId ? letter.unitLetterhead : null);
  async function save() {
    if (!letter || !editable || !body.trim()) return;
    setBusy(true); setError(""); setNotice("");
    const payload = JSON.stringify({ version: letter.version, template, body: body.trim(), headerUnitId: unitId || null, signerId: signerId || null,
      ...(applied ? { templateId: applied.id, templateVersion: applied.version } : {}) });
    if (!pending.current || pending.current.payload !== payload) pending.current = { payload, id: crypto.randomUUID() };
    try {
      const result = await letterRequest(documentId, { ...JSON.parse(payload), requestId: pending.current.id });
      setLetter({ ...letter, version: result.version, template, body: body.trim(),
        templateId: applied?.id || null, templateVersion: applied?.version || null });
      pending.current = null; setNotice("Versi surat berhasil disimpan.");
      try { setLetter(await letterRequest(documentId)); }
      catch { setNotice("Versi surat tersimpan. Muat ulang surat untuk memperbarui kop."); }
    } catch (e) { setError(toERPUserMessage(e, "Surat belum dapat disimpan.")); }
    finally { setBusy(false); }
  }
  async function output(format: "print" | "pdf") {
    if (!letter) return;
    setError("");
    try {
      const table = documentLetterTable(letter, letter.unitLetterhead ? unitReportLetterhead(letter.unitLetterhead) : letterhead);
      if (format === "print") printReport(table);
      else await downloadAccountingPdf(table, "surat-" + letter.documentId + ".pdf");
    } catch (e) { setError(toERPUserMessage(e, "Surat belum dapat dicetak.")); }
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
          {letter.templateId && <p className="text-sm">Templat lembaga · versi {letter.templateVersion}</p>}
          {letter.approval && <p className="text-sm">Disetujui oleh {letter.approval.name}</p>}
          {letter.signatory && <p className="text-sm">Penandatangan: {letter.signatory.name}</p>}
          {letter.recipient && <p className="text-sm">Kepada: {letter.recipient}</p>}</div>
        {editable && <div className="space-y-2">
          {canSelectUnit && <label className="block text-sm">Kop surat
            <select className={field} value={unitId} onChange={e => { setUnitId(e.target.value); setSignerId(""); setNotice(""); }}>
              <option value="">Lembaga</option>
              {unitId && !units.some(unit => unit.id === unitId) && <option value={unitId}>Kop unit tersimpan</option>}
              {units.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
            </select>
          </label>}
          {unitError && <p role="status" className="text-sm">{unitError}</p>}
          {unitId && !canSelectUnit && <p role="status" className="text-sm">Akses pemilihan kop unit belum diberikan kepada akun ini.</p>}
          {canSelectSignatory && <label className="block text-sm">Penandatangan surat
            <select className={field} value={signerId} disabled={!signersLoaded} onChange={e => { setSignerId(e.target.value); setNotice(""); }}>
              <option value="">Tanpa penandatangan</option>
              {signerId && !signatories.some(signer => signer.id === signerId) && <option value={signerId}>Penandatangan tersimpan</option>}
              {signatories.map(signer => <option key={signer.id} value={signer.id}>{signer.name}</option>)}
            </select>
            {signerError && <span role="status" className="text-xs">{signerError}</span>}
            {signersLoaded && signerId && !signatories.some(signer => signer.id === signerId)
              && <span role="status" className="text-xs">Pilih penandatangan aktif atau kosongkan pilihan.</span>}
          </label>}
          {signerId && !canSelectSignatory && <p role="status" className="text-sm">Izin pemilihan penandatangan diperlukan untuk mengubah surat ini.</p>}
          <label className="block text-sm">Templat
            <select className={field} value={selection} onChange={e => setSelection(e.target.value)}>
              {Object.entries(LETTER_TEMPLATES).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}
              {applied && !tenantTemplates.some(t => tenantOption(t) === "tenant:" + applied.id + ":" + applied.version)
                && <option value={"tenant:" + applied.id + ":" + applied.version}>Versi templat tersimpan · {applied.version}</option>}
              {tenantTemplates.map(item => <option key={item.id} value={tenantOption(item)}>{item.name} · versi {item.version}</option>)}
            </select></label>
          {templateError && <p role="status" className="text-sm text-slate-500">{templateError}</p>}
          <button type="button" className={button} disabled={busy || selection === "custom"
            || (selection.startsWith("tenant:") && !tenantTemplates.some(t => tenantOption(t) === selection))}
            onClick={applyTemplate}>Ganti isi dengan templat</button>
        </div>}
        <label className="block text-sm">Isi surat
          <textarea className={field} rows={10} maxLength={12000} value={body} readOnly={!editable}
            onChange={e => { setBody(e.target.value); setNotice(""); }} /></label>
        {editable && hasUnresolvedLetterFields(body) && <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">
          Lengkapi kolom templat yang masih bertanda kurung ganda sebelum menyimpan surat.
        </p>}
        <details className="space-y-3" onToggle={event => setPreviewOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer text-sm font-semibold">Pratinjau surat</summary>
          <p className="text-xs text-slate-500 dark:text-slate-400">Pratinjau mengikuti isi formulir saat ini.</p>
          {previewOpen && <LetterPrintPreview letterhead={letter.publicationLetterhead || (unitId
            ? (selectedUnit ? unitReportLetterhead(selectedUnit) : undefined) : letterhead)}
            title={letter.subject} number={letter.number} date={letter.date}
            recipient={letter.recipient} sender={letter.sender} body={body} approvedBy={letter.approval?.name}
            signatoryName={signatories.find(signer => signer.id === signerId)?.name || (letter.signatory?.id === signerId ? letter.signatory.name : undefined)} />}
        </details>
        {editable && <button type="button" className={button} disabled={busy || !body.trim() || hasUnresolvedLetterFields(body) || (!!unitId && !canSelectUnit)
          || (!!signerId && (!canSelectSignatory || !signersLoaded || !signatories.some(signer => signer.id === signerId)))}
          onClick={() => void save()}>Simpan versi surat</button>}
        {letter.status === "approved" && <div className="flex gap-2">
          <button type="button" className={button} disabled={!letter.version || !letter.body} onClick={() => void output("print")}>Cetak surat</button>
          <button type="button" className={button} disabled={!letter.version || !letter.body} onClick={() => void output("pdf")}>Unduh PDF</button>
        </div>}
        {letter.status === "approved" && !letter.publicationLetterhead && !letter.unitLetterhead &&
          <p role="status" className="text-sm text-amber-700 dark:text-amber-300">
            Surat lama ini menggunakan kop lembaga saat ini karena salinan saat persetujuan belum tersedia.
          </p>}
      </>}
    </section>
  </div>;
}
