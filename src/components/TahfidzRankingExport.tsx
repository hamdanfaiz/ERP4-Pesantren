import React, { useState } from "react";
import { downloadAccountingPdf, downloadAccountingWorkbook, type ExportTable } from "../utils/accountingReportExport";

type Ranking = {
  rankingMode: "lifetime_hafalan" | "monthly_ziyadah"; periodStart: string | null; businessDate: string; hasMore: boolean;
  students: { rank: number; name: string; grade: string; halaqah: string; hafalanAyahs: number | null;
    ziyadahAyahs: number | null; ziyadahRecords: number; ziyadahActiveDays: number }[];
};

export function TahfidzRankingExport({ ranking }: { ranking: Ranking }) {
  const [error, setError] = useState("");
  const download = async (format: "pdf" | "xlsx") => {
    const lifetime = ranking.rankingMode === "lifetime_hafalan";
    const table: ExportTable = {
      title: lifetime ? "Peringkat Hafalan Santri" : "Peringkat Setoran Ziyadah",
      subtitle: "Cakupan akun · " + (ranking.periodStart || ranking.businessDate),
      notes: ranking.hasMore ? "Laporan mencakup " + ranking.students.length + " peringkat yang sedang ditampilkan." : "Peringkat sesuai cakupan akses akun.",
      headers: ["Peringkat", "Santri", "Kelas", "Halaqah", lifetime ? "Ayat hafalan unik" : "Ayat Ziyadah", "Setoran", "Hari aktif"],
      rows: ranking.students.map(s => [{ text: String(s.rank), numeric: true }, { text: s.name }, { text: s.grade || "—" },
        { text: s.halaqah || "—" }, { text: String((lifetime ? s.hafalanAyahs : s.ziyadahAyahs) ?? "—"), numeric: true },
        { text: String(s.ziyadahRecords), numeric: true }, { text: String(s.ziyadahActiveDays), numeric: true }]),
    };
    try {
      setError("");
      const filename = "peringkat-tahfidz-" + ranking.businessDate;
      if (format === "pdf") await downloadAccountingPdf(table, filename + ".pdf");
      else downloadAccountingWorkbook(table, filename + ".xlsx");
    } catch { setError("Laporan belum dapat diunduh. Silakan coba kembali."); }
  };
  return <div className="flex flex-wrap items-center gap-2">
    {(["pdf", "xlsx"] as const).map(format => <button key={format} type="button" disabled={!ranking.students.length}
      onClick={() => void download(format)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-50 dark:border-white/10">
      {format === "pdf" ? "PDF" : "Excel"}</button>)}
    {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
  </div>;
}
