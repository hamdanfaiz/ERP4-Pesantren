import { boardingReturnDelay } from "./boardingReturnTiming";
import { tenantDate } from "./tenantTimeZone";
import type { BoardingPermit } from "../services/boardingPermitsApi";

export type BoardingDelayRow = {
  studentId: string; name: string; nis: string; returns: number; lateReturns: number; lateMinutes: number;
};

/** Dates follow the pesantren timezone. Missing timing is never counted as on time. */
export function boardingLateReturnReport(permits: BoardingPermit[], from: string, until: string, timeZone: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(until) || from > until) {
    return { rows: [] as BoardingDelayRow[], unknownTiming: 0 };
  }
  const rows = new Map<string, BoardingDelayRow>();
  const seen = new Set<string>();
  let unknownTiming = 0;
  for (const permit of permits) {
    if (permit.status !== "Returned" || seen.has(permit.id)) continue;
    seen.add(permit.id);
    const date = permit.returnedAt ? tenantDate(permit.returnedAt, timeZone) : "";
    if (!date) { unknownTiming += 1; continue; }
    if (date < from || date > until) continue;
    const delay = boardingReturnDelay(permit.expectedReturnAt, permit.returnedAt);
    if (delay === null) { unknownTiming += 1; continue; }
    const row = rows.get(permit.studentId) || { studentId: permit.studentId, name: permit.santriName,
      nis: permit.nis, returns: 0, lateReturns: 0, lateMinutes: 0 };
    row.returns += 1;
    if (delay > 0) { row.lateReturns += 1; row.lateMinutes += delay; }
    rows.set(permit.studentId, row);
  }
  return { rows: [...rows.values()].sort((a, b) => b.lateMinutes - a.lateMinutes || b.lateReturns - a.lateReturns
    || a.name.localeCompare(b.name, "id") || a.studentId.localeCompare(b.studentId)), unknownTiming };
}
