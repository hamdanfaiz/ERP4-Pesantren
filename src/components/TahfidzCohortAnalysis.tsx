import { useEffect, useState } from "react";
import { getAccessToken } from "../authSession";
import { normalizeTahfidzCohortAnalysis, summarizeTahfidzCohort, type TahfidzCohortAnalysis as Analysis } from "../lib/tahfidzCohortAnalysis";
import { toERPUserMessage } from "../utils/userMessages";

const number = new Intl.NumberFormat("id-ID");
function monthLabel(month: string) {
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(month + "-01T00:00:00Z"));
}

export function TahfidzCohortAnalysis({ scopeKey }: { scopeKey: string }) {
  const [data, setData] = useState<Analysis | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError(""); setLoading(true); setSelected("");
    (async () => {
      const token = await getAccessToken();
      if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
      const response = await fetch("/api/intelligence/tahfidz-halaqah", {
        headers: { Authorization: "Bearer " + token, Accept: "application/json" },
        cache: "no-store", signal: controller.signal,
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Analisis Tahfidz belum dapat dimuat.");
      const normalized = normalizeTahfidzCohortAnalysis({ ...payload, tooManyGroups: false });
      if (!normalized) throw new Error("Format analisis Tahfidz tidak valid.");
      if (!controller.signal.aborted) setData(normalized);
    })().catch((e: unknown) => {
      if (!controller.signal.aborted) setError(toERPUserMessage(e, "Analisis Tahfidz belum dapat dimuat."));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [scopeKey, revision]);
  const group = data?.groups.find(g => g.id === selected) || data?.groups[0];
  return <section className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="font-semibold text-slate-900 dark:text-white">Tren hafalan per halaqah</h3>
        <p className="mt-1 text-sm text-slate-500">Enam bulan lengkap terakhir pada halaqah aktif. Ayat dihitung sekali per santri dalam setiap halaqah.</p></div>
      <button type="button" disabled={loading} onClick={() => setRevision(v => v + 1)}
        className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700">Muat ulang</button>
    </div>
    {loading && <p role="status">Memuat analisis…</p>}
    {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
    {data && !data.groups.length && <p className="text-sm text-slate-500">Belum ada halaqah aktif pada cakupan ini.</p>}
    {data && group && <>
      <div className="overflow-x-auto"><table className="min-w-full text-left text-sm">
        <thead><tr><th className="p-2">Halaqah</th><th className="p-2">Ayat 6 bulan</th><th className="p-2">Bulan terakhir</th><th className="p-2">Perubahan</th></tr></thead>
        <tbody>{data.groups.map(g => { const s = summarizeTahfidzCohort(g); return <tr key={g.id} className="border-t border-slate-200 dark:border-slate-700">
          <td className="p-2">{g.name}</td><td className="p-2">{number.format(s.totalAyahs)}</td>
          <td className="p-2">{number.format(s.latestAyahs)}</td><td className="p-2">{s.change > 0 ? "+" : ""}{number.format(s.change)}</td>
        </tr>; })}</tbody>
      </table></div>
      <label className="block text-sm">Rincian halaqah
        <select value={group.id} onChange={e => setSelected(e.target.value)}
          className="mt-2 block rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
          {data.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </label>
      <div className="overflow-x-auto"><table className="min-w-full text-left text-sm">
        <thead><tr><th className="p-2">Bulan</th><th className="p-2">Ayat baru tercatat</th><th className="p-2">Santri dengan ayat baru</th></tr></thead>
        <tbody>{group.months.map(m => <tr key={m.month} className="border-t border-slate-200 dark:border-slate-700">
          <td className="p-2">{monthLabel(m.month)}</td><td className="p-2">{number.format(m.ayahs)}</td>
          <td className="p-2">{number.format(m.students)}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </section>;
}
