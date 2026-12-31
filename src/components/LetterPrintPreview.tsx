import { useEffect, useState } from "react";
import { letterheadDetails, type ReportLetterhead } from "../utils/reportLetterhead";
import { prepareReportLogo } from "../utils/reportLogo";
import { toERPUserMessage } from "../utils/userMessages";

type Props = {
  letterhead?: ReportLetterhead;
  title: string;
  number?: string | null;
  date?: string | null;
  recipient?: string | null;
  sender?: string | null;
  body: string;
  approvedBy?: string | null;
  signatoryName?: string | null;
};

/** Read-only preview of the same text and letterhead used for printing. */
export function LetterPrintPreview({ letterhead, title, number, date, recipient, sender, body, approvedBy, signatoryName }: Props) {
  const [logo, setLogo] = useState<{ source: string; data: string } | null>(null);
  const [logoError, setLogoError] = useState("");
  const source = letterhead?.logoUrl;
  useEffect(() => {
    let active = true;
    setLogo(null); setLogoError("");
    if (source) void prepareReportLogo(source).then(result => {
      if (active) setLogo({ source, data: result.data });
    }).catch(error => { if (active) setLogoError(toERPUserMessage(error, "Logo lembaga belum dapat dimuat.")); });
    return () => { active = false; };
  }, [source]);
  return <article aria-label="Pratinjau surat" className="rounded-md border border-slate-300 bg-white p-4 text-slate-900 shadow-sm sm:p-7">
    <header className="mb-4 border-b-2 border-emerald-700 pb-3">
      <div className="flex items-start gap-3">
        {logo?.source === source && logo && <img src={logo.data} alt="" className="h-14 w-14 shrink-0 object-contain" />}
        <div className="min-w-0">
          <p className="break-words text-sm font-bold text-emerald-800">{letterhead?.name || "ERP4 Pesantren"}</p>
          {letterhead && letterheadDetails(letterhead).map(detail => <p key={detail} className="break-words text-xs text-slate-600">{detail}</p>)}
        </div>
      </div>
      {logoError && <p role="status" className="mt-2 text-xs text-rose-700">{logoError}</p>}
      <h3 className="mt-3 break-words text-lg font-bold">{title || "Judul surat"}</h3>
    </header>
    {number && <p className="text-sm">Nomor: {number}</p>}
    {date && <p className="text-sm">Tanggal: {date}</p>}
    {recipient && <p className="text-sm">Kepada: {recipient}</p>}
    <p className="my-4 whitespace-pre-wrap break-words text-sm leading-relaxed">{body || "Isi surat belum diisi."}</p>
    {sender && <p className="text-sm">Pengirim: {sender}</p>}
    {approvedBy && <p className="mt-3 text-sm">Disetujui oleh: {approvedBy}</p>}
    {signatoryName && <div className="mt-5 break-words text-sm"><p>Penandatangan,</p><p className="mt-12 font-semibold">{signatoryName}</p></div>}
  </article>;
}
