import { ERPSectionNavigation, groupERPSections } from "../components/ERPSectionNavigation";
import { toERPUserMessage } from "../utils/userMessages";
import { ZakatMalEstimator } from "../components/ZakatMalEstimator";
import { ZakatFitrahEstimator } from "../components/ZakatFitrahEstimator";
import { DonationReceiptReport } from "../components/DonationReceiptReport";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { jsPDF } from "jspdf";
import { CalendarDays, CircleDollarSign, FileText, HeartHandshake, Loader2, Plus, RefreshCw, ShieldCheck, Users, Vault, X } from "lucide-react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";

import { pendingMutationIds } from "../utils/pendingMutationId";
import { isRolePermissionAllowed, type UserRole } from "../rbac";

type Campaign = { id: string; title: string; type: string; description: string; target: number; current: number; end_date: string | null; status: string };
type Donor = { id: string; name: string; type: string; email: string | null; phone: string | null; notes: string; status: string; lifetime: number; lastDonation: string | null; count: number };
type Donation = { id: string; donor_id: string | null; campaign_id: string | null; donorName: string; campaignTitle: string; amount: number; amountExact?: string | null; fund_type: string; method: string; received_at: string; receipt_number: string; status: string; void_reason: string | null };
type WaqfAsset = { id: string; asset_code: string; name: string; type: string; location: string; value: number; condition: string; wakif: string; date: string | null; status: string; notes: string };
type Snapshot = { campaigns: Campaign[]; donors: Donor[]; donations: Donation[]; waqfAssets: WaqfAsset[]; summary: { activeCampaigns: number; totalConfirmed: number; donationCount: number; donorCount: number; recurringDonorCount: number; waqfAssetCount: number; waqfAssetValue: number; monthly: { month: string; total: number }[] } };
type Tab = "overview" | "campaigns" | "donors" | "transactions" | "waqf";

const FUND_TYPES: Record<string, string> = { zakat: "Zakat", infaq: "Infak", sadaqah: "Sedekah", waqf: "Wakaf", education: "Pendidikan", infrastructure: "Infrastruktur", other: "Lainnya" };
const DONOR_TYPES: Record<string, string> = { alumni: "Alumni", parent: "Wali santri", corporate: "Perusahaan", community: "Masyarakat", other: "Lainnya" };
const ASSET_TYPES: Record<string, string> = { land: "Tanah", building: "Bangunan", vehicle: "Kendaraan", productive: "Aset produktif", cash: "Wakaf uang", other: "Lainnya" };
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(value) || 0);
const dateLabel = (value?: string | null) => value ? new Date(value).toLocaleDateString("id-ID", { dateStyle: "medium" }) : "—";
const localDateTimeInput = () => { const date = new Date(); const pad = (value: number) => String(value).padStart(2, "0"); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`; };
const BUTTON = "inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50";
const OUTLINE = "inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5";
const INPUT = "mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-white/10 dark:bg-slate-950 dark:text-slate-100";

async function donationRequest(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`); headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Layanan Donasi & Wakaf belum dapat memproses permintaan.");
  return payload;
}

const emptySnapshot: Snapshot = { campaigns: [], donors: [], donations: [], waqfAssets: [], summary: { activeCampaigns: 0, totalConfirmed: 0, donationCount: 0, donorCount: 0, recurringDonorCount: 0, waqfAssetCount: 0, waqfAssetValue: 0, monthly: [] } };

