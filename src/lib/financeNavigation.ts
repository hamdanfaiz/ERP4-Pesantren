export type FinanceNavigationItem = { id: string; label: string; group?: string };

const sectionGroupOrder = ["Tagihan", "Pembayaran", "Pengeluaran", "Buku & Rekonsiliasi", "Laporan", "Pengaturan"];
const billSectionGroups: Record<string, string> = {
  bills: "Tagihan",
  waivers: "Tagihan",
  reminders: "Tagihan",
  cashier: "Pembayaran",
  aging: "Laporan",
  discounts: "Laporan",
  "student-statement": "Laporan",
};

function financeTabGroup(id: string) {
  if (id === "gateway") return "Pembayaran";
  if (id === "ledger") return "Buku & Rekonsiliasi";
  if (id === "expenses") return "Pengeluaran";
  return "Tagihan";
}

/** Groups the permission-filtered Finance sections for the shared responsive navigation. */
export function buildFinanceNavigationSections({
  financeTabs,
  billSections,
  canShowCollections,
  isAdmin,
}: {
  financeTabs: readonly FinanceNavigationItem[];
  billSections: readonly FinanceNavigationItem[];
  canShowCollections: boolean;
  isAdmin: boolean;
}): Array<FinanceNavigationItem & { group: string }> {
  const sections = [
    ...financeTabs.flatMap(item => item.id === "bills"
      ? billSections.map(section => ({ ...section, group: billSectionGroups[section.id] || "Tagihan" }))
      : [{ ...item, group: financeTabGroup(item.id) }]),
    ...(canShowCollections ? [{ id: "collections", label: "Laporan Penerimaan", group: "Laporan" }] : []),
    ...(isAdmin ? [{ id: "references", label: "Pengaturan Referensi", group: "Pengaturan" }] : []),
  ];
  const groupOrder = new Map(sectionGroupOrder.map((group, index) => [group, index]));
  return sections.sort((a, b) => (groupOrder.get(a.group) ?? sectionGroupOrder.length)
    - (groupOrder.get(b.group) ?? sectionGroupOrder.length));
}
