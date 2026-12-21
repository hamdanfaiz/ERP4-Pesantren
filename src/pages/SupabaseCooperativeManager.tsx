import { toERPUserMessage } from "../utils/userMessages";
import { legacyArchiveImportEnabled } from "../runtimeBackend";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, BarChart3, Check, Loader2, Package, Plus, RefreshCw, ShoppingCart, Truck, Users, Wallet, X } from "lucide-react";
import { getAccessToken } from "../authSession";
import { useAuth } from "../contexts/AuthContext";
import { DEFAULT_TENANT_TIME_ZONE } from "../utils/businessDate";
import { pendingMutationIds } from "../utils/pendingMutationId";
import { ERPLoadingSkeleton } from "../components/ERPDesignSystem";
import { ERPSectionNavigation, groupERPSections } from "../components/ERPSectionNavigation";
import { SupabaseModuleReferenceSettings } from "../components/SupabaseReferenceCatalogManager";
import { isModuleAccessible, isRolePermissionAllowed, type UserRole } from "../rbac";
import { PrintableCardsDialog } from "../components/PrintableCardsDialog";
import { parseWalletCardReference } from "../lib/printableCard";
type CooperativeStaffRow = { uid: string; name: string; email: string; role: string; status: string; hasCooperativeAccess: boolean };

type Product = { id: string; sku: string; name: string; category: string; stock: number; costPrice: number | null; price: number | null; reorderPoint: number | null; expiryDate: string | null; status: string };
type WalletAccount = { id: string; studentId: string; student: string; nis: string; grade: string; balance: number | null; limit: number | null; status: "Active" | "Blocked" | "Restricted" };
type Supplier = { id: string; name: string; category: string; contact: string; pic: string; status: string };
type Sale = { id: string; walletId: string; studentId: string; studentName: string; grade: string; date: string; businessDate: string; total: number | null; status: string; items: Array<{ id: string; name: string; quantity: number; price: number | null; costPrice: number | null; lineTotal: number | null }> };
type ReferenceChoice = { id: string; code: string; name: string; description: string };
type ParentMonitorRow = { guardianId: string; guardianName: string; guardianStatus: string; relationship: string; hasLinkedAccount: boolean; studentId: string; studentName: string; nis: string; grade: string; studentStatus: string; walletId: string | null; balance: number | null; dailyLimit: number | null; walletStatus: string; recentSaleCount: number | null; recentSaleTotal: number | null; lastSaleAt: string | null };
type Snapshot = { timeZone: string; businessDate: string; products: Product[]; suppliers: Supplier[]; productCategories: ReferenceChoice[]; supplierCategories: ReferenceChoice[]; wallets: WalletAccount[]; sales: Sale[]; walletLedger: Array<{ id: string; walletId: string; studentId: string; type: string; amount: number | null; balanceAfter: number | null; reference: string; createdAt: string }>; parentMonitoring: ParentMonitorRow[]; analytics?: { transactionCount: number; transactionValue: number | null; salesToday: number } | null };
type CartLine = { productId: string; quantity: number };
type ProductDraft = { id?: string; sku: string; name: string; categoryReferenceId: string; costPrice: string; price: string; stock: string; reorderPoint: string; expiryDate: string };
type SupplierDraft = { id?: string; name: string; categoryReferenceId: string; contact: string; pic: string };

type LegacyFinancialPreview = {
  snapshotFingerprint: string;
  applyEnabled: boolean;
  canApply: boolean;
  attestCompleteHistory: boolean;
  issueCount: number;
  blockingCount: number;
  counts: { sourceWallets: number; sourceTransactions: number; sourceItems: number; mappedWallets: number; mappedProducts: number; readyWallets: number; readyTransactions: number; invalid: number };
  issues: Array<{ code: string; recordRef: string; severity: string }>;
  warnings: Array<{ code: string; count: number }>;
  wallets: Array<{ sourceRef: string; studentLabel: string; closingBalance: number; salesTotal: number; targetWalletId: string | null; targetStudentLabel?: string | null; targetStudentNis?: string; openingBalance: number | null; expectedClosingBalance: number | null }>;
  transactions: Array<{ sourceRef: string; status: string; createdAt: string | null; total: number | null; items: Array<{ itemRef: string; name: string; unitPrice: number; quantity: number; lineTotal: number; productId: string | null; skuSnapshot: string }> }>;
  targetWalletOptions: Array<{ walletId: string; student: string; nis: string; grade: string; balance: number; status: string }>;
  targetProductOptions: Array<{ id: string; sku: string; name: string; status: string }>;
};

type LegacyFinancialMappings = {
  wallets: Record<string, { targetWalletId?: string; openingBalance?: number }>;
  products: Record<string, string>;
  confirmCompleteHistory: boolean;
};

const EMPTY: Snapshot = { timeZone: DEFAULT_TENANT_TIME_ZONE, businessDate: "", products: [], suppliers: [], productCategories: [], supplierCategories: [], wallets: [], sales: [], walletLedger: [], parentMonitoring: [] };
const COOPERATIVE_TABS = [
  { id: "pos", permission: "cooperative.tab.pos", label: "Kasir (POS)", icon: ShoppingCart },
  { id: "inventory", permission: "cooperative.tab.inventory", label: "Inventaris", icon: Package },
  { id: "suppliers", permission: "cooperative.tab.suppliers", label: "Pemasok", icon: Truck },
  { id: "analytics", permission: "cooperative.tab.analytics", label: "Analitik", icon: BarChart3 },
  { id: "wallets", permission: "cooperative.tab.wallets", label: "Dompet Santri", icon: Wallet },
  { id: "parent-monitoring", permission: "cooperative.tab.parent-monitoring", label: "Pantauan Wali", icon: Wallet },
  { id: "staff", permission: "cooperative.tab.staff", label: "Petugas", icon: Users },
  { id: "transactions", permission: "cooperative.tab.transactions", label: "Riwayat Transaksi", icon: BarChart3 },
] as const;
const inputClass = "mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white";
const primaryClass = "inline-flex items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50";
const outlineClass = "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800";
const money = (value: number) => `Rp ${Number(value || 0).toLocaleString("id-ID")}`;
const moneyOrRestricted = (value: number | null | undefined) => value == null ? "—" : money(value);
function cooperativeFinancialIssueLabel(code: string): string {
  const labels: Record<string, string> = {
    record_limit_exceeded: "Jumlah arsip melebihi batas pemeriksaan.",
    invalid_or_duplicate_source_wallet: "Data dompet arsip tidak valid atau terduplikasi.",
    ambiguous_source_wallet_reference: "Referensi dompet pada arsip tidak dapat dipastikan.",
    invalid_or_duplicate_source_transaction: "Data transaksi arsip tidak valid atau terduplikasi.",
    transaction_wallet_reference_unresolved: "Dompet transaksi tidak cocok dengan dompet arsip.",
    unsupported_transaction_status: "Status transaksi bukan transaksi berhasil.",
    invalid_transaction_total: "Nilai total transaksi tidak valid.",
    invalid_transaction_date: "Tanggal transaksi tidak valid atau zona waktunya tidak jelas.",
    invalid_transaction_items: "Jumlah baris produk pada transaksi tidak valid.",
    invalid_transaction_item: "Data salah satu baris produk tidak valid.",
    transaction_item_product_mapping_required: "Pilih produk tujuan untuk setiap baris transaksi.",
    transaction_total_does_not_match_items: "Jumlah baris transaksi tidak cocok dengan total transaksi.",
    wallet_student_mapping_required: "Pilih dompet santri tujuan untuk setiap dompet arsip.",
    target_wallet_mapped_more_than_once: "Satu dompet tujuan dipakai lebih dari satu kali.",
    target_wallet_student_missing: "Dompet tujuan tidak terhubung dengan data santri.",
    target_wallet_has_existing_history: "Dompet tujuan sudah memiliki riwayat transaksi.",
    target_wallet_balance_must_be_zero: "Saldo dompet tujuan harus nol sebelum catatan lama dipindahkan.",
    opening_balance_required: "Masukkan saldo pembuka yang sudah dikonfirmasi.",
    opening_balance_less_than_archived_sales: "Saldo pembuka lebih kecil daripada total penjualan arsip.",
    opening_balance_does_not_reconcile: "Saldo pembuka tidak cocok dengan saldo akhir arsip.",
  };
  return labels[code] || "Pemeriksaan gagal (" + code + ").";
}

