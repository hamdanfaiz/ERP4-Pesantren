import React, { useCallback, useEffect, useState } from "react";
import { tenantLocalDateTimeToIso } from "../lib/tenantTimeZone";

type Bill = { id: string; santriName: string; type: string; period: string; status: string; dueDate?: string | null };
type Job = { id: string; bill_id: string; scheduled_at: string; status: string; series_id?: string | null; occurrence?: number };
const labels: Record<string, string> = {
  queued: "Terjadwal", leased: "Diproses", sent: "Diterima penyedia", cancelled: "Dibatalkan",
  failed: "Gagal", review: "Perlu ditinjau",
};
export function FinanceBillEmailSchedule({ bills, timeZone, request }: {
  bills: Bill[]; timeZone: string; request: (path: string, init?: RequestInit) => Promise<Record<string, any>>;
}) {
  const [enabled, setEnabled] = useState(false), [jobs, setJobs] = useState<Job[]>([]);
  const [billId, setBillId] = useState(""), [when, setWhen] = useState("");
  const [selected, setSelected] = useState<string[]>([]), [seriesWhen, setSeriesWhen] = useState("");
  const [stepDays, setStepDays] = useState(7), [repeatCount, setRepeatCount] = useState(2);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const data = await request("/api/finance/bill-email");
    setEnabled(data.enabled === true); setJobs(Array.isArray(data.jobs) ? data.jobs : []);
  }, [request]);
  useEffect(() => { void load().catch(() => { /* No schedule is shown until available. */ }); }, [load]);
  async function act(payload: Record<string, unknown>) {
    setBusy(true); setMessage("");
    try {
      const result = await request("/api/finance/bill-email", { method: "POST", body: JSON.stringify(payload) });
      if (payload.action === "schedule-series") setSelected([]);
      setMessage(payload.action === "schedule-series"
        ? `Terjadwal: ${result.queued || 0} email. Tagihan dilewati: ${result.skippedBills || 0}.`
        : payload.action === "cancel-series" ? `${result.cancelled || 0} pengingat dibatalkan.`
        : payload.action === "schedule"
        ? result.queued ? "Pengingat dijadwalkan untuk akun Wali terverifikasi." : "Tidak ada penerima baru yang memenuhi syarat atau jadwal sudah ada."
        : result.cancelled ? "Jadwal dibatalkan." : "Jadwal sudah diproses atau tidak dapat dibatalkan.");
      await load();
    } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  if (!enabled && !jobs.length) return null;
  const eligible = bills.filter(b => ["unpaid", "partial"].includes(b.status) && !!b.dueDate);
  const field = "rounded-lg border border-slate-500/50 bg-transparent p-2 text-sm";
  return <details className="rounded-xl border border-slate-500/40 p-4">
    <summary className="cursor-pointer font-semibold">Pengingat tagihan melalui email</summary>
    <div className="mt-4 space-y-3">
      {enabled && <form className="flex flex-wrap items-end gap-3" onSubmit={e => {
        e.preventDefault();
        try {
          const scheduledAt = tenantLocalDateTimeToIso(when, timeZone);
          if (window.confirm("Jadwalkan email pengingat ke seluruh akun Wali terverifikasi yang terhubung dengan tagihan ini?"))
            void act({ action: "schedule", billId, scheduledAt });
        } catch { setMessage("Tanggal dan waktu tidak valid."); }
      }}>
        <label className="grid gap-1 text-sm">Tagihan
          <select className={field} required value={billId} onChange={e => setBillId(e.target.value)}>
            <option value="">Pilih tagihan</option>
            {eligible.map(b => <option key={b.id} value={b.id}>{b.santriName} · {b.type} · {b.period}</option>)}
          </select></label>
        <label className="grid gap-1 text-sm">Waktu kirim ({timeZone})
          <input className={field} type="datetime-local" required value={when} onChange={e => setWhen(e.target.value)} /></label>
        <button className={field} disabled={busy || !billId || !when}>Jadwalkan</button>
      </form>}
      {enabled && <details className="rounded-lg border border-slate-500/30 p-3">
        <summary className="cursor-pointer font-medium">Jadwalkan beberapa tagihan</summary>
        <form className="mt-3 space-y-3" onSubmit={e => {
          e.preventDefault();
          try {
            const scheduledAt = tenantLocalDateTimeToIso(seriesWhen, timeZone);
            if (window.confirm(`Jadwalkan hingga ${repeatCount} pengingat untuk ${selected.length} tagihan terpilih?`))
              void act({ action: "schedule-series", billIds: selected, scheduledAt, stepDays, repeatCount });
          } catch { setMessage("Tanggal dan waktu tidak valid."); }
        }}>
          <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border border-slate-500/30 p-3">
            {eligible.map(b => <label key={b.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={selected.includes(b.id)}
                disabled={!selected.includes(b.id) && selected.length >= 50}
                onChange={e => setSelected(old => e.target.checked ? [...old, b.id] : old.filter(id => id !== b.id))} />
              {b.santriName} · {b.type} · {b.period}
            </label>)}
            {!eligible.length && <p className="text-sm">Tidak ada tagihan yang memenuhi syarat.</p>}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm">Kirim pertama ({timeZone})
              <input className={field} type="datetime-local" required value={seriesWhen} onChange={e => setSeriesWhen(e.target.value)} /></label>
            <label className="grid gap-1 text-sm">Jarak pengingat
              <select className={field} value={stepDays} onChange={e => setStepDays(Number(e.target.value))}>
                {[7, 14, 21].map(n => <option key={n} value={n}>{n} hari</option>)}
              </select></label>
            <label className="grid gap-1 text-sm">Jumlah kiriman
              <select className={field} value={repeatCount} onChange={e => setRepeatCount(Number(e.target.value))}>
                {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}
              </select></label>
            <button className={field} disabled={busy || !selected.length || !seriesWhen}>Jadwalkan pilihan ({selected.length})</button>
          </div>
        </form>
      </details>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {jobs.map(j => <div key={j.id} className="flex flex-wrap items-center gap-3 text-sm">
        <span>{bills.find(b => b.id === j.bill_id)?.santriName || "Tagihan"} · {new Intl.DateTimeFormat("id-ID", { timeZone, dateStyle: "medium", timeStyle: "short" }).format(new Date(j.scheduled_at))} · {labels[j.status] || j.status}{j.series_id && ` · Pengingat ${(j.occurrence || 0) + 1}`}</span>
        {j.status === "queued" && <button className={field} disabled={busy} onClick={() => {
          if (window.confirm("Batalkan jadwal pengingat ini?")) void act({ action: "cancel", id: j.id });
        }}>Batalkan</button>}
        {j.status === "queued" && j.series_id && <button className={field} disabled={busy} onClick={() => {
          if (window.confirm("Batalkan seluruh pengingat dalam rangkaian yang belum diproses?"))
            void act({ action: "cancel-series", id: j.series_id });
        }}>Batalkan rangkaian</button>}
      </div>)}
    </div>
  </details>;
}
