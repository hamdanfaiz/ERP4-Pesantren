import React, { useEffect, useState } from "react";
import { getAccessToken } from "../authSession";
import { applySimulatedGatewayEvent, isVaBank, simulateVirtualAccount, VA_BANKS, MIDTRANS_VA_BANKS, XENDIT_VA_BANKS, type VaBank } from "../lib/paymentGateway";
import { toERPUserMessage } from "../utils/userMessages";

type Bill = { id: string; santriName: string; type: string; amount: number; paidAmount: number; status: string };
type Payment = { id: string; billId: string; orderId: string; provider: "midtrans" | "xendit"; bank: VaBank; amount: number; state: string; virtualAccount: string | null; environment: string; lastCheckedAt?: string | null; checkFailures?: number };
type ProviderAvailability = { enabled: boolean; environment: string | null; banks: readonly string[] };
type GatewayAvailability = { enabled: boolean; environment: string | null; providers: { midtrans: ProviderAvailability; xendit: ProviderAvailability } };
const states: Record<string, string> = { creating: "Diproses", pending: "Menunggu pembayaran", settled: "Lunas", expired: "Kedaluwarsa", failed: "Gagal", review: "Perlu ditinjau" };
async function api(path: string, body?: unknown) {
  const token = await getAccessToken();
  if (!token) throw new Error("Silakan masuk kembali.");
  const response = await fetch("/api/finance/gateway" + path, { method: body ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(toERPUserMessage(data?.error, "Layanan pembayaran belum dapat diproses."));
  return data;
}
export function FinancePaymentGateway({ bills, locked }: { bills: Bill[]; locked: boolean }) {
  const [available, setAvailable] = useState<GatewayAvailability | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [bill, setBill] = useState("");
  const [bank, setBank] = useState<VaBank>("bca");
  const [provider, setProvider] = useState<"midtrans" | "xendit">("midtrans");
  const [scenario, setScenario] = useState<"pending" | "settled" | "expired" | "failed">("pending");
  const [simulationAmount, setSimulationAmount] = useState("100000");
  const [simulation, setSimulation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void api("").then(async a => {
      const history = a.enabled ? await api("/payments") : [];
      if (active) { setAvailable(a); setPayments(history); }
    }).catch(e => { if (active) setError(toERPUserMessage(e, "Status pembayaran belum dapat dimuat.")); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!available) return;
    if (available.providers[provider]?.enabled) return;
    const next = available.providers.midtrans.enabled ? "midtrans" : available.providers.xendit.enabled ? "xendit" : provider;
    if (next !== provider) {
      setProvider(next);
      setBank(next === "xendit" ? "bsi" : "bca");
    }
  }, [available, provider]);
  async function transact(path: string, body: unknown) {
    setBusy(true); setError("");
    try {
      const payment: Payment = await api(path, body);
      setPayments(old => [payment, ...old.filter(p => p.id !== payment.id)]);
    } catch (e) { setError(toERPUserMessage(e, "Pembayaran belum dapat diproses.")); }
    finally { setBusy(false); }
  }
  const eligible = bills.filter(b => b.status === "unpaid" && b.paidAmount === 0 && Number.isSafeInteger(b.amount) && b.amount > 0);
  const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900";
  return <div className="space-y-5 p-5">
    <section className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <h3 className="font-semibold">Simulasi Virtual Account</h3>
      <p className="text-sm text-slate-500">Simulasi tidak membuat tagihan, nomor bank, atau jurnal.</p>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Bank simulasi" className={field} value={bank} onChange={e => { if (isVaBank(e.target.value)) setBank(e.target.value); }}>
          {VA_BANKS.map(b => <option key={b} value={b}>{b.toUpperCase()}</option>)}
        </select>
        <select aria-label="Skenario simulasi" className={field} value={scenario} onChange={e => setScenario(e.target.value as typeof scenario)}>
          {(["pending","settled","expired","failed"] as const).map(s => <option key={s} value={s}>{states[s]}</option>)}
        </select>
        <input aria-label="Nominal simulasi" type="number" min="1" step="1" className={field} value={simulationAmount} onChange={e => setSimulationAmount(e.target.value)} />
        <button className={field} onClick={() => {
          try {
            const result = simulateVirtualAccount(bank, Number(simulationAmount), scenario);
            const final = applySimulatedGatewayEvent("pending", result.state);
            setSimulation(`${result.bank.toUpperCase()} · Rp${result.amount.toLocaleString("id-ID")} · ${states[final]} · Simulasi`);
          } catch { setSimulation("Nominal simulasi tidak valid."); }
        }}>Jalankan simulasi</button>
      </div>
      {simulation && <p role="status" className="text-sm">{simulation}</p>}
    </section>
    <section className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <h3 className="font-semibold">Pembayaran {provider === "xendit" ? "Xendit · Virtual Account BSI" : "Midtrans"}</h3>
      {available && !available.enabled && <p className="text-sm text-slate-500">Gateway belum dikonfigurasi pada server.</p>}
      {available?.enabled && available.providers[provider]?.enabled && <>
        <p className="text-sm text-slate-500">{available.providers[provider].environment === "sandbox" ? "Sandbox · tidak memposting pelunasan." : "Produksi · pelunasan terverifikasi dicatat ke buku keuangan."}</p>
        <div className="flex flex-wrap gap-2">
          {available.providers.midtrans.enabled && available.providers.xendit.enabled && <select aria-label="Penyedia pembayaran" className={field} value={provider}
            onChange={e => { const next = e.target.value === "xendit" ? "xendit" : "midtrans"; setProvider(next); setBank(next === "xendit" ? "bsi" : "bca"); }}>
            <option value="midtrans">Midtrans</option><option value="xendit">Xendit · BSI</option>
          </select>}
          <select aria-label="Tagihan" className={field} value={bill} onChange={e => setBill(e.target.value)}>
            <option value="">Pilih tagihan</option>
            {eligible.map(b => <option key={b.id} value={b.id}>{b.santriName} · {b.type} · Rp{b.amount.toLocaleString("id-ID")}</option>)}
          </select>
          <select aria-label="Bank pembayaran" className={field} value={bank} onChange={e => { if (isVaBank(e.target.value)) setBank(e.target.value); }}>
            {(provider === "xendit" ? XENDIT_VA_BANKS : MIDTRANS_VA_BANKS).map(b => <option key={b} value={b}>{b.toUpperCase()}</option>)}
          </select>
          <button className={field} disabled={!bill || busy || locked} onClick={() => void transact("/payments", { billId: bill, bank, provider })}>Buat Virtual Account</button>
        </div>
        {payments.map(p => <div key={p.id} className="flex flex-wrap items-center gap-3 border-t border-slate-200 py-2 text-sm dark:border-slate-700">
          <div><span>{p.provider === "xendit" ? "Xendit · " : "Midtrans · "}{p.bank.toUpperCase()} · {p.virtualAccount || p.orderId} · {states[p.state] || "Perlu ditinjau"}</span>
            {p.lastCheckedAt && <p className="text-xs text-slate-500">Pemeriksaan terakhir {new Date(p.lastCheckedAt).toLocaleString("id-ID")}</p>}
            {!!p.checkFailures && <p className="text-xs text-amber-700 dark:text-amber-300">Pemeriksaan otomatis belum berhasil. Sistem akan mencoba kembali.</p>}
          </div>
          <button className={field} disabled={busy} onClick={() => void transact("/status", { orderId: p.orderId })}>Periksa status</button>
        </div>)}
      </>}
    </section>
    {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
  </div>;
}
