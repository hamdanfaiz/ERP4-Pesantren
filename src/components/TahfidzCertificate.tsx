import React from "react";
import { createPortal } from "react-dom";
import { EXAM_PREDICATES } from "../lib/tahfidzExamRubric";

export type TahfidzCertificateData = {
  id: string; studentName: string; nis: string; teacherName: string; examType: string | null;
  juzStart: number | null; juzEnd: number | null; score: number | null; completedAt?: string | null;
  predicate?: string | null; certificateNumber?: string | null;
};

export function TahfidzCertificate({ session, institution, timeZone, onClose }: {
  session: TahfidzCertificateData; institution: string; timeZone: string; onClose: () => void;
}) {
  const date = session.completedAt && Number.isFinite(Date.parse(session.completedAt))
    ? new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone }).format(new Date(session.completedAt)) : "—";
  const certificate = <article className="tahfidz-certificate-sheet">
    <p className="text-center text-lg font-semibold">{institution}</p>
    <h1 className="my-6 text-center text-3xl font-bold">Sertifikat Tahfidz</h1>
    {session.certificateNumber && <p className="text-center text-sm">Nomor {session.certificateNumber}</p>}
    {!session.certificateNumber && <p className="text-center text-sm font-semibold">Draf · belum bernomor</p>}
    <p className="text-center">Diberikan kepada</p>
    <p className="my-3 text-center text-2xl font-bold">{session.studentName}</p>
    <p className="text-center">NIS {session.nis || "—"}</p>
    <p className="my-5 text-center">Telah lulus {session.examType === "tasmi" ? "Tasmi'" : "Munaqasyah"} juz {session.juzStart}–{session.juzEnd} dengan nilai {session.score?.toLocaleString("id-ID")}.</p>
    {session.predicate && <p className="text-center">Predikat {EXAM_PREDICATES[session.predicate as keyof typeof EXAM_PREDICATES] || session.predicate}</p>}
    <p className="mt-8 text-right">{date}</p>
    <p className="mt-6 text-right">Pengesahan pesantren<br /><br />________________________</p>
    <p className="mt-8 text-center text-xs">Referensi hasil ujian {session.id}</p>
  </article>;
  return <>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Pratinjau sertifikat Tahfidz">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5 text-slate-900 shadow-xl">
        <div className="rounded-lg border-2 border-emerald-700 p-6">{certificate}</div>
        <div className="mt-4 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="rounded-lg border px-4 py-2 text-sm">Tutup</button>
          <button type="button" onClick={() => window.print()} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Cetak / PDF</button>
        </div>
      </div>
    </div>
    {createPortal(<div className="tahfidz-certificate-print">
      <style>{`
        .tahfidz-certificate-print { display: none; }
        @media print {
          body:has(.tahfidz-certificate-print) > *:not(.tahfidz-certificate-print) { display: none !important; }
          .tahfidz-certificate-print { display: block !important; color: #111; background: white; padding: 12mm; }
          .tahfidz-certificate-print .tahfidz-certificate-sheet { border: 2px solid #047857; padding: 12mm; }
        }
      `}</style>{certificate}
    </div>, document.body)}
  </>;
}