function cooperativeFinancialWarningLabel(code: string): string {
  const labels: Record<string, string> = {
    operator_must_confirm_sales_archive_is_complete_and_opening_balance_is_reconciled: "Konfirmasi bahwa arsip penjualan lengkap dan saldo pembuka sudah direkonsiliasi.",
    date_only_transactions_use_tenant_local_noon: "Transaksi yang hanya mencantumkan tanggal menggunakan tengah hari pada zona waktu pesantren.",
    historical_cost_is_unknown_and_will_not_be_used_for_margin: "HPP historis tidak tersedia dan tidak digunakan untuk menghitung margin.",
  };
  return labels[code] || "Catatan pemeriksaan: " + code + ".";
}


async function requestCooperative(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error("Sesi Anda telah berakhir. Silakan masuk kembali.");
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Data koperasi belum dapat dimuat. Silakan coba lagi.");
  return payload;
}

export function SupabaseCooperativeManager() {
  const { role, user } = useAuth();
  const canCooperativePermission = useCallback((permissionId: string) =>
    isRolePermissionAllowed(role as UserRole, permissionId, user?.modulePermissions), [role, user?.modulePermissions]);
  const canManageUsersModule = isModuleAccessible(role as UserRole, "users", user?.modulePermissions);
  const tabs = useMemo(() => COOPERATIVE_TABS.filter((tab) =>
    canCooperativePermission(tab.permission)
      && (tab.id !== "staff" || (canManageUsersModule && canCooperativePermission("cooperative.field.staff-directory"))),
  ), [canCooperativePermission, canManageUsersModule]);
  const visibleTabIds = tabs.map((tab) => tab.id).join("|");
  const canProcessSale = canCooperativePermission("cooperative.action.process-sale");
  const canCreateProduct = canCooperativePermission("cooperative.action.create-product");
  const canUpdateProduct = canCooperativePermission("cooperative.action.update-product");
  const canArchiveProduct = canCooperativePermission("cooperative.action.archive-product");
  const canAdjustStock = canCooperativePermission("cooperative.action.adjust-stock");
  const canManageProductCategories = canCooperativePermission("cooperative.action.manage-product-categories");
  const canCreateSupplier = canCooperativePermission("cooperative.action.create-supplier");
  const canUpdateSupplier = canCooperativePermission("cooperative.action.update-supplier");
  const canDeactivateSupplier = canCooperativePermission("cooperative.action.deactivate-supplier");
  const canManageSupplierCategories = canCooperativePermission("cooperative.action.manage-supplier-categories");
  const canManageWalletPolicy = canCooperativePermission("cooperative.action.manage-wallet-policy");
  const canTopUp = canCooperativePermission("cooperative.action.top-up-wallet")
    && isModuleAccessible(role as UserRole, "finance", user?.modulePermissions);
  const canViewProductCosts = canCooperativePermission("cooperative.field.product-costs");
  const canViewProductPrices = canCooperativePermission("cooperative.field.product-prices");
  const canViewWalletIdentifiers = canCooperativePermission("cooperative.field.wallet-identifiers");
  const canPrintWalletCard = canCooperativePermission("cooperative.action.print-wallet-card");
  const canViewWalletBalances = canCooperativePermission("cooperative.field.wallet-balances");
  const canViewSupplierContact = canCooperativePermission("cooperative.field.supplier-contact");
  const canViewSupplierPic = canCooperativePermission("cooperative.field.supplier-pic");
  const canViewParentIdentities = canCooperativePermission("cooperative.field.parent-identities");
  const canViewParentSpending = canCooperativePermission("cooperative.field.parent-spending");
  const canViewTransactionIdentities = canCooperativePermission("cooperative.field.transaction-identities");
  const canViewTransactionItems = canCooperativePermission("cooperative.field.transaction-items");
  const canViewTransactionCosts = canCooperativePermission("cooperative.field.transaction-costs");
  const canViewWalletLedger = canCooperativePermission("cooperative.field.wallet-ledger");
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY);
  const [activeTab, setActiveTab] = useState("pos");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [walletId, setWalletId] = useState("");
  const [cardWalletId, setCardWalletId] = useState("");
  const [printWallet, setPrintWallet] = useState<WalletAccount | null>(null);
  const [cardScan, setCardScan] = useState("");
  const selectWalletCard = () => {
    const id = parseWalletCardReference(cardScan);
    const wallet = snapshot.wallets.find(w => w.id.toLowerCase() === id && w.status === "Active");
    if (!wallet) { setError("Kartu tidak ditemukan atau dompet tidak aktif pada pesantren ini."); return; }
    setWalletId(wallet.id); setCardScan(""); setError(""); setNotice("Dompet dipilih. Periksa keranjang sebelum memproses pembayaran.");
  };
  const [productDraft, setProductDraft] = useState<ProductDraft | null>(null);
  const [supplierDraft, setSupplierDraft] = useState<SupplierDraft | null>(null);
  const [topUpWallet, setTopUpWallet] = useState<WalletAccount | null>(null);
  const [topUpAmount, setTopUpAmount] = useState("");
  const [topUpReference, setTopUpReference] = useState("");
  const [financialPreview, setFinancialPreview] = useState<LegacyFinancialPreview | null>(null);
  const [financialMappings, setFinancialMappings] = useState<LegacyFinancialMappings>({ wallets: {}, products: {}, confirmCompleteHistory: false });
  const [financialBusy, setFinancialBusy] = useState(false);
  const [financialApplyBusy, setFinancialApplyBusy] = useState(false);
  const [financialDirty, setFinancialDirty] = useState(false);
  const [staffRows, setStaffRows] = useState<CooperativeStaffRow[]>([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState("");
  const financialMappingRevision = useRef(0);
  const financialPreviewRequestId = useRef(0);

  useEffect(() => {
    if (!tabs.some((tab) => tab.id === activeTab) && tabs[0]) setActiveTab(tabs[0].id);
  }, [visibleTabIds, activeTab, tabs]);

  const refresh = useCallback(async () => {
    const payload = await requestCooperative("/api/cooperative/snapshot");
    setSnapshot({ ...EMPTY, ...payload });
  }, []);

  const refreshStaff = useCallback(async () => {
    setStaffLoading(true);
    setStaffError("");
    try {
      const payload = await requestCooperative("/api/users?limit=100&offset=0&context=cooperative");
      const users = Array.isArray(payload.users) ? payload.users : [];
      setStaffRows(users
        .filter((item: any) => ["Admin", "SuperAdmin", "Ustadz"].includes(String(item.role || "")))
        .map((item: any) => {
          const permissions = item.modulePermissions && typeof item.modulePermissions === "object" ? item.modulePermissions : {};
          const hasCooperativeAccess = item.hasCooperativeAccess === true || item.role === "SuperAdmin"
            || permissions.cooperative === true
            || (item.role === "Admin" && permissions.cooperative !== false);
          return {
            uid: String(item.uid || item.id || ""),
            name: String(item.name || ""),
            email: String(item.email || ""),
            role: String(item.role || ""),
            status: String(item.status || "active"),
            hasCooperativeAccess,
          } as CooperativeStaffRow;
        })
        .filter((item: CooperativeStaffRow) => item.uid && item.hasCooperativeAccess));
    } catch (loadError: any) {
      setStaffRows([]);
      setStaffError(toERPUserMessage(loadError, "Direktori petugas koperasi belum dapat dimuat."));
    } finally {
      setStaffLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    requestCooperative("/api/cooperative/snapshot")
      .then((payload) => { if (active) setSnapshot({ ...EMPTY, ...payload }); })
      .catch((loadError: any) => { if (active) setError(toERPUserMessage(loadError, "Data koperasi belum dapat dimuat.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (activeTab !== "staff") return;
    void refreshStaff();
  }, [activeTab, refreshStaff, user?.tenantId, user?.uid]);

  const products = useMemo(() => snapshot.products.filter((item) => item.status === "active" && `${item.sku} ${item.name} ${item.category}`.toLowerCase().includes(search.toLowerCase())), [snapshot.products, search]);
  const selectedWallet = snapshot.wallets.find((item) => item.id === walletId) || null;
  const total = cart.reduce((sum, line) => sum + (snapshot.products.find((item) => item.id === line.productId)?.price || 0) * line.quantity, 0);
  const lowStockCount = snapshot.products.filter((item) => item.status === "active" && item.reorderPoint != null && item.stock <= item.reorderPoint).length;
  const summaryCards = [
    ...(canCooperativePermission("cooperative.tab.inventory") || canCooperativePermission("cooperative.tab.pos") ? [{ label: "Produk aktif", value: snapshot.products.filter((x) => x.status === "active").length }] : []),
    ...(canCooperativePermission("cooperative.tab.inventory") ? [{ label: "Stok perlu diperiksa", value: lowStockCount }] : []),
    ...(snapshot.analytics ? [{ label: "Transaksi hari ini", value: snapshot.analytics.salesToday }] : []),
  ];

  const runMutation = async (path: string, method: string, body: Record<string, unknown>, success: string) => {
    setBusy(true); setError(""); setNotice("");
    const { clientRequestId: _callerRequestId, ...payload } = body;
    const stablePath = path.split("/").map((part) => /^[0-9a-f-]{36}$/i.test(part) ? ":id" : part).join("/");
    let lease: Awaited<ReturnType<typeof pendingMutationIds.acquire>> | null = null;
    try {
      lease = await pendingMutationIds.acquire(`cooperative:${method.toUpperCase()}:${stablePath}`, {
        tenantId: user?.tenantId || null,
        actorId: user?.uid || null,
        method: method.toUpperCase(),
        path,
        payload,
      });
      await requestCooperative(path, { method, body: JSON.stringify({ ...payload, clientRequestId: lease.requestId }) });
      // The API confirmed its atomic mutation; clear the key before refreshing.
      // If refresh fails, don't invite the user to charge the same cart again.
      lease.clear();
    } catch (mutationError: any) {
      setError(toERPUserMessage(mutationError, "Perubahan belum dapat disimpan."));
      setBusy(false);
      return false;
    }
    try {
      await refresh();
      setNotice(success);
    } catch {
      setError("Perubahan berhasil dicatat, tetapi data terbaru belum dapat dimuat. Gunakan Muat ulang sebelum transaksi berikutnya.");
    } finally { setBusy(false); }
    return true;
  };

  const checkout = async () => {
    if (!selectedWallet || cart.length === 0) return;
    const result = await runMutation("/api/cooperative/sales", "POST", {
      walletId: selectedWallet.id,
      items: [...cart].sort((left, right) => left.productId.localeCompare(right.productId)),
    }, "Transaksi berhasil dicatat. Saldo dompet dan stok telah diperbarui bersama.");
    if (result) { setCart([]); setWalletId(""); }
  };

  const saveProduct = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!productDraft) return;
    const payload = {
      action: productDraft.id ? "update" : "create",
      ...(productDraft.id ? { id: productDraft.id } : {}),
      sku: productDraft.sku, name: productDraft.name, categoryReferenceId: productDraft.categoryReferenceId,
      ...(canViewProductCosts ? { costPrice: Number(productDraft.costPrice) } : {}),
      ...(canViewProductPrices ? { unitPrice: Number(productDraft.price) } : {}),
      ...(productDraft.id ? {} : { initialStock: Number(productDraft.stock) }),
      reorderPoint: Number(productDraft.reorderPoint), expiryDate: productDraft.expiryDate || null,
    };
    if (await runMutation("/api/cooperative/products", "POST", payload, "Produk tersimpan.")) setProductDraft(null);
  };

  const saveSupplier = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supplierDraft) return;
    const payload = {
      action: supplierDraft.id ? "update" : "create",
      ...(supplierDraft.id ? { id: supplierDraft.id } : {}),
      name: supplierDraft.name,
      categoryReferenceId: supplierDraft.categoryReferenceId,
      ...(canViewSupplierContact ? { contact: supplierDraft.contact } : {}),
      ...(canViewSupplierPic ? { pic: supplierDraft.pic } : {}),
    };
    if (await runMutation("/api/cooperative/suppliers", "POST", payload, "Pemasok tersimpan.")) setSupplierDraft(null);
  };

  const submitTopUp = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!topUpWallet) return;
    if (await runMutation(`/api/cooperative/wallets/${encodeURIComponent(topUpWallet.id)}/top-ups`, "POST", {
      amount: Number(topUpAmount), reference: topUpReference.trim(),
    }, "Saldo dompet berhasil ditambahkan.")) {
      setTopUpWallet(null); setTopUpAmount(""); setTopUpReference("");
    }
  };

  const runFinancialPreview = async () => {
    const requestId = ++financialPreviewRequestId.current;
    const mappingRevision = financialMappingRevision.current;
    setFinancialBusy(true); setError(""); setNotice("");
    try {
      const result = await requestCooperative("/api/cooperative/legacy/financial-import/preview", {
        method: "POST",
        body: JSON.stringify({ mappings: financialMappings }),
      });
      if (requestId !== financialPreviewRequestId.current) return;
      setFinancialPreview(result as LegacyFinancialPreview);
      const mappingsUnchanged = mappingRevision === financialMappingRevision.current;
      setFinancialDirty(!mappingsUnchanged);
      setNotice(mappingsUnchanged
        ? "Pratinjau finansial berhasil dihitung. Belum ada data yang diubah."
        : "Pemetaan berubah saat pratinjau berjalan. Hasil ini kedaluwarsa; hitung ulang sebelum melanjutkan.");
    } catch (previewError: any) {
      if (requestId === financialPreviewRequestId.current) {
        setError(toERPUserMessage(previewError, "Pratinjau arsip Koperasi belum dapat dimuat."));
      }
    } finally {
      if (requestId === financialPreviewRequestId.current) setFinancialBusy(false);
    }
  };

  const applyFinancialHistory = async () => {
    if (!financialPreview || !financialPreview.applyEnabled || !financialPreview.canApply || financialDirty) return;
    const confirmed = window.confirm(
      `Terapkan ${financialPreview.counts.sourceWallets} dompet dan ${financialPreview.counts.sourceTransactions} transaksi arsip ke pesantren ini? Perubahan akan menambah saldo, penjualan historis, serta ledger Koperasi dan Finance. Stok saat ini tidak berubah; HPP historis tetap tidak diketahui.`,
    );
    if (!confirmed) return;
    setFinancialApplyBusy(true); setError(""); setNotice("");
    let result: any;
    try {
      result = await requestCooperative("/api/cooperative/legacy/financial-import/apply", {
        method: "POST",
        body: JSON.stringify({
          mappings: financialMappings,
          expectedFingerprint: financialPreview.snapshotFingerprint,
        }),
      });
    } catch (applyError: any) {
      setError(toERPUserMessage(applyError, "Hasil penerapan belum dapat dipastikan. Jalankan pratinjau ulang dengan pemetaan yang sama sebelum mencoba lagi."));
      setFinancialApplyBusy(false);
      return;
    }
    setFinancialPreview(null);
    setFinancialDirty(false);
    const message = result?.alreadyApplied
      ? "Arsip ini sudah pernah diterapkan; tidak ada transaksi duplikat."
      : `Impor selesai: ${Number(result?.importedWallets || 0)} dompet, ${Number(result?.importedSales || 0)} transaksi, dan ${Number(result?.importedItems || 0)} baris produk historis.`;
    try {
      await refresh();
      setNotice(message);
    } catch {
      setNotice(message + " Data sudah tersimpan, tetapi ringkasan perlu dimuat ulang.");
    } finally { setFinancialApplyBusy(false); }
  };

  const markFinancialMappingChanged = () => {
    financialMappingRevision.current += 1;
    setFinancialDirty(true); setNotice("");
  };

  const adjustStock = async (product: Product) => {
    const rawDelta = window.prompt(`Perubahan stok untuk ${product.name}. Gunakan angka positif untuk menambah dan negatif untuk mengurangi.`);
    if (rawDelta == null) return;
    const delta = Number(rawDelta);
    if (!Number.isInteger(delta) || delta === 0) { setError("Perubahan stok harus berupa bilangan bulat selain nol."); return; }
    const reason = window.prompt("Alasan penyesuaian stok:")?.trim();
    if (!reason) return;
    await runMutation("/api/cooperative/stock-adjustments", "POST", { productId: product.id, delta, reason }, "Perubahan stok tercatat.");
  };

  const updateWalletPolicy = async (wallet: WalletAccount) => {
    const proposedLimit = window.prompt("Batas belanja harian dalam rupiah:", String(wallet.limit));
    if (proposedLimit == null) return;
    const dailyLimit = Number(proposedLimit);
    if (!Number.isFinite(dailyLimit) || dailyLimit < 0) { setError("Batas belanja harian tidak valid."); return; }
    const status = wallet.status === "Active" ? "blocked" : "active";
    if (!window.confirm(`Simpan batas ${money(dailyLimit)} dan ubah status dompet menjadi ${status === "active" ? "aktif" : "diblokir"}?`)) return;
    await runMutation(`/api/cooperative/wallets/${encodeURIComponent(wallet.id)}/policy`, "PATCH", { dailyLimit, status }, "Kebijakan dompet diperbarui.");
  };

  if (!isModuleAccessible(role as UserRole, "cooperative", user?.modulePermissions)) return <div className="mx-auto max-w-3xl rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">Modul Koperasi belum diberikan kepada akun ini.</div>;

  return <main className="mx-auto max-w-7xl space-y-6 pb-10">
    {printWallet && <PrintableCardsDialog cards={[{ kind: "wallet", sourceId: printWallet.id, name: printWallet.student,
      number: printWallet.nis ? "NIS " + printWallet.nis : "", detail: printWallet.grade, walletId: printWallet.id }]}
      onClose={() => setPrintWallet(null)} />}
    {activeTab === "wallets" && canPrintWalletCard && <section className="space-y-2 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
      <h2 className="font-semibold">Cetak kartu dompet</h2>
      <div className="flex flex-wrap gap-2"><select aria-label="Pilih dompet untuk kartu" value={cardWalletId}
        onChange={e => setCardWalletId(e.target.value)} className={inputClass}>
        <option value="">Pilih dompet aktif</option>
        {snapshot.wallets.filter(w => w.status === "Active" && w.nis).map(w => <option key={w.id} value={w.id}>{w.student} · {w.nis}</option>)}
      </select><button type="button" className={outlineClass} disabled={!cardWalletId}
        onClick={() => setPrintWallet(snapshot.wallets.find(w => w.id === cardWalletId && w.status === "Active") || null)}>Pratinjau kartu</button></div>
    </section>}
    {activeTab === "pos" && canProcessSale && <div className="flex flex-wrap items-center gap-2">
      <input aria-label="Referensi QR kartu dompet" placeholder="Pindai QR kartu dompet" value={cardScan}
        onChange={e => setCardScan(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); selectWalletCard(); } }}
        className={inputClass} />
      <button type="button" className={outlineClass} disabled={!cardScan.trim()} onClick={selectWalletCard}>Pilih dompet</button>
    </div>}
    <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
      <div><div className="mb-2 inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-800 dark:bg-orange-400/10 dark:text-orange-200"><Wallet className="h-3.5 w-3.5" />Data pesantren</div><h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Canteen</h1><p className="mt-1 text-sm text-slate-500">Kelola kasir, inventaris, pemasok, dan dompet santri dalam modul ini.</p></div>
      <button type="button" onClick={() => { setLoading(true); void refresh().catch((e: any) => setError(toERPUserMessage(e, "Data belum dapat dimuat."))).finally(() => setLoading(false)); }} disabled={loading || busy} className={outlineClass}><RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />Muat ulang</button>
    </header>

    <div role="note" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100"><strong>Informasi saldo:</strong> Saldo dompet santri merupakan titipan, bukan pendapatan. Pembayaran perlu diverifikasi sebelum saldo ditambahkan.</div>
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
    {notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"><Check className="h-4 w-4" />{notice}</div>}

    {loading
      ? <ERPLoadingSkeleton variant="metrics" label="Memuat ringkasan koperasi…" rows={3} />
      : summaryCards.length > 0 && <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{summaryCards.map((item) => <div key={item.label} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="text-xs text-slate-500">{item.label}</p><p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white">{item.value}</p></div>)}</section>}

    {canCooperativePermission("cooperative.tab.inventory") && <SupabaseModuleReferenceSettings domains={["cooperative_product_category"]} label="Pengaturan kategori produk" editable={canManageProductCategories} />}
    {canCooperativePermission("cooperative.tab.suppliers") && <SupabaseModuleReferenceSettings domains={["cooperative_supplier_category"]} label="Pengaturan kategori pemasok" editable={canManageSupplierCategories} />}
    <ERPSectionNavigation label="Bagian Koperasi" value={activeTab} onChange={id => setActiveTab(id as typeof activeTab)}
      items={groupERPSections(tabs, { "Penjualan": ["pos", "transactions"], "Persediaan": ["inventory", "suppliers"],
        "Dompet Santri": ["wallets", "parent-monitoring"], "Pengelolaan": ["staff", "analytics"] })}>
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      {tabs.length === 0 && <div className="m-4 rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">Belum ada bagian Koperasi yang diberikan ke akun ini. Minta Admin mengatur akses untuk akun Anda.</div>}
      {loading ? <div className="p-4"><ERPLoadingSkeleton variant="panel" label="Memuat data Koperasi…" rows={4} /></div> : <div className="p-4 sm:p-5">
        {activeTab === "analytics" && <div className="space-y-4"><div><h2 className="font-semibold text-slate-900 dark:text-white">Analitik koperasi</h2><p className="mt-1 text-xs text-slate-500">Ringkasan dihitung dari transaksi yang tersedia.</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[{ label: "Transaksi termuat", value: snapshot.analytics?.transactionCount ?? 0 }, { label: "Nilai transaksi termuat", value: moneyOrRestricted(snapshot.analytics?.transactionValue) }, ...(canCooperativePermission("cooperative.tab.inventory") ? [{ label: "Produk aktif", value: snapshot.products.filter((item) => item.status === "active").length }, { label: "Stok perlu diperiksa", value: lowStockCount }] : [])].map((item) => <article key={item.label} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="text-xs text-slate-500">{item.label}</p><p className="mt-2 text-xl font-semibold text-slate-900 dark:text-white">{loading ? "—" : item.value}</p></article>)}</div></div>}
        {activeTab === "parent-monitoring" && <div className="space-y-4">
          <div><h2 className="font-semibold text-slate-900 dark:text-white">Pantauan Wali</h2><p className="mt-1 text-xs text-slate-500">Informasi wali, santri, dan penggunaan dompet ditampilkan mengikuti izin data akun.</p></div>
          {canViewParentIdentities && <label className="block"><span className="sr-only">Cari wali atau santri</span><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama wali, santri, atau NIS" className={inputClass.replace("mt-1.5", "mt-0")} /></label>}
          {(() => {
            const needle = search.trim().toLocaleLowerCase("id-ID");
            const rows = (snapshot.parentMonitoring || []).filter((row) => !canViewParentIdentities || !needle || [row.guardianName, row.studentName, row.nis, row.grade].some((field) => String(field || "").toLocaleLowerCase("id-ID").includes(needle)));
            if (!rows.length) return <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">Belum ada relasi wali–santri yang dapat dipantau.</div>;
            return <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950/40"><tr>{canViewParentIdentities && <><th className="p-3">Wali</th><th className="p-3">Santri</th></>}{canViewWalletBalances && <><th className="p-3 text-right">Saldo / Batas</th><th className="p-3">Dompet</th></>}{canViewParentSpending && <th className="p-3 text-right">Transaksi termuat</th>}</tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{rows.map((row, index) => <tr key={`${row.guardianId}:${row.studentId}:${index}`}>{canViewParentIdentities && <><td className="p-3"><div className="font-medium text-slate-900 dark:text-white">{row.guardianName}</div><div className="text-xs text-slate-500">{row.relationship} · {row.hasLinkedAccount ? "akun terhubung" : "belum punya akun"} · {row.guardianStatus || "—"}</div></td><td className="p-3"><div className="font-medium text-slate-900 dark:text-white">{row.studentName}</div><div className="text-xs text-slate-500">NIS {row.nis || "—"} · {row.grade || "—"}</div></td></>}{canViewWalletBalances && <><td className="p-3 text-right">{row.balance == null ? "—" : <><div className="font-semibold">{money(row.balance)}</div><div className="text-xs text-slate-500">batas {moneyOrRestricted(row.dailyLimit)}</div></>}</td><td className="p-3"><span className={row.walletStatus === "Active" ? "text-emerald-700" : row.walletStatus === "Blocked" ? "text-rose-700" : "text-slate-500"}>{row.walletStatus === "Active" ? "Aktif" : row.walletStatus === "Blocked" ? "Diblokir" : row.walletStatus === "Restricted" ? "Terbatas" : "Belum ada"}</span></td></>}{canViewParentSpending && <td className="p-3 text-right"><div className="font-medium">{row.recentSaleCount ?? "—"}</div><div className="text-xs text-slate-500">{moneyOrRestricted(row.recentSaleTotal)}</div></td>}</tr>)}</tbody></table></div>;
          })()}
        </div>}
        {activeTab === "staff" && <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white">Petugas koperasi</h2>
              <p className="mt-1 text-xs text-slate-500">Akun pesantren dengan izin modul Koperasi. Buat, ubah peran, atau nonaktifkan akun lewat Manajemen Pengguna.</p>
            </div>
            <button type="button" onClick={() => void refreshStaff()} disabled={staffLoading} className={outlineClass}>
              <RefreshCw className={staffLoading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />Muat ulang
            </button>
          </div>
          {staffError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">{staffError}</div>}
          {staffLoading ? <ERPLoadingSkeleton variant="list" label="Memuat petugas koperasi…" rows={4} />
            : staffRows.length ? <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950/40"><tr><th className="p-3">Nama</th><th className="p-3">Email</th><th className="p-3">Peran</th><th className="p-3">Status</th><th className="p-3">Akses koperasi</th></tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{staffRows.map((row) => <tr key={row.uid}><td className="p-3 font-medium text-slate-900 dark:text-white">{row.name || "—"}</td><td className="p-3 text-slate-600 dark:text-slate-300">{row.email || "—"}</td><td className="p-3">{row.role}</td><td className="p-3"><span className={row.status === "active" ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}>{row.status === "active" ? "Aktif" : row.status === "disabled" ? "Nonaktif" : row.status}</span></td><td className="p-3 text-emerald-700 dark:text-emerald-300">Ya</td></tr>)}</tbody></table></div>
              : <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">Belum ada akun dengan izin Koperasi. Tambahkan atau aktifkan izin di Manajemen Pengguna.</div>}
        </div>}
        {activeTab === "pos" && <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
          <div className="space-y-4"><label className="block"><span className="text-xs font-medium text-slate-500">Cari produk</span><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nama, SKU, kategori" className={inputClass} /></label>
            {products.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{products.map((product) => <button key={product.id} type="button" disabled={!canProcessSale || product.stock < 1 || product.price == null} onClick={() => setCart((current) => { const existing = current.find((line) => line.productId === product.id); return existing ? current.map((line) => line.productId === product.id ? { ...line, quantity: Math.min(product.stock, line.quantity + 1) } : line) : [...current, { productId: product.id, quantity: 1 }]; })} className="rounded-xl border border-slate-200 p-4 text-left hover:border-orange-300 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:hover:border-orange-500/40"><div className="text-xs text-slate-500">{product.category || "Umum"} · stok {product.stock}</div><div className="mt-1 font-semibold text-slate-900 dark:text-white">{product.name}</div><div className="mt-3 font-semibold text-orange-700 dark:text-orange-300">{moneyOrRestricted(product.price)}</div></button>)}</div> : <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">Belum ada produk pada pesantren ini.</div>}
          </div>
          <aside className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/40"><h2 className="font-semibold text-slate-900 dark:text-white">Keranjang</h2><label className="block text-xs font-medium text-slate-500">Dompet santri<select value={walletId} onChange={(e) => setWalletId(e.target.value)} disabled={!canProcessSale} className={inputClass}><option value="">Pilih santri</option>{snapshot.wallets.filter((w) => w.status === "Active").map((w) => <option key={w.id} value={w.id}>{w.student} · {w.grade} · {moneyOrRestricted(w.balance)}</option>)}</select></label>
            {!canProcessSale && <p className="text-xs text-slate-500">Izin identitas, saldo, harga jual, dan pemrosesan transaksi belum lengkap untuk akun ini.</p>}
            <div className="max-h-64 space-y-3 overflow-y-auto">{cart.map((line) => { const product = snapshot.products.find((x) => x.id === line.productId); if (!product) return null; return <div key={line.productId} className="flex items-center justify-between gap-3 text-sm"><span className="min-w-0"><span className="block truncate font-medium text-slate-800 dark:text-slate-200">{product.name}</span><span className="text-xs text-slate-500">{moneyOrRestricted(product.price)} per item</span></span><span className="flex items-center gap-2"><input aria-label={`Jumlah ${product.name}`} type="number" min="1" max={product.stock} value={line.quantity} onChange={(e) => setCart((current) => current.map((item) => item.productId === line.productId ? { ...item, quantity: Math.min(product.stock, Math.max(1, Number(e.target.value) || 1)) } : item))} className="w-16 rounded-md border border-slate-300 bg-white px-2 py-1 text-right dark:border-slate-700 dark:bg-slate-900" /><button type="button" aria-label={`Hapus ${product.name}`} onClick={() => setCart((current) => current.filter((item) => item.productId !== line.productId))} className="rounded p-1 text-slate-400 hover:text-rose-600"><X className="h-4 w-4" /></button></span></div>; })}</div>
            {selectedWallet && selectedWallet.balance != null && selectedWallet.limit != null && <p className="rounded-lg bg-white p-3 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">Saldo {money(selectedWallet.balance)} · Batas harian {money(selectedWallet.limit)}</p>}
            <div className="flex justify-between border-t border-slate-200 pt-3 font-semibold dark:border-slate-700"><span>Total</span><span>{money(total)}</span></div>
            {selectedWallet && selectedWallet.balance != null && selectedWallet.limit != null && (total > selectedWallet.balance || total > selectedWallet.limit) && <p className="text-xs text-rose-700 dark:text-rose-300">Saldo atau batas belanja harian tidak mencukupi.</p>}
            <button type="button" onClick={() => void checkout()} disabled={!canProcessSale || busy || !selectedWallet || cart.length === 0 || total > (selectedWallet?.balance ?? 0) || total > (selectedWallet?.limit ?? 0)} className={`${primaryClass} w-full`}><ShoppingCart className="h-4 w-4" />{busy ? "Memproses…" : "Selesaikan transaksi"}</button>
          </aside>
        </div>}

        {activeTab === "inventory" && <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">Inventaris Produk</h2><p className="mt-1 text-xs text-slate-500">Kode produk dibuat otomatis dan perubahan stok dicatat pada riwayat.</p></div>{canCreateProduct && <button type="button" className={primaryClass} onClick={() => setProductDraft({ sku: "AUTO", name: "", categoryReferenceId: "", costPrice: "0", price: "0", stock: "0", reorderPoint: "0", expiryDate: "" })}><Plus className="h-4 w-4" />Produk baru</button>}</div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950/40"><tr><th className="p-3">Produk</th><th className="p-3">Kategori</th><th className="p-3 text-right">Stok</th>{(canViewProductCosts || canViewProductPrices) && <th className="p-3 text-right">{canViewProductCosts && canViewProductPrices ? "HPP / Harga jual" : canViewProductCosts ? "Harga pokok" : "Harga jual"}</th>}<th className="p-3">Kedaluwarsa</th>{(canUpdateProduct || canAdjustStock || canArchiveProduct) && <th className="p-3 text-right">Aksi</th>}</tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{snapshot.products.filter((x) => x.status === "active").map((product) => <tr key={product.id}><td className="p-3"><div className="font-medium text-slate-900 dark:text-white">{product.name}</div><div className="text-xs text-slate-500">{product.sku}</div></td><td className="p-3 text-slate-600 dark:text-slate-300">{product.category}</td><td className="p-3 text-right"><span className={product.reorderPoint != null && product.stock <= product.reorderPoint ? "font-semibold text-rose-600" : "text-slate-700 dark:text-slate-300"}>{product.stock}{product.reorderPoint == null ? "" : ` / ${product.reorderPoint}`}</span></td>{(canViewProductCosts || canViewProductPrices) && <td className="p-3 text-right text-xs text-slate-600 dark:text-slate-300">{canViewProductCosts && <>{moneyOrRestricted(product.costPrice)}{canViewProductPrices && " / "}</>}{canViewProductPrices && moneyOrRestricted(product.price)}</td>}<td className="p-3 text-slate-500">{product.expiryDate || "—"}</td>{(canUpdateProduct || canAdjustStock || canArchiveProduct) && <td className="p-3 text-right"><div className="flex justify-end gap-2">{canUpdateProduct && <button type="button" className={outlineClass} onClick={() => setProductDraft({ id: product.id, sku: product.sku, name: product.name, categoryReferenceId: snapshot.productCategories.find((category) => category.name === product.category)?.id || "", costPrice: String(product.costPrice ?? ""), price: String(product.price ?? ""), stock: String(product.stock), reorderPoint: String(product.reorderPoint ?? "0"), expiryDate: product.expiryDate || "" })}>Ubah</button>}{canAdjustStock && <button type="button" className={outlineClass} onClick={() => void adjustStock(product)}>Stok ±</button>}{canArchiveProduct && <button type="button" className="rounded-lg px-2 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40" onClick={() => window.confirm(`Arsipkan ${product.name}?`) && void runMutation("/api/cooperative/products", "POST", { action: "archive", id: product.id }, "Produk diarsipkan.")}>Arsip</button>}</div></td>}</tr>)}</tbody></table></div>
        </div>}

        {activeTab === "wallets" && <div className="space-y-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">Dompet Santri</h2><p className="mt-1 text-xs text-slate-500">Saldo dihitung dari transaksi. Perubahan batas, status, dan pengisian saldo tercatat pada riwayat.</p></div>{snapshot.wallets.length ? <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950/40"><tr>{canViewWalletIdentifiers && <th className="p-3">Santri</th>}{canViewWalletBalances && <><th className="p-3 text-right">Saldo</th><th className="p-3 text-right">Batas harian</th><th className="p-3">Status</th></>}{(canTopUp || canManageWalletPolicy) && <th className="p-3 text-right">Aksi</th>}</tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{snapshot.wallets.map((wallet) => <tr key={wallet.id}>{canViewWalletIdentifiers && <td className="p-3"><div className="font-medium text-slate-900 dark:text-white">{wallet.student}</div><div className="text-xs text-slate-500">{wallet.nis} · {wallet.grade}</div></td>}{canViewWalletBalances && <><td className="p-3 text-right font-semibold">{moneyOrRestricted(wallet.balance)}</td><td className="p-3 text-right">{moneyOrRestricted(wallet.limit)}</td><td className="p-3"><span className={wallet.status === "Active" ? "text-emerald-700" : wallet.status === "Blocked" ? "text-rose-700" : "text-slate-500"}>{wallet.status === "Active" ? "Aktif" : wallet.status === "Blocked" ? "Diblokir" : "Terbatas"}</span></td></>}{(canTopUp || canManageWalletPolicy) && <td className="p-3"><div className="flex justify-end gap-2">{canTopUp && <button type="button" className={outlineClass} onClick={() => { setTopUpWallet(wallet); setTopUpAmount(""); setTopUpReference(""); }} disabled={wallet.status !== "Active"}>Isi Saldo</button>}{canManageWalletPolicy && <button type="button" className={outlineClass} onClick={() => void updateWalletPolicy(wallet)}>Atur</button>}</div></td>}</tr>)}</tbody></table></div> : <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">Data dompet dan identitas santri belum diberikan kepada akun ini.</div>}</div>}

        {activeTab === "suppliers" && <div className="space-y-4"><div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-slate-900 dark:text-white">Pemasok</h2><p className="mt-1 text-xs text-slate-500">Direktori pemasok pesantren.</p></div>{canCreateSupplier && <button type="button" className={primaryClass} onClick={() => setSupplierDraft({ name: "", categoryReferenceId: "", contact: "", pic: "" })}><Plus className="h-4 w-4" />Pemasok baru</button>}</div><div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950/40"><tr><th className="p-3">Pemasok</th><th className="p-3">Kategori</th>{canViewSupplierPic && <th className="p-3">PIC</th>}{canViewSupplierContact && <th className="p-3">Kontak</th>}<th className="p-3">Status</th>{(canUpdateSupplier || canDeactivateSupplier) && <th className="p-3 text-right">Aksi</th>}</tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{snapshot.suppliers.map((supplier) => <tr key={supplier.id}><td className="p-3 font-medium text-slate-900 dark:text-white">{supplier.name}</td><td className="p-3">{supplier.category || "—"}</td>{canViewSupplierPic && <td className="p-3">{supplier.pic || "—"}</td>}{canViewSupplierContact && <td className="p-3">{supplier.contact || "—"}</td>}<td className="p-3">{supplier.status === "active" ? "Aktif" : "Nonaktif"}</td>{(canUpdateSupplier || canDeactivateSupplier) && <td className="p-3 text-right"><div className="flex justify-end gap-2">{supplier.status === "active" && <>{canUpdateSupplier && <button type="button" className={outlineClass} onClick={() => setSupplierDraft({ id: supplier.id, name: supplier.name, categoryReferenceId: snapshot.supplierCategories.find((category) => category.name === supplier.category)?.id || "", contact: supplier.contact, pic: supplier.pic })}>Ubah</button>}{canDeactivateSupplier && <button type="button" className="rounded-lg px-2 py-1.5 text-xs text-rose-700 hover:bg-rose-50" onClick={() => void runMutation("/api/cooperative/suppliers", "POST", { action: "deactivate", id: supplier.id }, "Pemasok dinonaktifkan.")}>Nonaktifkan</button>}</>}</div></td>}</tr>)}</tbody></table></div></div>}

        {activeTab === "transactions" && <div className="space-y-3"><h2 className="font-semibold text-slate-900 dark:text-white">Riwayat Transaksi & Buku Besar Dompet</h2>{snapshot.sales.length ? <div className="space-y-3">{snapshot.sales.map((sale) => <article key={sale.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"><div className="flex flex-wrap items-start justify-between gap-3"><div>{canViewTransactionIdentities && <div className="font-semibold text-slate-900 dark:text-white">{sale.studentName} <span className="text-xs font-normal text-slate-500">{sale.grade}</span></div>}<div className="mt-1 font-mono text-xs text-slate-500">{sale.id} · {new Intl.DateTimeFormat("id-ID", { dateStyle: "short", timeStyle: "short", timeZone: snapshot.timeZone }).format(new Date(sale.date))}</div></div><div className="font-semibold text-slate-900 dark:text-white">{moneyOrRestricted(sale.total)}</div></div>{canViewTransactionItems && sale.items.length > 0 && <div className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm dark:border-slate-800">{sale.items.map((item) => <div key={item.id} className="flex justify-between gap-4 text-slate-600 dark:text-slate-300"><span>{item.name} × {item.quantity}{canViewTransactionCosts && item.costPrice != null && <span className="ml-2 text-xs text-slate-500">HPP {money(item.costPrice)}</span>}</span><span>{moneyOrRestricted(item.lineTotal)}</span></div>)}</div>}</article>)}</div> : <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">Belum ada transaksi pada pesantren ini.</div>}
          {canViewWalletLedger && <div className="mt-6"><h3 className="font-semibold text-slate-900 dark:text-white">Mutasi saldo terbaru</h3><div className="mt-2 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950/40"><tr><th className="p-3">Waktu</th><th className="p-3">Jenis / Referensi</th>{canViewWalletBalances && <><th className="p-3 text-right">Perubahan</th><th className="p-3 text-right">Saldo akhir</th></>}</tr></thead><tbody className="divide-y divide-slate-200 dark:divide-slate-800">{snapshot.walletLedger.map((entry) => <tr key={entry.id}><td className="p-3 text-xs">{new Intl.DateTimeFormat("id-ID", { dateStyle: "short", timeStyle: "short", timeZone: snapshot.timeZone }).format(new Date(entry.createdAt))}</td><td className="p-3">{entry.type} · {entry.reference}</td>{canViewWalletBalances && <><td className="p-3 text-right">{moneyOrRestricted(entry.amount)}</td><td className="p-3 text-right">{moneyOrRestricted(entry.balanceAfter)}</td></>}</tr>)}</tbody></table></div></div>}</div>}
        {legacyArchiveImportEnabled && activeTab === "migration" && <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="font-semibold text-slate-900 dark:text-white">Pratinjau impor saldo dan transaksi</h2><p className="mt-1 max-w-3xl text-sm text-slate-500">Cocokkan dompet dan produk dengan data pesantren. Pastikan saldo awal dan seluruh penjualan yang akan diimpor sudah sesuai.</p></div>
            <button type="button" onClick={() => void runFinancialPreview()} disabled={financialBusy || busy} className={outlineClass}><RefreshCw className={financialBusy ? "h-4 w-4 animate-spin" : "h-4 w-4"} />{financialBusy ? "Menghitung…" : financialPreview ? "Hitung ulang pratinjau" : "Muat arsip dan pratinjau"}</button>
          </div>
          <div role="note" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100"><strong>Pratinjau arsip:</strong> belum ada data yang ditulis. Dompet dan baris produk harus dipetakan secara eksplisit; riwayat penjualan harus dinyatakan lengkap dan saldonya cocok. Penerapan memerlukan konfirmasi tambahan dan izin Admin Keuangan. HPP historis yang tidak tersedia tidak akan dihitung dari harga pokok produk saat ini.</div>
          {financialBusy && <div role="status" className="flex items-center gap-2 rounded-xl border border-slate-200 p-4 text-sm text-slate-500 dark:border-slate-800"><Loader2 className="h-4 w-4 animate-spin" />Membaca arsip pesantren dan memeriksa pemetaan…</div>}
          {financialPreview && <div className="space-y-5">
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="text-xs text-slate-500">Dompet arsip</p><p className="mt-1 text-xl font-semibold">{financialPreview.counts.sourceWallets}</p><p className="text-xs text-slate-500">{financialPreview.counts.readyWallets} lolos pemeriksaan</p></div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="text-xs text-slate-500">Transaksi arsip</p><p className="mt-1 text-xl font-semibold">{financialPreview.counts.sourceTransactions}</p><p className="text-xs text-slate-500">{financialPreview.counts.readyTransactions} tanggal dan item valid</p></div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"><p className="text-xs text-slate-500">Baris produk</p><p className="mt-1 text-xl font-semibold">{financialPreview.counts.sourceItems}</p><p className="text-xs text-slate-500">{financialPreview.counts.mappedProducts} sudah dipetakan</p></div>
              <div className={financialPreview.blockingCount ? "rounded-xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/30" : "rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/30"}><p className="text-xs">Pemeriksaan penghambat</p><p className="mt-1 text-xl font-semibold">{financialPreview.blockingCount}</p><p className="text-xs">{financialPreview.canApply ? "Semua pemeriksaan pratinjau terpenuhi" : "Perlu pemetaan atau perbaikan data"}</p></div>
            </section>
            {financialDirty && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100">Data sumber atau pemetaan berubah. Buat pratinjau baru sebelum melanjutkan.</div>}
            <section className="space-y-3">
              <div><h3 className="font-semibold text-slate-900 dark:text-white">1. Pemetaan wallet dan saldo pembuka</h3><p className="mt-1 text-xs text-slate-500">Referensi arsip ditampilkan sebagai kode tersamar. Saldo tujuan harus nol dan belum memiliki riwayat.</p></div>
              {financialPreview.wallets.length ? financialPreview.wallets.map((wallet) => <article key={wallet.sourceRef} className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-start justify-between gap-2"><div><div className="font-medium text-slate-900 dark:text-white">{wallet.studentLabel || "Wallet tanpa label santri"}</div><div className="font-mono text-xs text-slate-500">Ref arsip {wallet.sourceRef.slice(0, 12)}</div></div><div className="text-right text-xs text-slate-500">Saldo akhir arsip <strong className="text-slate-800 dark:text-slate-200">{money(wallet.closingBalance)}</strong><br />Penjualan terhitung <strong className="text-slate-800 dark:text-slate-200">{money(wallet.salesTotal)}</strong></div></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm">Dompet tujuan
                    <select value={financialMappings.wallets[wallet.sourceRef]?.targetWalletId || ""} onChange={(e) => { setFinancialMappings((current) => ({ ...current, wallets: { ...current.wallets, [wallet.sourceRef]: { ...current.wallets[wallet.sourceRef], targetWalletId: e.target.value || undefined } } })); markFinancialMappingChanged(); }} disabled={financialBusy || financialApplyBusy || busy} className={inputClass}>
                      <option value="">Pilih dompet santri</option>
                      {financialPreview.targetWalletOptions.map((target) => <option key={target.walletId} value={target.walletId}>{target.student} · {target.nis || "tanpa NIS"} · saldo {money(target.balance)} · {target.status === "active" ? "aktif" : "diblokir"}</option>)}
                    </select>
                  </label>
                  <label className="text-sm">Saldo pembuka hasil konfirmasi (rupiah)
                    <input type="number" min="0" step="1" inputMode="numeric" value={financialMappings.wallets[wallet.sourceRef]?.openingBalance ?? ""} onChange={(e) => { const value = e.target.value; setFinancialMappings((current) => ({ ...current, wallets: { ...current.wallets, [wallet.sourceRef]: { ...current.wallets[wallet.sourceRef], openingBalance: value === "" ? undefined : Number(value) } } })); markFinancialMappingChanged(); }} disabled={financialBusy || financialApplyBusy || busy} className={inputClass} />
                  </label>
                </div>
                {wallet.targetStudentLabel && <p className="text-xs text-slate-500">Santri tujuan: {wallet.targetStudentLabel} · {wallet.targetStudentNis || "tanpa NIS"} · perkiraan saldo akhir {money(wallet.expectedClosingBalance ?? 0)}</p>}
              </article>) : <div className="rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-500 dark:border-slate-700">Tidak ada dompet arsip yang dapat dipetakan.</div>}
            </section>
            <section className="space-y-3">
              <div><h3 className="font-semibold text-slate-900 dark:text-white">2. Pemetaan produk per baris transaksi</h3><p className="mt-1 text-xs text-slate-500">Pemetaan per baris produk menghindari pencocokan otomatis berdasarkan nama. Harga dan jumlah arsip tetap diperiksa terhadap total transaksi.</p></div>
              {financialPreview.transactions.some((transaction) => transaction.items.length > 0) ? financialPreview.transactions.flatMap((transaction) => transaction.items.map((item) => <article key={item.itemRef} className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-[1fr_1fr] dark:border-slate-800">
                <div><div className="font-medium text-slate-900 dark:text-white">{item.name}</div><div className="mt-1 text-xs text-slate-500">{transaction.createdAt ? new Intl.DateTimeFormat("id-ID", { dateStyle: "short", timeZone: snapshot.timeZone }).format(new Date(transaction.createdAt)) : "Tanggal tidak valid"} · {item.quantity} × {money(item.unitPrice)} = {moneyOrRestricted(item.lineTotal)}</div><div className="mt-1 font-mono text-[11px] text-slate-400">Transaksi {transaction.sourceRef.slice(0, 12)}</div></div>
                <label className="text-sm">Produk tujuan
                  <select value={financialMappings.products[item.itemRef] || ""} onChange={(e) => { setFinancialMappings((current) => ({ ...current, products: { ...current.products, [item.itemRef]: e.target.value } })); markFinancialMappingChanged(); }} disabled={financialBusy || financialApplyBusy || busy} className={inputClass}>
                    <option value="">Pilih produk</option>
                    {financialPreview.targetProductOptions.map((target) => <option key={target.id} value={target.id}>{target.sku || "tanpa SKU"} · {target.name} · {target.status === "active" ? "aktif" : "diarsipkan"}</option>)}
                  </select>
                </label>
              </article>)) : <div className="rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-500 dark:border-slate-700">Tidak ada baris produk yang ditemukan.</div>}
            </section>
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 text-sm text-slate-700 dark:border-slate-800 dark:text-slate-200">
              <input type="checkbox" checked={financialMappings.confirmCompleteHistory} onChange={(e) => { setFinancialMappings((current) => ({ ...current, confirmCompleteHistory: e.target.checked })); markFinancialMappingChanged(); }} disabled={financialBusy || financialApplyBusy || busy} className="mt-0.5" />
              <span>Saya telah memastikan seluruh penjualan pada periode impor tersedia dan saldo awal sesuai dengan saldo akhir setiap dompet.</span>
            </label>
            {financialPreview.warnings.length > 0 && <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30"><h3 className="font-semibold text-amber-900 dark:text-amber-100">Catatan pemeriksaan</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900 dark:text-amber-100">{financialPreview.warnings.map((warning) => <li key={warning.code}>{cooperativeFinancialWarningLabel(warning.code)} · {warning.count}</li>)}</ul></section>}
            {financialPreview.issues.length > 0 && <section role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/30"><h3 className="font-semibold text-rose-900 dark:text-rose-100">Masalah yang menghambat ({financialPreview.blockingCount})</h3><ul className="mt-2 space-y-1 text-sm text-rose-900 dark:text-rose-100">{financialPreview.issues.map((issue, index) => <li key={issue.code + issue.recordRef + index}>{cooperativeFinancialIssueLabel(issue.code)}{issue.recordRef ? " · referensi " + issue.recordRef : ""}</li>)}</ul></section>}
            {!financialPreview.applyEnabled && <div role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">Impor arsip belum tersedia. Anda tetap dapat meninjau hasil pencocokan dan pemetaan.</div>}
            {financialPreview.canApply && financialPreview.applyEnabled && !financialDirty && canTopUp && <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-900 dark:bg-emerald-950/30"><p className="text-sm text-emerald-900 dark:text-emerald-100">Pemetaan sudah sesuai. Saldo dan transaksi akan diperbarui bersama setelah impor diterapkan.</p><button type="button" onClick={() => void applyFinancialHistory()} disabled={financialApplyBusy || financialBusy || busy} className={primaryClass}>{financialApplyBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{financialApplyBusy ? "Menerapkan…" : "Terapkan impor arsip"}</button></div>}
            {financialPreview.canApply && financialPreview.applyEnabled && !financialDirty && !canTopUp && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">Pemeriksaan arsip lolos, tetapi akun ini belum memiliki izin Keuangan untuk menerapkan impor. Minta Admin dengan izin Keuangan untuk melanjutkan.</div>}
            <div role="note" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">Status "siap" berarti pemeriksaan awal lolos dan belum berarti data sudah dipindahkan. Pastikan arsip lengkap serta hasil saldo sudah sesuai sebelum penerapan.</div>
          </div>}
          {!financialPreview && !financialBusy && <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">Muat arsip untuk melihat kandidat dompet, transaksi, dan pilihan tujuan pesantren ini.</div>}
        </div>}
      </div>}
    </section>

    {productDraft && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={(e) => void saveProduct(e)} className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between"><div><h2 className="font-semibold text-slate-900 dark:text-white">{productDraft.id ? "Ubah produk" : "Produk baru"}</h2><p className="mt-1 text-xs text-slate-500">Harga dan stok divalidasi kembali di basis data.</p></div><button type="button" aria-label="Tutup" onClick={() => setProductDraft(null)} className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button></div><div className="grid gap-3 sm:grid-cols-2">{productDraft.id ? <label className="text-sm">Kode produk<input readOnly maxLength={48} value={productDraft.sku} className={inputClass + " opacity-75"} /></label> : <div role="note" className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800 dark:border-sky-400/20 dark:bg-sky-400/5 dark:text-sky-200 sm:col-span-2">Kode produk koperasi dibuat otomatis saat disimpan mengikuti Naming Series pesantren.</div>}<label className="text-sm">Nama<input required maxLength={180} value={productDraft.name} onChange={(e) => setProductDraft({ ...productDraft, name: e.target.value })} className={inputClass} /></label><label className="text-sm">Kategori<select required value={productDraft.categoryReferenceId} onChange={(e) => setProductDraft({ ...productDraft, categoryReferenceId: e.target.value })} className={inputClass}><option value="">Pilih kategori produk</option>{snapshot.productCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>{!snapshot.productCategories.length && <span className="mt-1 block text-xs text-amber-700">Buka Pengaturan kategori modul ini untuk menambahkan pilihan baku.</span>}</label>{canViewProductPrices && <label className="text-sm">Harga jual<input required type="number" min="0" step="100" value={productDraft.price} onChange={(e) => setProductDraft({ ...productDraft, price: e.target.value })} className={inputClass} /></label>}{canViewProductCosts && <label className="text-sm">Harga pokok<input required type="number" min="0" step="100" value={productDraft.costPrice} onChange={(e) => setProductDraft({ ...productDraft, costPrice: e.target.value })} className={inputClass} /></label>}{!productDraft.id && <label className="text-sm">Stok awal<input required type="number" min="0" step="1" value={productDraft.stock} onChange={(e) => setProductDraft({ ...productDraft, stock: e.target.value })} className={inputClass} /></label>}<label className="text-sm">Batas stok minimum<input required type="number" min="0" step="1" value={productDraft.reorderPoint} onChange={(e) => setProductDraft({ ...productDraft, reorderPoint: e.target.value })} className={inputClass} /></label><label className="text-sm">Kedaluwarsa<input type="date" value={productDraft.expiryDate} onChange={(e) => setProductDraft({ ...productDraft, expiryDate: e.target.value })} className={inputClass} /></label></div><div className="flex justify-end gap-2"><button type="button" className={outlineClass} onClick={() => setProductDraft(null)}>Batal</button><button type="submit" className={primaryClass} disabled={busy || (productDraft.id ? !canUpdateProduct : !canCreateProduct)}>{busy ? "Menyimpan…" : "Simpan produk"}</button></div></form></div>}

    {supplierDraft && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={(e) => void saveSupplier(e)} className="w-full max-w-lg space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between"><h2 className="font-semibold text-slate-900 dark:text-white">{supplierDraft.id ? "Ubah pemasok" : "Pemasok baru"}</h2><button type="button" aria-label="Tutup" onClick={() => setSupplierDraft(null)} className="rounded p-1 text-slate-400"><X className="h-5 w-5" /></button></div><label className="block text-sm">Nama / perusahaan<input required maxLength={180} value={supplierDraft.name} onChange={(e) => setSupplierDraft({ ...supplierDraft, name: e.target.value })} className={inputClass} /></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Kategori<select required value={supplierDraft.categoryReferenceId} onChange={(e) => setSupplierDraft({ ...supplierDraft, categoryReferenceId: e.target.value })} className={inputClass}><option value="">Pilih kategori pemasok</option>{snapshot.supplierCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>{canViewSupplierPic && <label className="text-sm">PIC<input maxLength={120} value={supplierDraft.pic} onChange={(e) => setSupplierDraft({ ...supplierDraft, pic: e.target.value })} className={inputClass} /></label>}</div>{canViewSupplierContact && <label className="block text-sm">Kontak<input maxLength={80} value={supplierDraft.contact} onChange={(e) => setSupplierDraft({ ...supplierDraft, contact: e.target.value })} className={inputClass} /></label>}<div className="flex justify-end gap-2"><button type="button" className={outlineClass} onClick={() => setSupplierDraft(null)}>Batal</button><button type="submit" className={primaryClass} disabled={busy || (supplierDraft.id ? !canUpdateSupplier : !canCreateSupplier)}>{busy ? "Menyimpan…" : "Simpan pemasok"}</button></div></form></div>}

    {topUpWallet && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><form onSubmit={(e) => void submitTopUp(e)} className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between"><div><h2 className="font-semibold text-slate-900 dark:text-white">Isi Saldo Dompet</h2><p className="mt-1 text-xs text-slate-500">{topUpWallet.student} · saldo {moneyOrRestricted(topUpWallet.balance)}</p></div><button type="button" aria-label="Tutup" onClick={() => setTopUpWallet(null)} className="rounded p-1 text-slate-400"><X className="h-5 w-5" /></button></div><label className="block text-sm">Jumlah<input required type="number" min="1" max="100000000" step="1000" value={topUpAmount} onChange={(e) => setTopUpAmount(e.target.value)} className={inputClass} /></label><label className="block text-sm">Referensi penerimaan Finance<input required maxLength={180} value={topUpReference} onChange={(e) => setTopUpReference(e.target.value)} placeholder="Nomor kuitansi / transaksi" className={inputClass} /></label><p className="text-xs text-amber-700 dark:text-amber-300">Akun harus memiliki izin Keuangan. Aplikasi menyimpan referensi, tetapi belum memverifikasinya ke bank atau layanan pembayaran. Cocokkan pembayaran sebelum mencatat pengisian saldo.</p><div className="flex justify-end gap-2"><button type="button" className={outlineClass} onClick={() => setTopUpWallet(null)}>Batal</button><button type="submit" className={primaryClass} disabled={busy || !topUpAmount || !topUpReference.trim()}>{busy ? "Mencatat…" : "Catat pengisian saldo"}</button></div></form></div>}
    </ERPSectionNavigation>
  </main>;
}

