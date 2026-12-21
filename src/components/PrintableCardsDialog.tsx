import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import { getAccessToken } from "../authSession";
import { useReportLetterhead } from "../hooks/useReportLetterhead";
import { type PrintableCard, walletCardReference } from "../lib/printableCard";
import { prepareCardPhoto } from "../lib/printableCardPhoto";
import { notifyPrintFailure, prepareReportLogo } from "../utils/reportLogo";

export const cardStyles = `
  .erp-card-grid { display:grid; grid-template-columns:repeat(auto-fit,85.6mm); gap:5mm; }
  .erp-card { box-sizing:border-box; width:85.6mm; height:54mm; overflow:hidden; border:1px solid #b7c9c2;
    border-radius:2mm; background:#fff; color:#17382e; font-family:Arial,sans-serif; display:flex; flex-direction:column; }
  .erp-card-head { background:#075c48; color:#fff; padding:3mm 4mm; font-size:10pt; font-weight:700; line-height:1.2; display:flex; gap:2mm; align-items:center; }
  .erp-card-logo { width:8mm; height:8mm; object-fit:contain; flex:none; }
  .erp-card-body { padding:3mm 4mm; display:flex; gap:3mm; flex:1; align-items:center; min-width:0; }
  .erp-card-text { flex:1; min-width:0; overflow-wrap:anywhere; }
  .erp-card-kind { color:#076449; font-size:8pt; font-weight:700; text-transform:uppercase; }
  .erp-card-name { font-size:13pt; line-height:1.15; font-weight:700; margin:1.5mm 0; }
  .erp-card-meta { font-size:8pt; line-height:1.35; color:#344d42; }
  .erp-card-qr { flex:none; width:19mm; height:19mm; }
  .erp-card-qr svg { width:100%; height:100%; }
  .erp-card-photo { flex:none; width:13mm; height:16.25mm; object-fit:cover; border:1px solid #b7c9c2; }
  .erp-card-body:has(.erp-card-photo) { gap:2mm; padding:2mm 3mm; }
  .erp-card-body:has(.erp-card-photo) .erp-card-qr { width:15mm; height:15mm; }
  .erp-card-foot { height:1.5mm; background:#0e9f76; }
  .erp-card-alt .erp-card-head { background:#183c58; } .erp-card-alt .erp-card-foot { background:#3480ad; }
`;

export function printCardGrid(grid: HTMLElement) {
  const frame = document.createElement("iframe");
  frame.title = "Cetak kartu";
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument, win = frame.contentWindow;
  if (!doc || !win) { frame.remove(); throw new Error("Pratinjau cetak belum tersedia."); }
  doc.open(); doc.write("<!doctype html><html lang='id'><head><meta charset='utf-8'></head><body></body></html>"); doc.close();
  const style = doc.createElement("style");
  style.textContent = cardStyles + "@page{size:A4 portrait;margin:12mm}body{margin:0} .erp-card-grid{grid-template-columns:repeat(2,85.6mm)} .erp-card{break-inside:avoid;print-color-adjust:exact;-webkit-print-color-adjust:exact}";
  doc.head.appendChild(style); doc.body.appendChild(doc.importNode(grid, true));
  const cleanup = () => frame.remove();
  win.addEventListener("afterprint", cleanup, { once: true });
  const start = () => window.setTimeout(() => { if (frame.isConnected) { try { win.focus(); win.print(); } catch (error) { cleanup(); notifyPrintFailure(error); } } }, 100);
  if (doc.images.length) {
    void Promise.all(Array.from(doc.images, image => image.decode())).then(start)
      .catch(error => { cleanup(); notifyPrintFailure(error); });
  } else start();
  window.setTimeout(cleanup, 120000);
}