export function SupabaseDonationManager() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("overview");
  const [snapshot, setSnapshot] = useState<Snapshot>(emptySnapshot);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [campaignFormOpen, setCampaignFormOpen] = useState(false);
  const [donorFormOpen, setDonorFormOpen] = useState(false);
  const [assetFormOpen, setAssetFormOpen] = useState(false);
  const [donationFormOpen, setDonationFormOpen] = useState(false);
  const [campaignEdit, setCampaignEdit] = useState<Campaign | null>(null);
  const [donorEdit, setDonorEdit] = useState<Donor | null>(null);
  const [assetEdit, setAssetEdit] = useState<WaqfAsset | null>(null);
  const [campaignForm, setCampaignForm] = useState({ title: "", fundType: "infaq", description: "", targetAmount: "", endDate: "", status: "active" });
  const [donorForm, setDonorForm] = useState({ fullName: "", donorType: "community", email: "", phone: "", notes: "", status: "active" });
  const [assetForm, setAssetForm] = useState({ assetCode: "AUTO", name: "", assetType: "land", location: "", estimatedValue: "", conditionLabel: "", wakifName: "", acquiredOn: "", status: "active", notes: "" });
  const [donationForm, setDonationForm] = useState({ donorId: "", donorName: "", campaignId: "", amount: "", fundType: "infaq", paymentMethod: "bank_transfer", receivedAt: localDateTimeInput(), referenceNote: "" });
  const role = (user?.role || "Public") as UserRole;
  const can = (permissionId: string) => isRolePermissionAllowed(role, permissionId, user?.modulePermissions);

  const refresh = useCallback(async () => {
    const result = await donationRequest("/api/donation/snapshot");
    setSnapshot({ ...emptySnapshot, ...result });
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    donationRequest("/api/donation/snapshot").then((data) => { if (active) setSnapshot({ ...emptySnapshot, ...data }); })
      .catch((cause: any) => { if (active) setError(toERPUserMessage(cause, "Data donasi belum dapat dimuat.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh, user?.tenantId, user?.uid]);

  const runWrite = async (path: string, payload: Record<string, unknown>, success: string) => {
    setSaving(true); setError(""); setNotice("");
    const { clientRequestId: _callerRequestId, ...mutationPayload } = payload;
    let lease: Awaited<ReturnType<typeof pendingMutationIds.acquire>> | null = null;
    try {
      lease = await pendingMutationIds.acquire(`donation:${path}`, {
        tenantId: user?.tenantId || "",
        actorId: user?.uid || "",
        payload: mutationPayload,
      });
      const result = await donationRequest(path, {
        method: path.includes("/void") ? "PATCH" : "POST",
        body: JSON.stringify({ ...mutationPayload, clientRequestId: lease.requestId }),
      });
      lease.clear();
      setNotice(success);
      try {
        await refresh();
      } catch {
        setNotice(`${success} Transaksi tersimpan, tetapi daftar belum berhasil dimuat ulang. Klik Muat ulang.`);
      }
      return result;
    } catch (cause: any) {
      setError(toERPUserMessage(cause, "Perubahan belum dapat disimpan."));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const monthlyChart = useMemo(() => snapshot.summary.monthly.map((item) => ({ ...item, label: new Date(`${item.month}-01T00:00:00`).toLocaleDateString("id-ID", { month: "short", year: "2-digit" }) })), [snapshot.summary.monthly]);

  const openCampaign = (campaign?: Campaign) => {
    setCampaignEdit(campaign || null);
    setCampaignForm(campaign ? { title: campaign.title, fundType: campaign.type, description: campaign.description || "", targetAmount: String(campaign.target), endDate: campaign.end_date || "", status: campaign.status } : { title: "", fundType: "infaq", description: "", targetAmount: "", endDate: "", status: "active" });
    setCampaignFormOpen(true);
  };
  const saveCampaign = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = await runWrite("/api/donation/campaigns", { ...campaignForm, action: campaignEdit ? "update" : "create", id: campaignEdit?.id, targetAmount: Number(campaignForm.targetAmount), endDate: campaignForm.endDate || null, clientRequestId: crypto.randomUUID() }, "Kampanye berhasil disimpan.");
    if (result) setCampaignFormOpen(false);
  };
  const openDonor = (donor?: Donor) => {
    setDonorEdit(donor || null);
    setDonorForm(donor ? { fullName: donor.name, donorType: donor.type, email: donor.email || "", phone: donor.phone || "", notes: donor.notes || "", status: donor.status } : { fullName: "", donorType: "community", email: "", phone: "", notes: "", status: "active" });
    setDonorFormOpen(true);
  };
  const saveDonor = async (event: React.FormEvent) => {
    event.preventDefault();
    const donorPayload: Record<string, unknown> = { fullName: donorForm.fullName, donorType: donorForm.donorType, status: donorForm.status, action: donorEdit ? "update" : "create", id: donorEdit?.id, clientRequestId: crypto.randomUUID() };
    if (can("donation.field.donor-contact")) Object.assign(donorPayload, { email: donorForm.email || null, phone: donorForm.phone || null, notes: donorForm.notes });
    const result = await runWrite("/api/donation/donors", donorPayload, "Profil donatur berhasil disimpan.");
    if (result) setDonorFormOpen(false);
  };
  const openAsset = (asset?: WaqfAsset) => {
    setAssetEdit(asset || null);
    setAssetForm(asset ? { assetCode: asset.asset_code, name: asset.name, assetType: asset.type, location: asset.location, estimatedValue: String(asset.value), conditionLabel: asset.condition, wakifName: asset.wakif, acquiredOn: asset.date || "", status: asset.status, notes: asset.notes || "" } : { assetCode: "AUTO", name: "", assetType: "land", location: "", estimatedValue: "", conditionLabel: "", wakifName: "", acquiredOn: "", status: "active", notes: "" });
    setAssetFormOpen(true);
  };
  const saveAsset = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = await runWrite("/api/donation/waqf-assets", { ...assetForm, action: assetEdit ? "update" : "create", id: assetEdit?.id, estimatedValue: Number(assetForm.estimatedValue), acquiredOn: assetForm.acquiredOn || null, clientRequestId: crypto.randomUUID() }, "Aset wakaf berhasil disimpan.");
    if (result) setAssetFormOpen(false);
  };
  const saveDonation = async (event: React.FormEvent) => {
    event.preventDefault();
    const donor = snapshot.donors.find((item) => item.id === donationForm.donorId);
    const campaign = snapshot.campaigns.find((item) => item.id === donationForm.campaignId);
    const donationPayload: Record<string, unknown> = { campaignId: campaign?.id || null, amount: Number(donationForm.amount), fundType: donationForm.fundType, paymentMethod: donationForm.paymentMethod, receivedAt: new Date(donationForm.receivedAt).toISOString(), clientRequestId: crypto.randomUUID() };
    if (can("donation.field.donor-identities")) Object.assign(donationPayload, { donorId: donor?.id || null, donorName: donor?.name || donationForm.donorName }); else donationPayload.donorName = "Donatur anonim";
    if (can("donation.field.transaction-notes") && donationForm.referenceNote.trim()) donationPayload.referenceNote = donationForm.referenceNote;
    const result = await runWrite("/api/donation/transactions", donationPayload, "Transaksi dicatat dan nomor kwitansi dibuat.");
    if (result) {
      const pdf = new jsPDF();
      pdf.setFontSize(20); pdf.setTextColor(5, 150, 105); pdf.text("BUKTI PENERIMAAN DONASI", 105, 24, { align: "center" });
      pdf.setFontSize(11); pdf.setTextColor(40); pdf.text(`No. Kwitansi: ${result.receiptNumber}`, 20, 48); pdf.text(`Tanggal: ${new Date(donationForm.receivedAt).toLocaleString("id-ID")}`, 20, 58);
      pdf.text(`Diterima dari: ${can("donation.field.donor-identities") ? (donor?.name || donationForm.donorName) : "Donatur anonim"}`, 20, 76); pdf.text(`Program: ${campaign?.title || "Dana umum"}`, 20, 88); pdf.text(`Jenis dana: ${FUND_TYPES[donationForm.fundType] || "Lainnya"}`, 20, 100); pdf.text(`Metode: ${donationForm.paymentMethod.replaceAll("_", " ")}`, 20, 112);
      pdf.setFontSize(16); pdf.setTextColor(5, 150, 105); pdf.text(money(Number(donationForm.amount)), 20, 132); pdf.setFontSize(9); pdf.setTextColor(110); pdf.text("Dicetak dari ERP4 Pesantren. Catatan ini merupakan bukti pencatatan penerimaan.", 20, 155);
      pdf.save(`${result.receiptNumber}.pdf`);
      setDonationFormOpen(false); setDonationForm({ donorId: "", donorName: "", campaignId: "", amount: "", fundType: "infaq", paymentMethod: "bank_transfer", receivedAt: localDateTimeInput(), referenceNote: "" });
    }
  };
  const voidDonation = async (donation: Donation) => {
    const reason = window.prompt(`Alasan pembatalan kwitansi ${donation.receipt_number} (min. 5 karakter):`);
    if (!reason) return;
    await runWrite(`/api/donation/transactions/${donation.id}/void`, { reason, clientRequestId: crypto.randomUUID() }, "Transaksi ditandai batal. Kwitansi tetap tersimpan untuk audit.");
  };

  const prepareZakat = (amount: string, note: string) => {
    setDonationForm({ donorId: "", donorName: "", campaignId: "", amount, fundType: "zakat",
      paymentMethod: "bank_transfer", receivedAt: localDateTimeInput(),
      referenceNote: can("donation.field.transaction-notes") ? note : "" });
    setDonationFormOpen(true);
  };
  const allTabs: { id: Tab; label: string }[] = [{ id: "overview", label: "Ringkasan" }, { id: "campaigns", label: "Kampanye" }, { id: "donors", label: "Donatur" }, { id: "transactions", label: "Transaksi" }, { id: "waqf", label: "Aset Wakaf" }];
  const visibleTabs = allTabs.filter((item) => can("donation.tab." + item.id) && (item.id !== "donors" || can("donation.field.donor-identities")) && (item.id !== "waqf" || can("donation.field.waqf-details")));
  const activeTab = visibleTabs.some((item) => item.id === tab) ? tab : (visibleTabs[0]?.id || "overview");
  const summary = snapshot.summary;

  return <div className="mx-auto max-w-7xl space-y-6">
    <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 dark:border-white/10 md:flex-row md:items-center"><div><h1 className="flex items-center gap-3 text-2xl font-bold text-slate-900 dark:text-white"><HeartHandshake className="h-7 w-7 text-emerald-600" />ZIZWAF</h1><p className="mt-1 text-sm text-slate-500">Pencatatan kampanye, penerimaan, donatur, dan aset wakaf per pesantren.</p></div><div className="flex gap-2"><button type="button" className={OUTLINE} disabled={loading} onClick={() => { setLoading(true); setError(""); void refresh().catch((e: any) => setError(toERPUserMessage(e, "Data gagal dimuat."))).finally(() => setLoading(false)); }}><RefreshCw className="h-4 w-4" />Muat ulang</button>{can("donation.action.record-transactions") && <button type="button" className={BUTTON} onClick={() => setDonationFormOpen(true)}><Plus className="h-4 w-4" />Catat donasi</button>}</div></header>
    <ERPSectionNavigation label="Bagian modul Donasi dan Wakaf" items={groupERPSections(visibleTabs, { "Pengelolaan": ["campaigns", "donors", "waqf"], "Laporan": ["overview", "transactions"] })} value={activeTab} onChange={(id) => setTab(id as Tab)}>
    {activeTab === "transactions" && can("donation.action.export-report") && can("donation.field.donation-amounts") &&
      !loading && !error && <DonationReceiptReport receipts={snapshot.donations} timeZone={user?.tenantTimeZone} />}
    {activeTab === "overview" && can("donation.field.donation-amounts") && <ZakatMalEstimator
      onPrepare={can("donation.action.record-transactions") ? (amount) => prepareZakat(amount, "") : undefined} />}
    {activeTab === "overview" && can("donation.field.donation-amounts") && <ZakatFitrahEstimator
      onPrepare={can("donation.action.record-transactions") ? (amount) => prepareZakat(amount, "Zakat fitrah") : undefined} />}
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/20 dark:text-rose-200">{error}</div>}{notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-200">{notice}</div>}
    {loading ? <div role="status" className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-12 text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900"><Loader2 className="h-4 w-4 animate-spin" />Memuat data…</div> : <>
      {activeTab === "overview" && <div className="space-y-5"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[["Penerimaan terkonfirmasi", money(summary.totalConfirmed), CircleDollarSign], ["Kampanye aktif", summary.activeCampaigns, HeartHandshake], ["Donatur aktif", summary.donorCount, Users], ["Aset wakaf terdaftar", `${summary.waqfAssetCount} · ${money(summary.waqfAssetValue)}`, Vault]].map(([label, value, Icon]: any) => <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900"><div className="flex items-center justify-between"><span className="text-sm text-slate-500">{label}</span><Icon className="h-5 w-5 text-emerald-600" /></div><strong className="mt-3 block text-xl font-bold text-slate-900 dark:text-white">{value}</strong></article>)}</div><div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]"><section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><h2 className="font-semibold text-slate-900 dark:text-white">Penerimaan bulanan</h2><div className="mt-4 h-64">{monthlyChart.length ? <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 240, height: 256 }}><BarChart data={monthlyChart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="label" /><YAxis tickFormatter={(value) => `${Math.round(value / 1000000)} jt`} /><Tooltip formatter={(value: any) => money(Number(value))} /><Bar dataKey="total" name="Penerimaan" fill="#059669" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer> : <Empty>Belum ada transaksi donasi yang tercatat.</Empty>}</div></section><section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><div className="mb-4 flex items-center justify-between"><h2 className="font-semibold text-slate-900 dark:text-white">Kampanye berjalan</h2><button type="button" className="text-sm font-semibold text-emerald-700" onClick={() => setTab("campaigns")}>Lihat semua</button></div>{snapshot.campaigns.filter((item) => item.status === "active").slice(0, 4).map((campaign) => <div key={campaign.id} className="mb-4"><div className="flex justify-between gap-3 text-sm"><span className="font-medium text-slate-800 dark:text-slate-200">{campaign.title}</span><span className="shrink-0 text-slate-500">{Math.min(100, Math.round(campaign.target ? campaign.current / campaign.target * 100 : 0))}%</span></div><div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, campaign.target ? campaign.current / campaign.target * 100 : 0)}%` }} /></div><p className="mt-1 text-xs text-slate-500">{money(campaign.current)} dari {money(campaign.target)}</p></div>)}{!snapshot.campaigns.some((item) => item.status === "active") && <Empty>Belum ada kampanye aktif.</Empty>}</section></div><section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><div className="mb-3 flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-600" /><h2 className="font-semibold text-slate-900 dark:text-white">Catatan integritas</h2></div><p className="text-sm leading-6 text-slate-500">Ringkasan dihitung dari transaksi terkonfirmasi. Pembatalan tetap menyimpan nomor kuitansi dan alasan pada riwayat.</p></section></div>}
      {activeTab === "campaigns" && <section className="space-y-4"><div className="flex justify-end">{can("donation.action.manage-campaigns") && <button type="button" className={BUTTON} onClick={() => openCampaign()}><Plus className="h-4 w-4" />Kampanye baru</button>}</div>{snapshot.campaigns.length ? <div className="grid gap-3 md:grid-cols-2">{snapshot.campaigns.map((campaign) => <article key={campaign.id} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">{campaign.title}</h2><p className="mt-1 text-xs text-slate-500">{FUND_TYPES[campaign.type] || campaign.type} · berakhir {dateLabel(campaign.end_date)}</p></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold capitalize text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200">{campaign.status}</span></div><p className="mt-4 text-sm text-slate-500">{campaign.description || "Tanpa deskripsi"}</p><div className="mt-4 flex justify-between text-sm"><span className="font-semibold text-emerald-700">{money(campaign.current)}</span><span className="text-slate-500">Target {money(campaign.target)}</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, campaign.target ? campaign.current / campaign.target * 100 : 0)}%` }} /></div><button type="button" className={`${OUTLINE} mt-4`} onClick={() => openCampaign(campaign)}>Ubah kampanye</button></article>)}</div> : <EmptyBelum action="Buat kampanye" onAction={() => openCampaign()} />}</section>}
      {activeTab === "donors" && <section className="space-y-4"><div className="flex justify-end">{can("donation.action.manage-donors") && <button type="button" className={BUTTON} onClick={() => openDonor()}><Plus className="h-4 w-4" />Donatur baru</button>}</div>{snapshot.donors.length ? <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-white/5"><tr><th className="px-4 py-3">Nama</th><th className="px-4 py-3">Kategori</th><th className="px-4 py-3">Kontribusi terverifikasi</th><th className="px-4 py-3">Terakhir</th><th className="px-4 py-3">Status</th><th className="px-4 py-3" /></tr></thead><tbody>{snapshot.donors.map((donor) => <tr key={donor.id} className="border-t border-slate-100 dark:border-white/5"><td className="px-4 py-3"><div className="font-medium text-slate-900 dark:text-white">{donor.name}</div><div className="text-xs text-slate-500">{donor.email || donor.phone || "Kontak belum dicatat"}</div></td><td className="px-4 py-3">{DONOR_TYPES[donor.type] || donor.type}</td><td className="px-4 py-3">{money(donor.lifetime)} · {donor.count} transaksi</td><td className="px-4 py-3">{dateLabel(donor.lastDonation)}</td><td className="px-4 py-3 capitalize">{donor.status}</td><td className="px-4 py-3">{can("donation.action.manage-donors") && <button type="button" className="text-emerald-700 hover:underline" onClick={() => openDonor(donor)}>Ubah</button>}</td></tr>)}</tbody></table></div> : <EmptyBelum action="Tambah donatur" onAction={() => openDonor()} canAction={can("donation.action.manage-donors")} />}</section>}
      {activeTab === "transactions" && <section className="space-y-4"><div className="flex justify-end">{can("donation.action.record-transactions") && <button type="button" className={BUTTON} onClick={() => setDonationFormOpen(true)}><Plus className="h-4 w-4" />Catat penerimaan</button>}</div>{snapshot.donations.length ? <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-white/5"><tr><th className="px-4 py-3">Kwitansi</th><th className="px-4 py-3">Donatur / Program</th><th className="px-4 py-3">Tanggal</th><th className="px-4 py-3">Metode</th><th className="px-4 py-3">Jumlah</th><th className="px-4 py-3">Status</th><th className="px-4 py-3" /></tr></thead><tbody>{snapshot.donations.map((donation) => <tr key={donation.id} className="border-t border-slate-100 dark:border-white/5"><td className="px-4 py-3 font-mono text-xs">{donation.receipt_number}</td><td className="px-4 py-3"><div className="font-medium text-slate-900 dark:text-white">{donation.donorName}</div><div className="text-xs text-slate-500">{donation.campaignTitle} · {FUND_TYPES[donation.fund_type] || donation.fund_type}</div></td><td className="px-4 py-3">{dateLabel(donation.received_at)}</td><td className="px-4 py-3 capitalize">{donation.method.replaceAll("_", " ")}</td><td className="px-4 py-3 font-semibold">{can("donation.field.donation-amounts") ? money(donation.amount) : "—"}</td><td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs ${donation.status === "confirmed" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200" : "bg-rose-50 text-rose-800 dark:bg-rose-400/10 dark:text-rose-200"}`}>{donation.status === "confirmed" ? "Terkonfirmasi" : "Dibatalkan"}</span>{donation.void_reason && <p className="mt-1 max-w-48 text-xs text-slate-500">{donation.void_reason}</p>}</td><td className="px-4 py-3">{donation.status === "confirmed" && can("donation.action.void-transactions") && <button type="button" className="text-rose-700 hover:underline" disabled={saving} onClick={() => voidDonation(donation)}>Batalkan</button>}</td></tr>)}</tbody></table></div> : <EmptyBelum action="Catat donasi" onAction={() => setDonationFormOpen(true)} canAction={can("donation.action.record-transactions")} />}</section>}
      {activeTab === "waqf" && <section className="space-y-4"><div className="flex justify-end">{can("donation.action.manage-waqf-assets") && <button type="button" className={BUTTON} onClick={() => openAsset()}><Plus className="h-4 w-4" />Aset wakaf</button>}</div>{snapshot.waqfAssets.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{snapshot.waqfAssets.map((asset) => <article key={asset.id} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><div className="flex justify-between gap-3"><div><p className="font-mono text-xs text-slate-500">{asset.asset_code}</p><h2 className="mt-1 font-semibold text-slate-900 dark:text-white">{asset.name}</h2></div><span className="h-fit rounded-full bg-slate-100 px-2 py-1 text-xs capitalize text-slate-600 dark:bg-white/5 dark:text-slate-300">{asset.status}</span></div><p className="mt-2 text-sm text-slate-500">{ASSET_TYPES[asset.type] || asset.type} · {asset.location || "Lokasi belum dicatat"}</p><p className="mt-3 text-lg font-bold text-emerald-700">{money(asset.value)}</p><p className="mt-1 text-xs text-slate-500">Wakif: {asset.wakif || "Tidak dicatat"} · {asset.condition || "Kondisi belum dicatat"}</p><button type="button" className={`${OUTLINE} mt-4`} onClick={() => openAsset(asset)}>Ubah data</button></article>)}</div> : <EmptyBelum action="Daftarkan aset" onAction={() => openAsset()} canAction={can("donation.action.manage-waqf-assets")} />}</section>}
    </>}

    {campaignFormOpen && can("donation.action.manage-campaigns") && <Modal title={campaignEdit ? "Ubah kampanye" : "Kampanye baru"} onClose={() => setCampaignFormOpen(false)}><form onSubmit={(event) => void saveCampaign(event)} className="space-y-4"><Field label="Nama kampanye"><input required maxLength={180} value={campaignForm.title} onChange={(e) => setCampaignForm({ ...campaignForm, title: e.target.value })} className={INPUT} /></Field><Field label="Jenis dana"><select value={campaignForm.fundType} onChange={(e) => setCampaignForm({ ...campaignForm, fundType: e.target.value })} className={INPUT}>{Object.entries(FUND_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field><Field label="Target dana (Rp)"><input required type="number" min="0" step="1000" value={campaignForm.targetAmount} onChange={(e) => setCampaignForm({ ...campaignForm, targetAmount: e.target.value })} className={INPUT} /></Field><Field label="Batas waktu (opsional)"><input type="date" value={campaignForm.endDate} onChange={(e) => setCampaignForm({ ...campaignForm, endDate: e.target.value })} className={INPUT} /></Field><Field label="Status"><select value={campaignForm.status} onChange={(e) => setCampaignForm({ ...campaignForm, status: e.target.value })} className={INPUT}>{["active", "paused", "completed", "archived"].map((status) => <option key={status} value={status}>{status}</option>)}</select></Field><Field label="Deskripsi"><textarea maxLength={2000} value={campaignForm.description} onChange={(e) => setCampaignForm({ ...campaignForm, description: e.target.value })} className={INPUT} /></Field><FormActions saving={saving} onCancel={() => setCampaignFormOpen(false)} /></form></Modal>}
    {donorFormOpen && can("donation.action.manage-donors") && <Modal title={donorEdit ? "Ubah donatur" : "Donatur baru"} onClose={() => setDonorFormOpen(false)}><form onSubmit={(event) => void saveDonor(event)} className="space-y-4"><Field label="Nama"><input required maxLength={180} value={donorForm.fullName} onChange={(e) => setDonorForm({ ...donorForm, fullName: e.target.value })} className={INPUT} /></Field><Field label="Kategori"><select value={donorForm.donorType} onChange={(e) => setDonorForm({ ...donorForm, donorType: e.target.value })} className={INPUT}>{Object.entries(DONOR_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>{can("donation.field.donor-contact") && <> <Field label="Email (opsional)"><input type="email" maxLength={254} value={donorForm.email} onChange={(e) => setDonorForm({ ...donorForm, email: e.target.value })} className={INPUT} /></Field><Field label="Telepon (opsional)"><input type="tel" maxLength={40} value={donorForm.phone} onChange={(e) => setDonorForm({ ...donorForm, phone: e.target.value })} className={INPUT} /></Field></>}<Field label="Status"><select value={donorForm.status} onChange={(e) => setDonorForm({ ...donorForm, status: e.target.value })} className={INPUT}><option value="active">Aktif</option><option value="archived">Arsip</option></select></Field>{can("donation.field.donor-contact") && <Field label="Catatan"><textarea maxLength={1000} value={donorForm.notes} onChange={(e) => setDonorForm({ ...donorForm, notes: e.target.value })} className={INPUT} /></Field>}<FormActions saving={saving} onCancel={() => setDonorFormOpen(false)} /></form></Modal>}
    {assetFormOpen && can("donation.action.manage-waqf-assets") && <Modal title={assetEdit ? "Ubah aset wakaf" : "Aset wakaf baru"} onClose={() => setAssetFormOpen(false)}><form onSubmit={(event) => void saveAsset(event)} className="space-y-4">{assetEdit ? <Field label="Kode aset"><input readOnly maxLength={50} value={assetForm.assetCode} className={INPUT + " opacity-75"} /></Field> : <div role="note" className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-800 dark:border-sky-400/20 dark:bg-sky-400/5 dark:text-sky-200">Kode aset wakaf dibuat otomatis saat disimpan mengikuti Naming Series pesantren.</div>}<Field label="Nama aset"><input required maxLength={180} value={assetForm.name} onChange={(e) => setAssetForm({ ...assetForm, name: e.target.value })} className={INPUT} /></Field><Field label="Jenis"><select value={assetForm.assetType} onChange={(e) => setAssetForm({ ...assetForm, assetType: e.target.value })} className={INPUT}>{Object.entries(ASSET_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field><Field label="Lokasi"><input maxLength={240} value={assetForm.location} onChange={(e) => setAssetForm({ ...assetForm, location: e.target.value })} className={INPUT} /></Field><Field label="Estimasi nilai (Rp)"><input required type="number" min="0" step="1000" value={assetForm.estimatedValue} onChange={(e) => setAssetForm({ ...assetForm, estimatedValue: e.target.value })} className={INPUT} /></Field><Field label="Tanggal perolehan"><input type="date" value={assetForm.acquiredOn} onChange={(e) => setAssetForm({ ...assetForm, acquiredOn: e.target.value })} className={INPUT} /></Field><Field label="Wakif"><input maxLength={180} value={assetForm.wakifName} onChange={(e) => setAssetForm({ ...assetForm, wakifName: e.target.value })} className={INPUT} /></Field><Field label="Kondisi"><input maxLength={120} value={assetForm.conditionLabel} onChange={(e) => setAssetForm({ ...assetForm, conditionLabel: e.target.value })} className={INPUT} /></Field><Field label="Status"><select value={assetForm.status} onChange={(e) => setAssetForm({ ...assetForm, status: e.target.value })} className={INPUT}>{["active", "maintenance", "disposed"].map((status) => <option key={status} value={status}>{status}</option>)}</select></Field><Field label="Catatan"><textarea maxLength={1000} value={assetForm.notes} onChange={(e) => setAssetForm({ ...assetForm, notes: e.target.value })} className={INPUT} /></Field><FormActions saving={saving} onCancel={() => setAssetFormOpen(false)} /></form></Modal>}
    {donationFormOpen && can("donation.action.record-transactions") && <Modal title="Catat penerimaan donasi" onClose={() => setDonationFormOpen(false)}><form onSubmit={(event) => void saveDonation(event)} className="space-y-4">{can("donation.field.donor-identities") && <> <Field label="Donatur tersimpan (opsional)"><select value={donationForm.donorId} onChange={(e) => { const donor = snapshot.donors.find((item) => item.id === e.target.value); setDonationForm({ ...donationForm, donorId: e.target.value, donorName: donor?.name || "" }); }} className={INPUT}><option value="">Donatur baru / anonim</option>{snapshot.donors.filter((item) => item.status === "active").map((donor) => <option key={donor.id} value={donor.id}>{donor.name}</option>)}</select></Field>{!donationForm.donorId && <Field label="Nama pada kwitansi"><input required maxLength={180} value={donationForm.donorName} onChange={(e) => setDonationForm({ ...donationForm, donorName: e.target.value })} className={INPUT} /></Field>}</>}{!can("donation.field.donor-identities") && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500 dark:bg-white/5">Donatur dicatat sebagai anonim.</p>}<Field label="Jumlah (Rp)"><input required type="number" min="1" step="1000" value={donationForm.amount} onChange={(e) => setDonationForm({ ...donationForm, amount: e.target.value })} className={INPUT} /></Field><Field label="Kampanye (opsional)"><select value={donationForm.campaignId} onChange={(e) => { const campaign = snapshot.campaigns.find((item) => item.id === e.target.value); setDonationForm({ ...donationForm, campaignId: e.target.value, fundType: campaign?.type || donationForm.fundType }); }} className={INPUT}><option value="">Dana umum</option>{snapshot.campaigns.filter((item) => item.status === "active").map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.title}</option>)}</select></Field><Field label="Jenis dana"><select value={donationForm.fundType} onChange={(e) => setDonationForm({ ...donationForm, fundType: e.target.value })} className={INPUT}>{Object.entries(FUND_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field><Field label="Metode pembayaran"><select value={donationForm.paymentMethod} onChange={(e) => setDonationForm({ ...donationForm, paymentMethod: e.target.value })} className={INPUT}><option value="bank_transfer">Transfer bank</option><option value="cash">Tunai</option><option value="qris">QRIS</option><option value="e_wallet">Dompet digital</option><option value="other">Lainnya</option></select></Field><Field label="Waktu diterima"><input required type="datetime-local" value={donationForm.receivedAt} onChange={(e) => setDonationForm({ ...donationForm, receivedAt: e.target.value })} className={INPUT} /></Field><Field label="Referensi / catatan"><input maxLength={500} value={donationForm.referenceNote} onChange={(e) => setDonationForm({ ...donationForm, referenceNote: e.target.value })} className={INPUT} /></Field><FormActions saving={saving} onCancel={() => setDonationFormOpen(false)} submitLabel="Simpan & unduh kwitansi" icon={<FileText className="h-4 w-4" />} /></form></Modal>}
      </ERPSectionNavigation>
  </div>;
}

function Empty({ children }: { children: React.ReactNode }) { return <div className="flex h-full min-h-36 items-center justify-center rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-white/15">{children}</div>; }
function EmptyBelum({ action, onAction, canAction = true }: { action: string; onAction: () => void; canAction?: boolean }) { return <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-white/15 dark:bg-slate-900"><Vault className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-3 font-medium text-slate-800 dark:text-slate-200">Belum ada data tersimpan</p><p className="mt-1 text-sm text-slate-500"></p>{canAction && <button type="button" className={`${BUTTON} mt-4`} onClick={onAction}><Plus className="h-4 w-4" />{action}</button>}</div>; }
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) { return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><section role="dialog" aria-modal="true" aria-label={title} className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-slate-900"><header className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"><h2 className="font-semibold text-slate-900 dark:text-white">{title}</h2><button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"><X className="h-5 w-5" /></button></header><div className="p-5">{children}</div></section></div>; }
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">{label}{children}</label>; }
function FormActions({ saving, onCancel, submitLabel = "Simpan", icon }: { saving: boolean; onCancel: () => void; submitLabel?: string; icon?: React.ReactNode }) { return <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-white/10"><button type="button" className={OUTLINE} onClick={onCancel}>Batal</button><button type="submit" className={BUTTON} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : icon || <CalendarDays className="h-4 w-4" />}{saving ? "Menyimpan…" : submitLabel}</button></div>; }
