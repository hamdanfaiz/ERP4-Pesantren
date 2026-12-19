type Rule = { id: string; event: string; status: string; effective_on: string };
type Source = { source_id: string; source_kind: string; source_date: string; linked: boolean };
export type AccrualDraft = { sourceId: string; ruleId: string; date: string };

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Only propose accruals with a uniquely applicable approved rule. Payment
// classification and posting remain separate reviewed operations.
export function planAccountingAccruals(rules: Rule[], sources: Source[]) {
  const eligible = rules.filter(r => r.event === "accrual" && r.status === "approved" && validDate(r.effective_on));
  const counts = new Map<string, number>();
  for (const s of sources) counts.set(s.source_id, (counts.get(s.source_id) || 0) + 1);
  const drafts: AccrualDraft[] = [];
  for (const s of sources) {
    if (s.source_kind !== "bill" || s.linked || counts.get(s.source_id) !== 1 || !validDate(s.source_date)) continue;
    const applicable = eligible.filter(r => r.effective_on <= s.source_date)
      .sort((a, b) => b.effective_on.localeCompare(a.effective_on));
    if (!applicable.length || (applicable.length > 1 && applicable[0].effective_on === applicable[1].effective_on)) continue;
    drafts.push({ sourceId: s.source_id, ruleId: applicable[0].id, date: s.source_date });
  }
  drafts.sort((a, b) => a.date.localeCompare(b.date) || a.sourceId.localeCompare(b.sourceId));
  return { drafts: drafts.slice(0, 25), remaining: Math.max(0, drafts.length - 25) };
}
