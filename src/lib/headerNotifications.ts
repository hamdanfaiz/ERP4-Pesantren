export type HeaderNotification = {
  key: string;
  kind: "announcement" | "message";
  title: string;
  preview: string;
  date: string;
  unread: boolean;
};

export function hasPendingCounselingConsent(requests: unknown[], role: string): boolean {
  if (role !== "Santri" && role !== "Walisantri") return false;
  const decisionField = role === "Walisantri" ? "guardianDecision" : "studentDecision";
  return requests.some((value) => {
    const row = record(value);
    if (!row) return false;
    const status = text(row.status).toLowerCase();
    const decision = text(row[decisionField]).toLowerCase();
    return !["declined", "consumed"].includes(status) && ["pending", "withdrawn"].includes(decision);
  });
}

const text = (value: unknown): string => typeof value === "string" ? value.trim() : "";
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;

// The announcement API already enforces the caller's audience and permissions.
// Direct messages are further restricted here to messages addressed to this user.
export function projectHeaderNotifications(
  announcements: unknown[], messages: unknown[], userId: string, canAcknowledgeAnnouncements = false,
): HeaderNotification[] {
  if (!userId) return [];
  const result: HeaderNotification[] = [];
  for (const value of announcements) {
    const row = record(value);
    if (!row || text(row.status).toLowerCase() !== "sent" || !text(row.id)) continue;
    result.push({
      key: "announcement:" + text(row.id), kind: "announcement",
      title: text(row.title) || "Pengumuman", preview: text(row.content).slice(0, 180),
      date: text(row.date), unread: canAcknowledgeAnnouncements && row.readByCurrentUser === false,
    });
  }
  for (const value of messages) {
    const row = record(value);
    if (!row || text(row.toUserId) !== userId || !text(row.id)
      || !["sent", "read"].includes(text(row.status).toLowerCase())) continue;
    result.push({
      key: "message:" + text(row.id), kind: "message",
      title: text(row.fromName) || "Pesan langsung", preview: text(row.body).slice(0, 180),
      date: text(row.createdAt), unread: text(row.status).toLowerCase() === "sent",
    });
  }
  const time = (date: string) => Number.isFinite(Date.parse(date)) ? Date.parse(date) : 0;
  return result.sort((a, b) => time(b.date) - time(a.date) || a.key.localeCompare(b.key)).slice(0, 10);
}
