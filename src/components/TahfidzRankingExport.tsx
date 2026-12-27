import React, { useEffect, useRef, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

type Ranking = {
  rankingMode: "lifetime_hafalan" | "monthly_ziyadah"; periodStart: string | null; businessDate: string; hasMore: boolean;
  students: { rank: number; name: string; grade: string; halaqah: string; hafalanAyahs: number | null;
    ziyadahAyahs: number | null; ziyadahRecords: number; ziyadahActiveDays: number }[];
};

export function TahfidzRankingExport({ ranking, loadRanking }: { ranking: Ranking; loadRanking: (signal: AbortSignal) => Promise<Ranking> }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const download = async (format: "pdf" | "xlsx") => {
    if (controller.current) return;
    const request = new AbortController();
    controller.current = request;
    let timedOut = false;
    const timeout = window.setTimeout(() => { timedOut = true; request.abort(); }, 60000);
    setBusy(true);
    try {
      setError("");
      const complete = await loadRanking(request.signal);
      if (request.signal.aborted) return;
      if (complete.hasMore) throw new Error("Peringkat belum lengkap.");
      const lifetime = complete.rankingMode === "lifetime_hafalan";
      const table: ExportTable = {
        title: lifetime ? "Peringkat Hafalan Santri" : "Peringkat Setoran Ziyadah",
        subtitle: "Cakupan akun · " + (complete.periodStart || complete.businessDate),
        notes: "Seluruh peringkat sesuai cakupan akses akun.",
        headers: ["Peringkat", "Santri", "Kelas", "Halaqah", lifetime ? "Ayat hafalan unik" : "Ayat Ziyadah", "Setoran", "Hari aktif"],
        rows: complete.students.map(s => [{ text: String(s.rank), numeric: true }, { text: s.name }, { text: s.grade || "—" },
          { text: s.halaqah || "—" }, { text: String((lifetime ? s.hafalanAyahs : s.ziyadahAyahs) ?? "—"), numeric: true },
          { text: String(s.ziyadahRecords), numeric: true }, { text: String(s.ziyadahActiveDays), numeric: true }]),
      };
      const filename = "peringkat-tahfidz-" + complete.businessDate;
      if (format === "pdf") await downloadAccountingPdf(table, filename + ".pdf");
      else downloadAccountingWorkbook(table, filename + ".xlsx");
    } catch (problem) {
      if (timedOut) setError("Waktu penyusunan laporan habis. Silakan coba kembali.");
      else if (!request.signal.aborted) setError(toERPUserMessage(problem, "Laporan belum dapat diunduh."));
    } finally {
      window.clearTimeout(timeout);
      if (controller.current === request) controller.current = null;
      setBusy(false);
    }
  };
  return <div className="flex flex-wrap items-center gap-2">
    {(["pdf", "xlsx"] as const).map(format => <button key={format} type="button" disabled={busy || !ranking.students.length}
      onClick={() => void download(format)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-50 dark:border-white/10">
      {busy ? "Menyiapkan…" : format === "pdf" ? "PDF" : "Excel"}</button>)}
    {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
  </div>;
}
