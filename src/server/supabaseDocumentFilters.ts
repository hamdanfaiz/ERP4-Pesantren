import { createHash } from "node:crypto";

export type DocumentDirection = "incoming" | "outgoing" | "internal";
export type DocumentStatusGroup = "all" | "approval" | "archive";

export type DocumentListFilters = {
  search: string;
  direction: DocumentDirection | null;
  statusGroup: DocumentStatusGroup;
  view: "all" | "incoming" | "outgoing" | "approval" | "archive" | "ocr";
};

const DIRECTIONS = new Set<DocumentDirection>(["incoming", "outgoing", "internal"]);
const STATUS_GROUPS = new Set<DocumentStatusGroup>(["all", "approval", "archive"]);

function singleQueryValue(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new TypeError(`Parameter ${label} tidak valid.`);
  return value;
}

export function parseDocumentListFilters(input: {
  search?: unknown;
  direction?: unknown;
  statusGroup?: unknown;
  view?: unknown;
}): DocumentListFilters {
  const rawSearch = singleQueryValue(input.search, "search") || "";
  if (/[\u0000-\u001f\u007f]/.test(rawSearch)) throw new TypeError("Parameter pencarian tidak valid.");
  const search = rawSearch.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (Array.from(search).length > 120) throw new TypeError("Pencarian maksimal 120 karakter.");

  const rawDirection = singleQueryValue(input.direction, "direction");
  const direction = rawDirection && rawDirection !== "all" ? rawDirection : null;
  if (direction && !DIRECTIONS.has(direction as DocumentDirection)) throw new TypeError("Filter jenis dokumen tidak valid.");

  const rawStatusGroup = singleQueryValue(input.statusGroup, "statusGroup") || "all";
  if (!STATUS_GROUPS.has(rawStatusGroup as DocumentStatusGroup)) throw new TypeError("Filter status dokumen tidak valid.");

  const rawView = singleQueryValue(input.view, "view") || "all";
  if (!["all", "incoming", "outgoing", "approval", "archive", "ocr"].includes(rawView)) {
    throw new TypeError("Bagian Dokumen Digital tidak valid.");
  }

  return {
    search,
    direction: direction as DocumentDirection | null,
    statusGroup: rawStatusGroup as DocumentStatusGroup,
    view: rawView as DocumentListFilters["view"],
  };
}

function quotePostgrestValue(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"`;
}

export function buildDocumentSearchFilter(search: string, columns: readonly string[] = ["document_number", "subject"]): string | null {
  if (!search) return null;
  const literal = search.replace(/[\\%_]/g, "\\$&");
  const pattern = quotePostgrestValue(`%${literal}%`);
  return columns
    .map((column) => `${column}.ilike.${pattern}`)
    .join(",");
}

export function buildDocumentListLogicFilter(search: string, cursorCondition?: string, searchColumns: readonly string[] = ["document_number", "subject"]): string | null {
  const searchFilter = buildDocumentSearchFilter(search, searchColumns);
  if (searchFilter && cursorCondition) {
    return `and(or(${searchFilter}),or(${cursorCondition}))`;
  }
  return searchFilter || cursorCondition || null;
}

export function documentListFilterFingerprint(filters: DocumentListFilters, tenantId: string, scope: Record<string, boolean> = {}): string {
  return createHash("sha256").update(JSON.stringify({ tenantId, filters, scope })).digest("base64url");
}
