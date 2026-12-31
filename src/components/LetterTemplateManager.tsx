import { useEffect, useRef, useState } from "react";
import { listLetterTemplates, listLetterTemplateHistory, saveLetterTemplate, type TenantLetterTemplate } from "../services/documentLetterTemplates";
import { useReportLetterhead } from "../hooks/useReportLetterhead";
import { LetterPrintPreview } from "./LetterPrintPreview";
import { LETTER_TEMPLATE_FIELDS, invalidLetterTemplateFields } from "../lib/documentLetterTemplateFields";
import { toERPUserMessage } from "../utils/userMessages";

const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950";
const button = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700 disabled:opacity-50";

export function LetterTemplateManager() {
  const letterhead = useReportLetterhead();
  const [templates, setTemplates] = useState<TenantLetterTemplate[]>([]);
  const [draft, setDraft] = useState({ id: "", version: 0, name: "", body: "", active: true });
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [history, setHistory] = useState<TenantLetterTemplate[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const pending = useRef<{ signature: string; requestId: string } | undefined>(undefined);
  const bodyInput = useRef<HTMLTextAreaElement>(null);
  const invalidFields = invalidLetterTemplateFields(draft.body);
  function insertField(key: string) {
    const input = bodyInput.current;
    if (!input) return;
    const start = input.selectionStart, end = input.selectionEnd, token = "{{" + key + "}}";
    const body = draft.body.slice(0, start) + token + draft.body.slice(end);
    if (body.length > 12000) return;
    setDraft({ ...draft, body });
    requestAnimationFrame(() => { input.focus(); input.setSelectionRange(start + token.length, start + token.length); });
  }
  const refresh = async () => setTemplates(await listLetterTemplates());
  useEffect(() => {
    let active = true;
    listLetterTemplates().then(rows => { if (active) setTemplates(rows); })
      .catch(cause => { if (active) setError(toERPUserMessage(cause, "Daftar templat belum dapat dimuat.")); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    setHistory([]); setHistoryError("");
    if (draft.id && draft.version > 0) {
      listLetterTemplateHistory(draft.id).then(rows => { if (active) setHistory(rows); })
        .catch(() => { if (active) setHistoryError("Riwayat templat belum dapat dimuat."); });
    }
    return () => { active = false; };
  }, [draft.id, draft.version]);
  function choose(id: string) {
    const item = templates.find(t => t.id === id);
    setDraft(item ? { id: item.id, version: item.version, name: item.name, body: item.body, active: item.active }
      : { id: crypto.randomUUID(), version: 0, name: "", body: "", active: true });
    pending.current = undefined; setError(""); setNotice("");
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.id || busy) return;
    setBusy(true); setError(""); setNotice("");
    const signature = JSON.stringify(draft);
    if (pending.current?.signature !== signature) pending.current = { signature, requestId: crypto.randomUUID() };
    try {
      const result = await saveLetterTemplate({ ...draft, requestId: pending.current.requestId });
      setDraft({ ...draft, version: result.version }); pending.current = undefined;
      setNotice("Versi templat berhasil disimpan.");
      try { await refresh(); } catch { setError("Templat tersimpan, tetapi daftar belum dapat dimuat ulang."); }
    } catch (cause) { setError(toERPUserMessage(cause, "Templat belum dapat disimpan.")); }
    finally { setBusy(false); }
  }
  return <details className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Pengelolaan templat surat lembaga</summary>
    <div className="mt-4 space-y-3">
      {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
      <label className="grid gap-1 text-sm">Templat
        <select className={field} value={draft.id} disabled={busy} onChange={e => {
          if (e.target.value) choose(e.target.value);
          else { setDraft({ id: "", version: 0, name: "", body: "", active: true }); pending.current = undefined; }
        }}>
          <option value="">Pilih templat</option>
          {draft.id && !templates.some(t => t.id === draft.id) && <option value={draft.id}>Templat baru</option>}
          {templates.map(t => <option key={t.id} value={t.id}>{t.name} · versi {t.version}{!t.active && " · Nonaktif"}</option>)}
        </select>
      </label>
      <button type="button" className={button} disabled={busy} onClick={() => choose("")}>Buat templat</button>
      {draft.id && <form className="space-y-3" onSubmit={event => void save(event)}>
        <label className="grid gap-1 text-sm">Nama templat
          <input required minLength={2} maxLength={120} className={field} value={draft.name}
            onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
        <label className="grid gap-1 text-sm">Isi templat
          <textarea ref={bodyInput} required maxLength={12000} rows={7} className={field} value={draft.body}
            onChange={e => setDraft({ ...draft, body: e.target.value })} /></label>
        <fieldset className="space-y-2 text-sm">
          <legend className="font-semibold">Sisipkan data surat</legend>
          <p>Data diisi otomatis saat templat digunakan pada surat keluar.</p>
          <div className="flex flex-wrap gap-2">{LETTER_TEMPLATE_FIELDS.map(item =>
            <button key={item.key} type="button" className={button} onClick={() => insertField(item.key)}>{item.label}</button>)}</div>
          {!!invalidFields.length && <p role="alert">Kolom templat tidak valid. Gunakan pilihan di atas.</p>}
        </fieldset>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.active}
          onChange={e => setDraft({ ...draft, active: e.target.checked })} />Aktif untuk surat baru</label>
        <details className="space-y-3" onToggle={event => setPreviewOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer text-sm font-semibold">Pratinjau templat</summary>
          {previewOpen && <LetterPrintPreview letterhead={letterhead} title={draft.name} body={draft.body} />}
        </details>
        <button type="submit" className={button} disabled={busy || draft.name.trim().length < 2 || !draft.body.trim() || !!invalidFields.length}>Simpan versi templat</button>
      </form>}
      {draft.version > 0 && <details className="text-sm">
        <summary className="cursor-pointer font-semibold">Riwayat versi templat</summary>
        {historyError && <p role="alert">{historyError}</p>}
        <ul className="mt-2 space-y-2">{history.map(item => <li key={item.version} className="rounded-lg border border-slate-300 p-2 dark:border-slate-700">
          <p className="font-semibold">Versi {item.version} · {item.name} · {item.active ? "Aktif" : "Nonaktif"}</p>
          <p className="text-xs">{new Date(item.createdAt).toLocaleString("id-ID")}</p>
          <p className="mt-1 whitespace-pre-wrap">{item.body}</p>
        </li>)}</ul>
      </details>}
    </div>
  </details>;
}
