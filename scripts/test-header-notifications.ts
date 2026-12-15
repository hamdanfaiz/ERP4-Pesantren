import assert from "node:assert/strict";
import { projectHeaderNotifications } from "../src/lib/headerNotifications";

const announcements = [
  { id: "a", title: "Pengumuman", content: "Isi", status: "Sent", date: "2026-11-01", readByCurrentUser: false },
  { id: "draft", title: "Draf", status: "Draft" },
  { id: "scheduled", status: "Scheduled" },
];
const messages = [
  { id: "m", toUserId: "me", fromName: "Pengirim", body: "Pesan", status: "sent", createdAt: "2026-11-02T12:00:00Z" },
  { id: "other", toUserId: "other", body: "Rahasia", status: "sent" },
  { id: "archived", toUserId: "me", status: "archived" },
  { id: "read", toUserId: "me", status: "read", createdAt: "2026-10-01" },
];
const result = projectHeaderNotifications(announcements, messages, "me", true);
assert.deepEqual(result.map(item => item.key), ["message:m", "announcement:a", "message:read"]);
assert.deepEqual(result.map(item => item.unread), [true, true, false]);
assert.equal(projectHeaderNotifications(announcements, [], "me")[0].unread, false);
assert.deepEqual(projectHeaderNotifications(announcements, messages, ""), []);
assert.equal(projectHeaderNotifications([], Array.from({ length: 20 }, (_, i) => ({
  id: String(i), toUserId: "me", status: "sent", body: "x".repeat(200), createdAt: "2026-10-01",
})), "me").length, 10);
assert.equal(projectHeaderNotifications([], [{ id: "x", toUserId: "me", status: "sent", body: "x".repeat(200) }], "me")[0].preview.length, 180);
console.log("Header notification projection checks passed.");
