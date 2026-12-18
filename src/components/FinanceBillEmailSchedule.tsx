import React, { useCallback, useEffect, useState } from "react";
import { tenantLocalDateTimeToIso } from "../lib/tenantTimeZone";

type Bill = { id: string; santriName: string; type: string; period: string; status: string; dueDate?: string | null };
type Job = { id: string; bill_id: string; scheduled_at: string; status: string };
const labels: Record<string, string> = {
  queued: "Terjadwal", leased: "Diproses", sent: "Diterima penyedia", cancelled: "Dibatalkan",
  failed: "Gagal", review: "Perlu ditinjau",
};
export function FinanceBillEmailSchedule({ bills, timeZone, request }: {
  bills: Bill[]; timeZone: string; request: (path: string, init?: RequestInit) => Promise<Record<string, any>>;
}) {
  const [enabled, setEnabled] = useState(false), [jobs, setJobs] = useState<Job[]>([]);
  const [billId, setBillId] = useState(""), [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const data = await request("/api/finance/bill-email");
    setEnabled(data.enabled === true); setJobs(Array.isArray(data.jobs) ? data.jobs : []);
  }, [request]);
  useEffect(() => { void load().catch(() => { /* No schedule is shown until available. */ }); }, [load]);
  async function act(payload: Record<string, string>) {
    setBusy(true); setMessage("");
    try {
      const result = await request("/api/finance/bill-email", { method: "POST", body: JSON.stringify(payload) });
      setMessage(payload.action === "schedule"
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
      {message && <p role="status" className="text-sm">{message}</p>}
      {jobs.map(j => <div key={j.id} className="flex flex-wrap items-center gap-3 text-sm">
        <span>{bills.find(b => b.id === j.bill_id)?.santriName || "Tagihan"} · {new Intl.DateTimeFormat("id-ID", { timeZone, dateStyle: "medium", timeStyle: "short" }).format(new Date(j.scheduled_at))} · {labels[j.status] || j.status}</span>
        {j.status === "queued" && <button className={field} disabled={busy} onClick={() => {
          if (window.confirm("Batalkan jadwal pengingat ini?")) void act({ action: "cancel", id: j.id });
        }}>Batalkan</button>}
      </div>)}
    </div>
  </details>;
}
