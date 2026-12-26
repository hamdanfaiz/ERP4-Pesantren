export function accountingGroup(id: string) {
  if (["masters", "entities", "periods", "funds-master", "dimensions-master", "unit-links"].includes(id)) return "Pengaturan";
  if (["journals", "balance", "ledger", "bank"].includes(id)) return "Buku & Rekonsiliasi";
  if (["reports", "presentation", "consolidation", "funds", "dimensions"].includes(id)) return "Laporan";
  if (["tax", "payroll", "payables", "assets", "budget"].includes(id)) return "Pengelolaan";
  return "Jurnal Lintas Modul";
}