export function PrintableCardFace({ card, institution, design, logo, photo }: { card: PrintableCard; institution: string; design: "green" | "blue"; logo?: string; photo?: string }) {
  const labels = { student: "Kartu Santri", alumni: "Kartu Alumni", wallet: "Kartu Dompet Santri" };
  const reference = card.kind === "wallet" ? walletCardReference(card.walletId || "") : undefined;
  return <article className={"erp-card" + (design === "blue" ? " erp-card-alt" : "")}>
    <div className="erp-card-head">{logo && <img className="erp-card-logo" src={logo} alt="" />}<span>{institution}</span></div>
    <div className="erp-card-body">{photo && <img className="erp-card-photo" src={photo} alt="Foto kartu" />}<div className="erp-card-text"><div className="erp-card-kind">{labels[card.kind]}</div>
      <div className="erp-card-name">{card.name}</div><div className="erp-card-meta">{card.number}</div>
      {card.detail && <div className="erp-card-meta">{card.detail}</div>}</div>
      {reference && <div className="erp-card-qr"><QRCodeSVG value={reference} level="M" marginSize={2} /></div>}
    </div><div className="erp-card-foot" />
  </article>;
}

export function PrintableCardsDialog({ cards, onClose }: { cards: PrintableCard[]; onClose: () => void }) {
  const head = useReportLetterhead();
  const grid = useRef<HTMLDivElement>(null);
  const reprintGrid = useRef<HTMLDivElement>(null);
  const [design, setDesign] = useState<"green" | "blue">("green");
  const [error, setError] = useState("");
  const [logo, setLogo] = useState<{ source: string; data: string }>();
  const [photoIndex, setPhotoIndex] = useState(0);
  const [photos, setPhotos] = useState<Record<number, { data: string; authorized: boolean }>>({});
  const [photoError, setPhotoError] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [prepared, setPrepared] = useState<{ institution: string; cards: PrintableCard[] }>();
  const [reprinted, setReprinted] = useState<{ institution: string; design: "green" | "blue"; cards: PrintableCard[] }>();
  const [history, setHistory] = useState<Array<{ id: string; created_at: string; template_version: number; design: string; cards: PrintableCard[]; request_payload?: { reprintOf?: string } }> | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const pendingRequest = useRef<{ fingerprint: string; id: string } | undefined>(undefined);
  const pendingReprint = useRef<{ originalId: string; id: string } | undefined>(undefined);
  const photoSequence = useRef(0);
  useEffect(() => () => { photoSequence.current++; }, []);
  async function selectPhoto(file?: File) {
    if (!file) return;
    const index = photoIndex, sequence = ++photoSequence.current;
    setPhotoBusy(true); setPhotoError("");
    setPhotos(old => { const next = { ...old }; delete next[index]; return next; });
    try {
      const data = await prepareCardPhoto(file);
      if (sequence === photoSequence.current) setPhotos(old => ({ ...old, [index]: { data, authorized: false } }));
    } catch (cause) { if (sequence === photoSequence.current) setPhotoError((cause as Error).message); }
    finally { if (sequence === photoSequence.current) setPhotoBusy(false); }
  }
  useEffect(() => {
    let active = true;
    setLogo(undefined); setError("");
    if (head?.logoUrl) {
      const source = head.logoUrl;
      prepareReportLogo(source).then(result => { if (active) setLogo({ source, data: result.data }); })
        .catch(cause => { if (active) setError(cause.message); });
    }
    return () => { active = false; };
  }, [head?.logoUrl]);
  const valid = !!head && cards.length > 0 && cards.length <= 100
    && (!head.logoUrl || logo?.source === head.logoUrl)
    && !photoBusy && !photoError && Object.values(photos).every(photo => photo.authorized)
    && cards.every(c => c.name.trim() && c.number.trim() && (c.kind !== "wallet" || !!walletCardReference(c.walletId || "")));
  const kind = cards[0]?.kind;
  const sourcesReady = !!kind && cards.every(card => card.kind === kind && !!card.sourceId);
  async function cardRequest(path: string, body?: object) {
    const token = await getAccessToken();
    if (!token) throw new Error("Sesi berakhir. Silakan masuk kembali.");
    const response = await fetch("/api/printable-cards/" + kind + "/" + path, {
      method: body ? "POST" : "GET", cache: "no-store",
      headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Riwayat kartu belum dapat diproses.");
    return payload;
  }
  async function print() {
    if (!valid || !sourcesReady || !grid.current || printing) return;
    const input = { design, sources: cards.map(card => card.sourceId), photos: cards.map((_, index) => !!photos[index]) };
    const fingerprint = JSON.stringify(input);
    if (pendingRequest.current?.fingerprint !== fingerprint)
      pendingRequest.current = { fingerprint, id: crypto.randomUUID() };
    setPrinting(true); setError("");
    try {
      const batch = await cardRequest("requests", { ...input, requestId: pendingRequest.current.id });
      if (batch.version !== 1 || batch.design !== design || typeof batch.institution !== "string"
        || !Array.isArray(batch.cards) || batch.cards.length !== cards.length
        || batch.cards.some((card: PrintableCard, index: number) => card.kind !== kind || card.sourceId !== cards[index].sourceId
          || !card.name || !card.number || (kind === "wallet" && !walletCardReference(card.walletId || ""))))
        throw new Error("Pratinjau kartu belum dapat dikonfirmasi.");
      flushSync(() => setPrepared({ institution: batch.institution, cards: batch.cards }));
      if (!grid.current) throw new Error("Pratinjau cetak belum tersedia.");
      printCardGrid(grid.current);
      pendingRequest.current = undefined;
      setHistory(null); setHistoryOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Pratinjau cetak belum tersedia."); }
    finally { setPrinting(false); }
  }
  async function toggleHistory() {
    if (historyOpen) { setHistoryOpen(false); return; }
    setHistoryOpen(true);
    if (history) return;
    setHistoryBusy(true); setHistoryError("");
    try { const result = await cardRequest("history"); setHistory(Array.isArray(result.batches) ? result.batches : []); }
    catch (cause) { setHistoryError(cause instanceof Error ? cause.message : "Riwayat kartu belum tersedia."); }
    finally { setHistoryBusy(false); }
  }
  async function reprint(originalId: string) {
    if (printing) return;
    if (pendingReprint.current?.originalId !== originalId)
      pendingReprint.current = { originalId, id: crypto.randomUUID() };
    setPrinting(true); setError("");
    try {
      const batch = await cardRequest("reprints", { originalId, requestId: pendingReprint.current.id });
      if (batch.reprintOf !== originalId || batch.version !== 1 || !["green", "blue"].includes(batch.design)
        || typeof batch.institution !== "string" || !batch.institution.trim() || !Array.isArray(batch.cards)
        || batch.cards.length < 1 || batch.cards.length > 100 || batch.cards.some((card: PrintableCard & { hasPhoto?: boolean }) =>
          card.kind !== kind || !card.name || !card.number || card.hasPhoto !== false
          || (kind === "wallet" && !walletCardReference(card.walletId || ""))))
        throw new Error("Riwayat kartu belum dapat dikonfirmasi.");
      flushSync(() => setReprinted({ institution: batch.institution, design: batch.design, cards: batch.cards }));
      if (!reprintGrid.current) throw new Error("Pratinjau cetak belum tersedia.");
      printCardGrid(reprintGrid.current);
      pendingReprint.current = undefined;
      setHistory(null); setHistoryOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Pratinjau cetak belum tersedia."); }
    finally { setPrinting(false); }
  }
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
    <section role="dialog" aria-modal="true" aria-label="Pratinjau kartu" className="max-h-[90vh] w-full max-w-4xl space-y-4 overflow-y-auto rounded-xl bg-white p-5 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      <style>{cardStyles}</style>
      <div className="flex items-center justify-between"><h2 className="font-semibold">Pratinjau kartu</h2>
        <button type="button" disabled={printing} onClick={onClose} className="rounded border px-3 py-1">Tutup</button></div>
      <label className="block text-sm">Desain kartu{" "}
        <select disabled={printing} value={design} onChange={e => { setDesign(e.target.value as "green" | "blue"); setPrepared(undefined); }} className="rounded border bg-white px-2 py-1 text-slate-900">
          <option value="green">Hijau lembaga</option><option value="blue">Biru lembaga</option>
        </select></label>
      {cards.length > 0 && cards.length <= 100 && <fieldset disabled={printing} className="space-y-2 rounded-lg border border-slate-300 p-3 dark:border-slate-700">
        <legend className="px-1 text-sm font-semibold">Foto kartu (opsional)</legend>
        {cards.length > 1 && <label className="block text-sm">Pilih kartu
          <select className="ml-2 rounded border bg-white px-2 py-1 text-slate-900" value={photoIndex} onChange={event => {
            photoSequence.current++; setPhotoBusy(false); setPhotoError(""); setPhotoIndex(Number(event.target.value));
          }}>{cards.map((card, index) => <option key={index} value={index}>{card.name} · {card.number}</option>)}</select>
        </label>}
        <label className="block text-sm">Pilih JPEG atau PNG, maksimal 5 MB
          <input key={photoIndex} type="file" accept="image/jpeg,image/png" className="mt-1 block max-w-full text-sm" onChange={event => {
            const file = event.target.files?.[0]; event.target.value = ""; void selectPhoto(file);
          }} />
        </label>
        {photos[photoIndex] && <><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={photos[photoIndex].authorized}
          onChange={event => { const authorized = event.target.checked; setPhotos(old => ({ ...old, [photoIndex]: { ...old[photoIndex], authorized } })); }} />Saya berwenang menggunakan foto ini untuk kartu tersebut.</label>
          <button type="button" className="rounded border px-2 py-1 text-sm" onClick={() => {
            photoSequence.current++; setPhotoBusy(false); setPhotos(old => { const next = { ...old }; delete next[photoIndex]; return next; });
          }}>Hapus foto</button></>}
        {photoBusy && <p role="status" className="text-sm">Menyiapkan foto…</p>}
        {photoError && <p role="alert" className="text-sm text-rose-600">{photoError} <button type="button" className="underline" onClick={() => setPhotoError("")}>Lanjut tanpa foto</button></p>}
        <p className="text-xs text-slate-500">Foto hanya digunakan selama dialog cetak ini terbuka.</p>
      </fieldset>}
      <div ref={grid} className="erp-card-grid overflow-x-auto">
        {(prepared?.cards || cards).map((card, index) => <PrintableCardFace key={index} card={card} photo={photos[index]?.data} design={design} institution={prepared?.institution || head?.name || "Nama lembaga belum tersedia"} logo={logo && logo.source === head?.logoUrl ? logo.data : undefined} />)}
      </div>
      {reprinted && <div aria-hidden="true" style={{ position: "fixed", left: -10000, top: 0 }}>
        <div ref={reprintGrid} className="erp-card-grid">{reprinted.cards.map((card, index) =>
          <PrintableCardFace key={index} card={card} institution={reprinted.institution} design={reprinted.design} />)}</div>
      </div>}
      {(!head || !cards.length || cards.length > 100 || cards.some(c => !c.name.trim() || !c.number.trim() || (c.kind === "wallet" && !walletCardReference(c.walletId || "")))) && <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">Identitas lembaga dan nomor kartu harus tersedia. Maksimal 100 kartu per cetak.</p>}
      {error && <p role="alert">{error}</p>}
      {sourcesReady && <div className="space-y-2">
        <button type="button" aria-expanded={historyOpen} onClick={() => void toggleHistory()} className="rounded border px-3 py-1 text-sm">Riwayat permintaan cetak</button>
        {historyOpen && <div className="space-y-2 text-sm">
          {historyBusy ? <p role="status">Memuat riwayat…</p> : historyError ? <p role="alert">{historyError}</p>
            : history?.length === 0 ? <p>Belum ada permintaan cetak.</p> : history?.map(batch => <details key={batch.id} className="rounded border p-2">
              <summary>{new Date(batch.created_at).toLocaleString("id-ID")} · {batch.cards.length} kartu · {batch.design === "green" ? "Hijau" : "Biru"} v{batch.template_version}{batch.request_payload?.reprintOf ? " · Cetak ulang" : ""}</summary>
              <ul className="mt-2 list-disc pl-5">{batch.cards.map((card, index) => <li key={index}>{card.name} · {card.number}</li>)}</ul>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Menggunakan identitas dan desain saat permintaan dibuat. Foto dan logo tidak disimpan.</p>
              <button type="button" disabled={printing} onClick={() => void reprint(batch.id)} className="mt-2 rounded border px-3 py-1 disabled:opacity-50">Cetak ulang tanpa foto dan logo</button>
            </details>)}
        </div>}
      </div>}
      <button type="button" disabled={!valid || !sourcesReady || printing} onClick={() => void print()} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{printing ? "Menyiapkan cetak…" : `Cetak ${cards.length} kartu`}</button>
    </section>
  </div>;
}
