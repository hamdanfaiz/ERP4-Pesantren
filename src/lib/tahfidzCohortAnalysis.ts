export type TahfidzCohortMonth = { month: string; ayahs: number; students: number };
export type TahfidzCohort = { id: string; name: string; months: TahfidzCohortMonth[] };
export type TahfidzCohortAnalysis = { startMonth: string; endMonth: string; groups: TahfidzCohort[] };

const validMonth = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const count = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
function monthIndex(month: string) {
  const [year, number] = month.split("-").map(Number);
  return year * 12 + number - 1;
}

export function normalizeTahfidzCohortAnalysis(value: any): TahfidzCohortAnalysis | null {
  if (!value || value.tooManyGroups !== false || !validMonth(value.startMonth) || !validMonth(value.endMonth)
    || monthIndex(value.endMonth) - monthIndex(value.startMonth) !== 6
    || !Array.isArray(value.groups) || value.groups.length > 500) return null;
  const ids = new Set<string>();
  for (const group of value.groups) {
    if (!group || typeof group.id !== "string" || !/^[0-9a-f-]{36}$/i.test(group.id) || ids.has(group.id)
      || typeof group.name !== "string" || !group.name.trim() || !Array.isArray(group.months) || group.months.length !== 6) return null;
    ids.add(group.id);
    if (group.months.some((m: any, i: number) => !m || !validMonth(m.month)
      || monthIndex(m.month) !== monthIndex(value.startMonth) + i || !count(m.ayahs) || !count(m.students)
      || m.students > m.ayahs || (m.ayahs > 0 && m.students === 0))) return null;
  }
  return { startMonth: value.startMonth, endMonth: value.endMonth,
    groups: value.groups.map((g: TahfidzCohort) => ({ id: g.id, name: g.name,
      months: g.months.map(m => ({ month: m.month, ayahs: m.ayahs, students: m.students })) })) };
}

export function summarizeTahfidzCohort(group: TahfidzCohort) {
  const last = group.months.at(-1)!;
  const previous = group.months.at(-2)!;
  return { totalAyahs: group.months.reduce((sum, month) => sum + month.ayahs, 0),
    latestAyahs: last.ayahs, previousAyahs: previous.ayahs, change: last.ayahs - previous.ayahs };
}
