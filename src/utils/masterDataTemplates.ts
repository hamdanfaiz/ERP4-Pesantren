import type { SupabaseStructureCategory } from "../services/masterDataApi";
import { downloadTransferCsv } from "./dataTransferCsv";

export const STUDENT_TRANSFER_HEADERS = [
  "id", "name", "nis", "gender", "grade", "className", "nik", "nisn", "phone", "email",
  "parentName", "parentPhone", "address", "dormitory", "room", "status",
];
export const STRUCTURE_TRANSFER_HEADERS = [
  "id", "name", "category", "status", "parentId", "grade", "capacity", "genderRestriction", "location",
];
export type TransferDataset = "Santri" | SupabaseStructureCategory;
export function downloadMasterDataTemplate(dataset: TransferDataset) {
  const headers = dataset === "Santri" ? STUDENT_TRANSFER_HEADERS : STRUCTURE_TRANSFER_HEADERS;
  downloadTransferCsv(`templat-${dataset.toLocaleLowerCase("id-ID")}.csv`, headers, []);
}
