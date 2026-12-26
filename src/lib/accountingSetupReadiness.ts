export type AccountingSetupTab = "entities" | "masters" | "periods" | "journals";

export type AccountingSetupStep = {
  id: "entity" | "select-entity" | "accounts" | "posting-account" | "period" | "journal";
  title: string;
  description: string;
  tab: AccountingSetupTab | null;
};

export type AccountingSetupState = {
  entityCount: number;
  hasSelectedEntity: boolean;
  accountCount: number;
  postingAccountCount: number;
  periodCount: number;
  hasPostedJournal: boolean;
};

export function accountingSetupSteps(state: AccountingSetupState): AccountingSetupStep[] {
  if (state.entityCount === 0) {
    return [{
      id: "entity",
      title: "Badan hukum belum disiapkan",
      description: "Buat badan hukum agar COA, periode, jurnal, dan laporan memiliki cakupan yang jelas.",
      tab: "entities",
    }];
  }

  if (!state.hasSelectedEntity) {
    return [{
      id: "select-entity",
      title: "Pilih badan hukum",
      description: "Pilih badan hukum pada bagian atas sebelum mengelola akun dan periode.",
      tab: null,
    }];
  }

  const steps: AccountingSetupStep[] = [];
  if (state.accountCount === 0) {
    steps.push({
      id: "accounts",
      title: "Bagan akun belum disiapkan",
      description: "Tambahkan akun induk dan akun posting sesuai kebijakan akuntansi lembaga.",
      tab: "masters",
    });
  } else if (state.postingAccountCount === 0) {
    steps.push({
      id: "posting-account",
      title: "Akun posting belum tersedia",
      description: "Aktifkan akun yang boleh menerima jurnal setelah klasifikasinya ditinjau.",
      tab: "masters",
    });
  }

  if (state.periodCount === 0) {
    steps.push({
      id: "period",
      title: "Periode fiskal belum disiapkan",
      description: "Buat periode yang sesuai dengan tahun buku lembaga sebelum membuat jurnal.",
      tab: "periods",
    });
  }

  if (state.accountCount > 0 && state.postingAccountCount > 0 && state.periodCount > 0 && !state.hasPostedJournal) {
    steps.push({
      id: "journal",
      title: "Belum ada jurnal terposting",
      description: "Buat jurnal seimbang, lalu minta pengguna berbeda meninjau dan mempostingnya agar saldo serta laporan terbentuk.",
      tab: "journals",
    });
  }

  return steps;
}
