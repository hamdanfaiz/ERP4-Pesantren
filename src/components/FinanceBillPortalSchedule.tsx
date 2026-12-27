import React, { useCallback, useEffect, useState } from "react";
import { toERPUserMessage } from "../utils/userMessages";
import { tenantLocalDateTimeToIso } from "../lib/tenantTimeZone";

type Bill = { id: string; santriName: string; type: string; period: string; status: string; dueDate?: string | null };
type Job = { id: string; bill_id: string; series_id: string; scheduled_at: string; status: string; occurrence: number };
export function FinanceBillPortalSchedule({ bills, timeZone, request }: {
  bills: Bill[]; timeZone: string; request: (path: string, init?: RequestInit) => Promise<Record<string, any>>;
}) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [bill, setBill] = useState(""), [when, setWhen] = useState("");
  const [step, setStep] = useState(7), [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const result = await request("/api/finance/bill-portal");
    setJobs(Array.isArray(result.jobs) ? result.jobs : []);
  }, [request]);
  useEffect(() => { let active = true;
    void request("/api/finance/bill-portal").then(result => { if (active) setJobs(Array.isArray(result.jobs) ? result.jobs : []); })
      .catch(error => { if (active) setMessage(toERPUserMessage(error, "Permintaan belum dapat diproses. Silakan coba kembali.")); });
    return () => { active = false; };
  }, [request]);
  async function act(payload: Record<string, unknown>) {
    setBusy(true); setMessage("");
    try {
      const result = await request("/api/finance/bill-portal", { method: "POST", body: JSON.stringify(payload) });
      setMessage(payload.action === "schedule"
        ? result.scheduled ? `Terjadwal ${result.scheduled} notifikasi untuk akun Wali terkait.` : "Tidak ada penerima baru atau jadwal sudah tersedia."
        : `${result.cancelled || 0} notifikasi dibatalkan.`);
      await load();
    } catch (error) { setMessage(toERPUserMessage(error, "Permintaan belum dapat diproses. Silakan coba kembali.")); } finally { setBusy(false); }
  }
  const field = "rounded-lg border border-slate-500/50 bg-transparent p-2 text-sm";
  const format = (date: string) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(date));
  const labels: Record<string, string> = { scheduled: "Terjadwal", available: "Tersedia", read: "Dibaca", cancelled: "Dibatalkan" };
  const eligible = bills.filter(b => ["unpaid", "partial"].includes(b.status) && b.dueDate);
  return <section className="space-y-4 rounded-xl border border-slate-500/40 p-4">
    <h3 className="font-semibold">Notifikasi portal Wali</h3>
    <p className="text-sm text-slate-500">Pengingat muncul di notifikasi portal akun Wali yang terhubung ketika tagihan masih belum lunas.</p>
    <form className="flex flex-wrap items-end gap-3" onSubmit={e => {
      e.preventDefault();
      try {
        const scheduledAt = tenantLocalDateTimeToIso(when, timeZone);
        if (window.confirm("Jadwalkan notifikasi untuk akun Wali terkait?"))
          void act({ action: "schedule", billId: bill, scheduledAt, stepDays: step, repeatCount: count });
      } catch { setMessage("Tanggal dan waktu tidak valid."); }
    }}>
      <label className="grid gap-1 text-sm">Tagihan
        <select className={field} required value={bill} onChange={e => setBill(e.target.value)}>
          <option value="">Pilih tagihan</option>{eligible.map(b => <option key={b.id} value={b.id}>{b.santriName} · {b.type} · {b.period}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">Waktu pertama ({timeZone})
        <input className={field} type="datetime-local" required value={when} onChange={e => setWhen(e.target.value)} />
      </label>
      <label className="grid gap-1 text-sm">Jarak
        <select className={field} value={step} onChange={e => setStep(Number(e.target.value))}>
          {[7,14,21].map(n => <option key={n} value={n}>{n} hari</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">Jumlah
        <select className={field} value={count} onChange={e => setCount(Number(e.target.value))}>
          {[1,2,3,4].map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <button className={field} disabled={busy || !bill || !when}>Jadwalkan</button>
    </form>
    {message && <p role="status" className="text-sm">{message}</p>}
    <div className="space-y-2">
      <div className="flex items-center justify-between"><h4 className="font-medium">Riwayat notifikasi</h4>
        <button type="button" className={field} disabled={busy} onClick={() => { void load().catch(e => setMessage(toERPUserMessage(e, "Permintaan belum dapat diproses. Silakan coba kembali."))); }}>Muat ulang</button></div>
      {!jobs.length && <p className="text-sm text-slate-500">Belum ada jadwal.</p>}
      {jobs.map(j => <div key={j.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-500/30 py-2 text-sm">
        <span>{format(j.scheduled_at)} · Pengingat {j.occurrence + 1} · {labels[j.status] || j.status}</span>
        {j.status === "scheduled" && <button type="button" className={field} disabled={busy} onClick={() => {
          if (window.confirm("Batalkan seluruh pengingat mendatang dalam rangkaian ini?")) void act({ action: "cancel", seriesId: j.series_id });
        }}>Batalkan rangkaian</button>}
      </div>)}
    </div>
  </section>;
}
