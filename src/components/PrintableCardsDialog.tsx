import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { isRolePermissionAllowed } from "../rbac";
import { useReportLetterhead } from "../hooks/useReportLetterhead";
import { type PrintableCard, walletCardReference } from "../lib/printableCard";
import { cardPrintSheetPlan, DEFAULT_CARD_PRINT_SHEET, splitCardPrintSheets, type CardPrintSheet } from "../lib/cardPrintSheet";
import { prepareCardPhoto } from "../lib/printableCardPhoto";
import { notifyPrintFailure, prepareReportLogo } from "../utils/reportLogo";
import { toERPUserMessage } from "../utils/userMessages";
import { CARD_FIELD_LABELS, CARD_LAYOUT_FIELDS, defaultCardLayout, isCardLayout, isWalletCardLayout, prepareCardArtwork, sameCardLayout, type CardLayout, type CardLayoutField } from "../lib/printableCardLayout";

type CardDesign = "green" | "blue" | "custom";
type SavedDesign = { id: string; name: string; version: number; artwork_hash: string; content_type: string; layout: CardLayout };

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
  .erp-card-custom { position:relative; display:block; border:0; border-radius:0; color:#15352b; }
  .erp-card-artwork { position:absolute; inset:0; width:100%; height:100%; }
  .erp-card-overlay { position:absolute; overflow:hidden; display:flex; align-items:center; line-height:1.12; overflow-wrap:anywhere; font-family:Arial,sans-serif; }
  .erp-card-overlay svg, .erp-card-overlay img { width:100%; height:100%; object-fit:contain; }
`;

export function printCardGrid(grid: HTMLElement, layout: CardPrintSheet = DEFAULT_CARD_PRINT_SHEET) {
  if (!cardPrintSheetPlan(layout)) throw new Error("Pengaturan lembar cetak tidak valid.");
  const frame = document.createElement("iframe");
  frame.title = "Cetak kartu";
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument, win = frame.contentWindow;
  if (!doc || !win) { frame.remove(); throw new Error("Pratinjau cetak belum tersedia."); }
  doc.open(); doc.write("<!doctype html><html lang='id'><head><meta charset='utf-8'></head><body></body></html>"); doc.close();
  const style = doc.createElement("style");
  style.textContent = cardStyles + `@page{size:${layout.paper === "A4" ? "A4" : "letter"} portrait;margin:${layout.marginMm}mm}
    body{margin:0} .erp-card-sheet-label{display:none}
    .erp-card-sheet + .erp-card-sheet{break-before:page;page-break-before:always}
    .erp-card{break-inside:avoid;print-color-adjust:exact;-webkit-print-color-adjust:exact}`;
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

export function CardSheets({ cards, layout, renderCard, sheetRef }: {
  cards: PrintableCard[]; layout: CardPrintSheet; renderCard: (card: PrintableCard, index: number) => React.ReactNode;
  sheetRef: React.Ref<HTMLDivElement>;
}) {
  const plan = cardPrintSheetPlan(layout) || cardPrintSheetPlan(DEFAULT_CARD_PRINT_SHEET)!;
  const sheets = splitCardPrintSheets(cards.map((_, index) => index), plan.capacity);
  const gap = cardPrintSheetPlan(layout) ? layout.gapMm : DEFAULT_CARD_PRINT_SHEET.gapMm;
  return <div ref={sheetRef} className="space-y-4 overflow-x-auto">
    {sheets.map((indices, page) => <div className="erp-card-sheet" key={page}>
      <p className="erp-card-sheet-label mb-2 text-xs text-slate-500">Lembar {page + 1} dari {sheets.length}</p>
      <div className="erp-card-grid" style={{ gridTemplateColumns: `repeat(${plan.columns},85.6mm)`, gap: `${gap}mm` }}>
        {indices.map(index => <React.Fragment key={index}>{renderCard(cards[index], index)}</React.Fragment>)}
      </div>
    </div>)}
  </div>;
}

export function PrintableCardFace({ card, institution, design, logo, photo, artwork, layout }: { card: PrintableCard; institution: string; design: CardDesign; logo?: string; photo?: string; artwork?: string; layout?: CardLayout }) {
  const labels = { student: "Kartu Santri", alumni: "Kartu Alumni", wallet: "Kartu Dompet Santri" };
  const reference = card.kind === "wallet" ? walletCardReference(card.walletId || "") : undefined;
  if (design === "custom" && artwork && layout) {
    const values: Record<CardLayoutField, React.ReactNode> = { institution, kind: labels[card.kind], name: card.name,
      number: card.number, detail: card.detail, photo: photo ? <img src={photo} alt="Foto kartu" /> : null,
      qr: reference ? <QRCodeSVG value={reference} level="M" marginSize={2} /> : null };
    return <article className="erp-card erp-card-custom"><img className="erp-card-artwork" src={artwork} alt="" />
      {CARD_LAYOUT_FIELDS.map(key => { const box = layout[key]; return box.visible && values[key] ? <div key={key} className="erp-card-overlay"
        style={{ left: `${box.x}%`, top: `${box.y}%`, width: `${box.width}%`, height: `${box.height}%`, color: box.color,
          fontSize: `${box.size}pt`, fontWeight: key === "name" || key === "institution" ? 700 : 400 }}>{values[key]}</div> : null; })}
    </article>;
  }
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
  const { role, user } = useAuth();
  const grid = useRef<HTMLDivElement>(null);
  const reprintGrid = useRef<HTMLDivElement>(null);
  const [design, setDesign] = useState<CardDesign>("green");
  const [artwork, setArtwork] = useState<{ data: string; hash: string }>();
  const artworkFile = useRef<File | undefined>(undefined);
  const [designs, setDesigns] = useState<SavedDesign[]>([]);
  const [designName, setDesignName] = useState("");
  const [designRevision, setDesignRevision] = useState(0);
  const [designBusy, setDesignBusy] = useState(false);
  const [designNotice, setDesignNotice] = useState("");
  const [designError, setDesignError] = useState("");
  const [moreDesigns, setMoreDesigns] = useState(false);
  const [selectedDesign, setSelectedDesign] = useState("");
  const [layout, setLayout] = useState<CardLayout>(defaultCardLayout);
  const [artworkBusy, setArtworkBusy] = useState(false);
  const [artworkError, setArtworkError] = useState("");
  const artworkSequence = useRef(0);
  const [reprintArtwork, setReprintArtwork] = useState<{ hash: string; originalId: string }>();
  const reprintImage = useRef<{ hash: string; data: string } | undefined>(undefined);
  const [error, setError] = useState("");
  const [logo, setLogo] = useState<{ source: string; data: string }>();
  const [photoIndex, setPhotoIndex] = useState(0);
  const [photos, setPhotos] = useState<Record<number, { data: string; authorized: boolean }>>({});
  const [photoError, setPhotoError] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [sheetLayout, setSheetLayout] = useState<CardPrintSheet>({ ...DEFAULT_CARD_PRINT_SHEET });
  const sheetPlan = cardPrintSheetPlan(sheetLayout);
  const [prepared, setPrepared] = useState<{ institution: string; cards: PrintableCard[] }>();
  const [reprinted, setReprinted] = useState<{ institution: string; design: CardDesign; cards: PrintableCard[]; artwork?: string; layout?: CardLayout }>();
  const [history, setHistory] = useState<Array<{ id: string; created_at: string; template_version: number; design: string; cards: PrintableCard[]; request_payload?: { reprintOf?: string } }> | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const pendingRequest = useRef<{ fingerprint: string; id: string } | undefined>(undefined);
  const pendingReprint = useRef<{ originalId: string; id: string } | undefined>(undefined);
  const photoSequence = useRef(0);
  useEffect(() => () => { photoSequence.current++; artworkSequence.current++; }, []);
  const kind = cards[0]?.kind;
  const customKind = kind;
  const layoutValid = kind === "wallet" ? isWalletCardLayout(layout) : isCardLayout(layout) && layout.name.visible && layout.number.visible;
  const canManageDesign = !!customKind && !!user && isRolePermissionAllowed(role,
    customKind === "student" ? "master-data.action.manage-student-card-designs" : customKind === "alumni" ? "alumni.action.manage-card-designs"
      : "cooperative.action.manage-wallet-card-designs", user.modulePermissions);
  async function designFetch(path: string, options: RequestInit = {}) {
    const token = await getAccessToken();
    if (!token) throw new Error("Sesi berakhir. Silakan masuk kembali.");
    const response = await fetch("/api/printable-cards/" + customKind + "/designs" + path, {
      ...options, cache: "no-store", headers: { ...options.headers, Authorization: "Bearer " + token },
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(toERPUserMessage(payload?.error, "Desain kartu belum dapat dimuat atau disimpan."));
    }
    return response;
  }
  async function designFile(id: string) {
    const response = await designFetch("/" + encodeURIComponent(id) + "/artwork");
    const blob = await response.blob();
    return new File([blob], "desain-kartu", { type: blob.type });
  }
  useEffect(() => {
    if (design !== "custom" || !customKind) return;
    let active = true;
    setDesignError("");
    void designFetch("?offset=0").then(r => r.json()).then((data: { designs: SavedDesign[] }) => {
      if (active) { setDesigns(data.designs || []); setMoreDesigns(data.designs?.length === 50); }
    }).catch(() => { if (active) setDesignError("Daftar desain tersimpan belum dapat dimuat."); });
    return () => { active = false; };
    // The endpoint is scoped to the current card kind and authenticated session.
  }, [design, customKind, user?.tenantId, user?.uid, designRevision]);
  async function selectSavedDesign(id: string) {
    const saved = designs.find(d => d.id === id);
    if (!saved || !isCardLayout(saved.layout)) return;
    const sequence = ++artworkSequence.current;
    setDesignBusy(true); setDesignError(""); setDesignNotice("");
    try {
      const file = await designFile(id), result = await prepareCardArtwork(file);
      if (result.hash !== saved.artwork_hash) throw new Error("Berkas desain tidak sesuai.");
      if (sequence === artworkSequence.current) {
        artworkFile.current = file; setArtwork(result); setLayout(saved.layout); setDesignName(saved.name); setSelectedDesign(id); setPrepared(undefined);
      }
    } catch (e) { setDesignError(toERPUserMessage(e, "Desain kartu belum dapat dimuat.")); } finally { setDesignBusy(false); }
  }
  async function saveDesign() {
    const file = artworkFile.current;
    if (!canManageDesign || !file || !designName.trim() || !layoutValid) return;
    setDesignBusy(true); setDesignError(""); setDesignNotice("");
    try {
      const response = await designFetch("", { method: "POST", headers: { "Content-Type": file.type,
        "X-Card-Design-Metadata": encodeURIComponent(JSON.stringify({ name: designName.trim(), layout })) }, body: file });
      const saved: SavedDesign = await response.json();
      setSelectedDesign(saved.id);
      setDesigns(old => [saved, ...old.filter(d => d.id !== saved.id)]);
      setDesignNotice(`Desain ${saved.name} versi ${saved.version} tersimpan.`); setDesignRevision(v => v + 1);
    } catch (e) { setDesignError(toERPUserMessage(e, "Desain kartu belum dapat disimpan.")); } finally { setDesignBusy(false); }
  }
  async function loadMoreDesigns() {
    setDesignBusy(true); setDesignError("");
    try {
      const response = await designFetch("?offset=" + designs.length);
      const data: { designs: SavedDesign[] } = await response.json();
      setDesigns(old => [...old, ...data.designs]); setMoreDesigns(data.designs.length === 50);
    } catch (e) { setDesignError(toERPUserMessage(e, "Daftar desain belum dapat dimuat.")); } finally { setDesignBusy(false); }
  }
  async function selectArtwork(file?: File) {
    if (!file) return;
    const sequence = ++artworkSequence.current;
    artworkFile.current = undefined; setSelectedDesign(""); setArtwork(undefined); setArtworkError(""); setArtworkBusy(true); setDesignNotice("");
    try { const result = await prepareCardArtwork(file, { requireCardAspect: true }); if (sequence === artworkSequence.current) { artworkFile.current = file; setArtwork(result); } }
    catch (cause) { if (sequence === artworkSequence.current) setArtworkError(toERPUserMessage(cause, "Desain kartu belum dapat diproses.")); }
    finally { if (sequence === artworkSequence.current) setArtworkBusy(false); }
  }
  async function selectPhoto(file?: File) {
    if (!file) return;
    const index = photoIndex, sequence = ++photoSequence.current;
    setPhotoBusy(true); setPhotoError("");
    setPhotos(old => { const next = { ...old }; delete next[index]; return next; });
    try {
      const data = await prepareCardPhoto(file);
      if (sequence === photoSequence.current) setPhotos(old => ({ ...old, [index]: { data, authorized: false } }));
    } catch (cause) { if (sequence === photoSequence.current) setPhotoError(toERPUserMessage(cause, "Foto kartu belum dapat diproses.")); }
    finally { if (sequence === photoSequence.current) setPhotoBusy(false); }
  }
  useEffect(() => {
    let active = true;
    setLogo(undefined); setError("");
    if (head?.logoUrl) {
      const source = head.logoUrl;
      prepareReportLogo(source).then(result => { if (active) setLogo({ source, data: result.data }); })
        .catch(cause => { if (active) setError(toERPUserMessage(cause, "Logo lembaga belum dapat dimuat.")); });
    }
    return () => { active = false; };
  }, [head?.logoUrl]);
  const valid = !!head && !!sheetPlan && cards.length > 0 && cards.length <= 100
    && (design !== "custom" || (!!artwork && layoutValid))
    && (design === "custom" || !head.logoUrl || logo?.source === head.logoUrl)
    && !photoBusy && !photoError && Object.values(photos).every(photo => photo.authorized)
    && cards.every(c => c.name.trim() && c.number.trim() && (c.kind !== "wallet" || !!walletCardReference(c.walletId || "")));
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
    if (!response.ok) throw new Error(toERPUserMessage(payload.error, "Riwayat kartu belum dapat diproses."));
    return payload;
  }
  async function print() {
    if (!valid || !sourcesReady || !grid.current || printing) return;
    const saved = designs.find(d => d.id === selectedDesign && d.artwork_hash === artwork?.hash && sameCardLayout(d.layout, layout));
    const input = { design, sources: cards.map(card => card.sourceId), photos: cards.map((_, index) => !!photos[index]),
      ...(design === "custom" ? { artworkHash: artwork?.hash, layout, ...(saved ? { designId: saved.id } : {}) } : {}) };
    const fingerprint = JSON.stringify(input);
    if (pendingRequest.current?.fingerprint !== fingerprint)
      pendingRequest.current = { fingerprint, id: crypto.randomUUID() };
    setPrinting(true); setError("");
    try {
      const batch = await cardRequest("requests", { ...input, requestId: pendingRequest.current.id });
      if (!Number.isInteger(batch.version) || batch.version < 1 || batch.design !== design || typeof batch.institution !== "string"
        || (design === "custom" && (batch.artworkHash !== artwork?.hash || !sameCardLayout(batch.layout, layout)))
        || !Array.isArray(batch.cards) || batch.cards.length !== cards.length
        || batch.cards.some((card: PrintableCard, index: number) => card.kind !== kind || card.sourceId !== cards[index].sourceId
          || !card.name || !card.number || (kind === "wallet" && !walletCardReference(card.walletId || ""))))
        throw new Error("Pratinjau kartu belum dapat dikonfirmasi.");
      flushSync(() => setPrepared({ institution: batch.institution, cards: batch.cards }));
      if (!grid.current) throw new Error("Pratinjau cetak belum tersedia.");
      printCardGrid(grid.current, sheetLayout);
      pendingRequest.current = undefined;
      setHistory(null); setHistoryOpen(false);
    } catch (cause) { setError(toERPUserMessage(cause, "Pratinjau kartu belum dapat dicetak.")); }
    finally { setPrinting(false); }
  }
  async function toggleHistory() {
    if (historyOpen) { setHistoryOpen(false); return; }
    setHistoryOpen(true);
    if (history) return;
    setHistoryBusy(true); setHistoryError("");
    try { const result = await cardRequest("history"); setHistory(Array.isArray(result.batches) ? result.batches : []); }
    catch (cause) { setHistoryError(toERPUserMessage(cause, "Riwayat kartu belum dapat dimuat.")); }
    finally { setHistoryBusy(false); }
  }
  async function reprint(originalId: string) {
    if (printing || !sheetPlan) return;
    if (pendingReprint.current?.originalId !== originalId)
      pendingReprint.current = { originalId, id: crypto.randomUUID() };
    setPrinting(true); setError("");
    try {
      const batch = await cardRequest("reprints", { originalId, requestId: pendingReprint.current.id });
      if (batch.reprintOf !== originalId || !Number.isInteger(batch.version) || batch.version < 1 || !["green", "blue", "custom"].includes(batch.design)
        || typeof batch.institution !== "string" || !batch.institution.trim() || !Array.isArray(batch.cards)
        || batch.cards.length < 1 || batch.cards.length > 100 || batch.cards.some((card: PrintableCard & { hasPhoto?: boolean }) =>
          card.kind !== kind || !card.name || !card.number || card.hasPhoto !== false
          || (kind === "wallet" && !walletCardReference(card.walletId || ""))))
        throw new Error("Riwayat kartu belum dapat dikonfirmasi.");
      if (batch.design === "custom") {
        if (!isCardLayout(batch.layout) || !/^[a-f0-9]{64}$/.test(batch.artworkHash || "")) throw new Error("Desain cetak ulang belum dapat dikonfirmasi.");
        if (reprintImage.current?.hash !== batch.artworkHash) {
          // Saved designs can supply the original artwork. Older prints may need a manual upload.
          try {
            const response = await designFetch("?hash=" + batch.artworkHash);
            const data: { designs: SavedDesign[] } = await response.json();
            if (data.designs[0]) {
              const image = await prepareCardArtwork(await designFile(data.designs[0].id));
              if (image.hash === batch.artworkHash) reprintImage.current = image;
            }
          } catch { /* Legacy designs can still be supplied from the original file. */ }
          if (reprintImage.current?.hash !== batch.artworkHash) {
            setReprintArtwork({ hash: batch.artworkHash, originalId }); return;
          }
        }
        flushSync(() => setReprinted({ institution: batch.institution, design: "custom", cards: batch.cards,
          artwork: reprintImage.current?.data, layout: batch.layout }));
        setReprintArtwork(undefined); reprintImage.current = undefined;
      } else {
        flushSync(() => setReprinted({ institution: batch.institution, design: batch.design, cards: batch.cards }));
      }
      if (!reprintGrid.current) throw new Error("Pratinjau cetak belum tersedia.");
      printCardGrid(reprintGrid.current, sheetLayout);
      pendingReprint.current = undefined;
      setHistory(null); setHistoryOpen(false);
    } catch (cause) { setError(toERPUserMessage(cause, "Cetak ulang kartu belum dapat diproses.")); }
    finally { setPrinting(false); }
  }
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
    <section role="dialog" aria-modal="true" aria-label="Pratinjau kartu" className="max-h-[90vh] w-full max-w-4xl space-y-4 overflow-y-auto rounded-xl bg-white p-5 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      <style>{cardStyles}</style>
      <div className="flex items-center justify-between"><h2 className="font-semibold">Pratinjau kartu</h2>
        <button type="button" disabled={printing} onClick={onClose} className="rounded border px-3 py-1">Tutup</button></div>
      <label className="block text-sm">Desain kartu{" "}
        <select disabled={printing} value={design} onChange={e => { setDesign(e.target.value as CardDesign); setPrepared(undefined); }} className="rounded border bg-white px-2 py-1 text-slate-900">
          <option value="green">Hijau lembaga</option><option value="blue">Biru lembaga</option><option value="custom">Unggah desain sendiri</option>
        </select></label>
      {design === "custom" && <fieldset disabled={printing} className="space-y-3 rounded-lg border border-slate-300 p-3 dark:border-slate-700">
        <legend className="px-1 text-sm font-semibold">Desain kartu</legend>
        <p className="text-xs">Unggah PNG/JPEG lanskap rasio kartu 85,6 × 54 mm atau pilih desain tersimpan.</p>
        {!!designs.length && <label className="block text-sm">Desain tersimpan
          <select value={selectedDesign} disabled={designBusy} className="ml-2 rounded border bg-white px-2 py-1 text-slate-900"
            onChange={e => void selectSavedDesign(e.target.value)}><option value="">Pilih desain</option>
            {designs.map(d => <option key={d.id} value={d.id}>{d.name} · versi {d.version}</option>)}</select></label>}
        {moreDesigns && <button type="button" disabled={designBusy} className="text-sm underline" onClick={() => void loadMoreDesigns()}>Muat desain lainnya</button>}
        <input type="file" accept="image/png,image/jpeg" onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; void selectArtwork(file); }} />
        {artworkBusy && <p role="status">Menyiapkan desain…</p>}{artworkError && <p role="alert">{artworkError}</p>}
        <p className="text-sm">Atur posisi dan ukuran dalam persen dari sisi kiri dan atas kartu.</p>
        {CARD_LAYOUT_FIELDS.filter(key => key !== "qr" || cards[0]?.kind === "wallet").map(key => <div key={key} className="space-y-2 border-t border-slate-300 pt-2 dark:border-slate-700">
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={layout[key].visible} disabled={key === "name" || key === "number" || (key === "qr" && kind === "wallet")}
            onChange={e => setLayout(old => ({ ...old, [key]: { ...old[key], visible: e.target.checked } }))} />{CARD_FIELD_LABELS[key]}</label>
          {layout[key].visible && <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {([ ["x", "Kiri %"], ["y", "Atas %"], ["width", "Lebar %"], ["height", "Tinggi %"], ["size", "Huruf pt"] ] as const)
              .filter(([field]) => !(["photo", "qr"].includes(key) && field === "size")).map(([field, label]) => <label key={field} className="text-xs">{label}
                <input type="number" min={field === "size" ? 5 : 0} max={field === "size" ? 24 : 100} step="0.5" className="mt-1 w-full rounded border bg-transparent px-2 py-1"
                  value={layout[key][field]} onChange={e => { const value = Number(e.target.value); setLayout(old => ({ ...old, [key]: { ...old[key], [field]: value } })); }} />
              </label>)}
            {!["photo", "qr"].includes(key) && <label className="text-xs">Warna<input type="color" className="mt-1 block" value={layout[key].color}
              onChange={e => setLayout(old => ({ ...old, [key]: { ...old[key], color: e.target.value } }))} /></label>}
          </div>}
        </div>)}
        {!layoutValid && <p role="alert">Pastikan posisi elemen berada di dalam kartu.{kind === "wallet" && " QR wajib terlihat, dengan lebar minimal 16% dan tinggi 25%."}</p>}
        {canManageDesign && <div className="flex flex-wrap items-center gap-2 border-t border-slate-300 pt-2">
          <label className="text-sm">Nama desain <input value={designName} maxLength={100} onChange={e => setDesignName(e.target.value)}
            className="ml-2 rounded border bg-transparent px-2 py-1" /></label>
          <button type="button" disabled={designBusy || !artwork || !designName.trim() || !layoutValid}
            className="rounded border px-3 py-1 text-sm disabled:opacity-50" onClick={() => void saveDesign()}>Simpan desain</button>
          <p className="w-full text-xs">Nama yang sama menyimpan versi baru bila gambar atau posisi berubah.</p>
        </div>}
        {designNotice && <p role="status" className="text-sm">{designNotice}</p>}{designError && <p role="alert" className="text-sm">{designError}</p>}
      </fieldset>}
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
      {design === "custom" && !artwork && <p className="text-sm text-slate-500">Pilih desain untuk menampilkan pratinjau.</p>}
      <fieldset disabled={printing} className="space-y-2 rounded-lg border border-slate-300 p-3 dark:border-slate-700">
        <legend className="px-1 text-sm font-semibold">Pengaturan lembar cetak</legend>
        <div className="flex flex-wrap gap-3">
          <label className="text-sm">Kertas
            <select className="ml-2 rounded border bg-white px-2 py-1 text-slate-900" value={sheetLayout.paper}
              onChange={e => setSheetLayout(old => ({ ...old, paper: e.target.value as CardPrintSheet["paper"] }))}>
              <option value="A4">A4</option><option value="Letter">Letter</option>
            </select>
          </label>
          {([["marginMm", "Margin (mm)", 30], ["gapMm", "Jarak kartu (mm)", 15]] as const).map(([key, label, max]) =>
            <label key={key} className="text-sm">{label}
              <input type="number" min={0} max={max} step="0.5" className="ml-2 w-20 rounded border bg-transparent px-2 py-1"
                value={Number.isFinite(sheetLayout[key]) ? sheetLayout[key] : ""}
                onChange={e => { const value = e.target.valueAsNumber; setSheetLayout(old => ({ ...old, [key]: value })); }} />
            </label>)}
        </div>
        {sheetPlan ? <p className="text-xs text-slate-500">{sheetPlan.columns} kolom × {sheetPlan.rows} baris per lembar. Ukuran kartu 85,6 × 54 mm. Pengaturan ini berlaku untuk cetakan saat ini.</p>
          : <p role="alert" className="text-sm text-rose-600">Masukkan margin 0–30 mm dan jarak 0–15 mm yang muat pada kertas.</p>}
      </fieldset>
      <CardSheets cards={prepared?.cards || cards} layout={sheetLayout} sheetRef={grid} renderCard={(card, index) =>
        <PrintableCardFace card={card} photo={photos[index]?.data} design={design} artwork={artwork?.data} layout={layout}
          institution={prepared?.institution || head?.name || "Nama lembaga belum tersedia"} logo={logo && logo.source === head?.logoUrl ? logo.data : undefined} />} />
      {reprinted && <div aria-hidden="true" style={{ position: "fixed", left: -10000, top: 0 }}>
        <CardSheets cards={reprinted.cards} layout={sheetLayout} sheetRef={reprintGrid} renderCard={card =>
          <PrintableCardFace card={card} institution={reprinted.institution} design={reprinted.design} artwork={reprinted.artwork} layout={reprinted.layout} />} />
      </div>}
      {(!head || !cards.length || cards.length > 100 || cards.some(c => !c.name.trim() || !c.number.trim() || (c.kind === "wallet" && !walletCardReference(c.walletId || "")))) && <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">Identitas lembaga dan nomor kartu harus tersedia. Maksimal 100 kartu per cetak.</p>}
      {error && <p role="alert">{error}</p>}
      {sourcesReady && <div className="space-y-2">
        <button type="button" aria-expanded={historyOpen} onClick={() => void toggleHistory()} className="rounded border px-3 py-1 text-sm">Riwayat permintaan cetak</button>
        {historyOpen && <div className="space-y-2 text-sm">
          {historyBusy ? <p role="status">Memuat riwayat…</p> : historyError ? <p role="alert">{historyError}</p>
            : history?.length === 0 ? <p>Belum ada permintaan cetak.</p> : history?.map(batch => <details key={batch.id} className="rounded border p-2">
              <summary>{new Date(batch.created_at).toLocaleString("id-ID")} · {batch.cards.length} kartu · {batch.design === "green" ? "Hijau" : batch.design === "blue" ? "Biru" : "Desain unggahan"} v{batch.template_version}{batch.request_payload?.reprintOf ? " · Cetak ulang" : ""}</summary>
              <ul className="mt-2 list-disc pl-5">{batch.cards.map((card, index) => <li key={index}>{card.name} · {card.number}</li>)}</ul>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{batch.design === "custom" ? "Cetak ulang memakai desain tersimpan atau berkas asli. Foto tidak disimpan." : "Menggunakan identitas saat permintaan dibuat. Foto dan logo tidak disimpan."}</p>
              <button type="button" disabled={printing || !sheetPlan} onClick={() => void reprint(batch.id)} className="mt-2 rounded border px-3 py-1 disabled:opacity-50">{batch.design === "custom" ? "Cetak ulang dengan desain asli" : "Cetak ulang tanpa foto dan logo"}</button>
            </details>)}
        </div>}
      </div>}
      {reprintArtwork && <div className="space-y-2 rounded-lg border border-amber-400 p-3">
        <p className="text-sm">Unggah berkas desain asli untuk mencetak ulang kartu ini.</p>
        <input type="file" accept="image/png,image/jpeg" onChange={e => {
          const file = e.target.files?.[0]; e.target.value = ""; if (!file) return;
          void prepareCardArtwork(file).then(result => {
            if (result.hash !== reprintArtwork.hash) throw new Error("Berkas desain berbeda dari cetakan asli.");
            reprintImage.current = result; void reprint(reprintArtwork.originalId);
          }).catch(cause => setError(toERPUserMessage(cause, "Desain kartu belum dapat diproses.")));
        }} /><button type="button" onClick={() => { setReprintArtwork(undefined); pendingReprint.current = undefined; }}>Batal</button>
      </div>}
      <button type="button" disabled={!valid || !sourcesReady || printing} onClick={() => void print()} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{printing ? "Menyiapkan cetak…" : `Cetak ${cards.length} kartu`}</button>
    </section>
  </div>;
}
