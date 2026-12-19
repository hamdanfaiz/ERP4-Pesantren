type Rule = {
  id: string; campaign_id: string; payment_method: string; effective_on: string; status: string;
};
type Receipt = {
  id: string; campaign_id: string; payment_method: string; fund_type: string;
  received_at: string; status: string; linked: boolean; amount: string;
};
type Campaign = { id: string; fundType: string };

function validDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

const jakartaDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit",
});

// Match the database's Asia/Jakarta date for timestamptz receipts.
export function donationReceiptDay(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  if (!validDay(value.slice(0, 10))) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = jakartaDay.formatToParts(date);
  const part = (type: string) => parts.find(p => p.type === type)?.value || "";
  const day = part("year") + "-" + part("month") + "-" + part("day");
  return validDay(day) ? day : null;
}

// Propose only confirmed, unlinked receipts with a matching campaign and one
// latest approved rule. The server repeats all checks when creating each draft.
export function planAccountingDonations(rules: Rule[], receipts: Receipt[], campaigns: Campaign[]) {
  const counts = new Map<string, number>();
  for (const receipt of receipts) counts.set(receipt.id, (counts.get(receipt.id) || 0) + 1);
  const drafts: { sourceId: string; ruleId: string; date: string }[] = [];
  for (const receipt of receipts) {
    if (!receipt.id || counts.get(receipt.id) !== 1 || receipt.linked || receipt.status !== "confirmed") continue;
    // The journal writer accepts positive whole rupiah amounts only.
    if (!/^\d+(?:\.0+)?$/.test(receipt.amount) || BigInt(receipt.amount.split(".")[0]) <= 0n) continue;
    const campaign = campaigns.find(c => c.id === receipt.campaign_id);
    if (!campaign || campaign.fundType !== receipt.fund_type) continue;
    const day = donationReceiptDay(receipt.received_at);
    if (!day) continue;
    const applicable = rules.filter(r => r.id && r.status === "approved" && r.campaign_id === receipt.campaign_id &&
      r.payment_method === receipt.payment_method && validDay(r.effective_on) && r.effective_on <= day)
      .sort((a, b) => b.effective_on.localeCompare(a.effective_on));
    if (!applicable.length || (applicable.length > 1 && applicable[0].effective_on === applicable[1].effective_on)) continue;
    drafts.push({ sourceId: receipt.id, ruleId: applicable[0].id, date: day });
  }
  drafts.sort((a, b) => a.date.localeCompare(b.date) || a.sourceId.localeCompare(b.sourceId));
  return { drafts: drafts.slice(0, 25), remaining: Math.max(0, drafts.length - 25) };
}
