import React from "react";
import { createRoot } from "react-dom/client";
import { FinanceBillEmailSchedule } from "../../src/components/FinanceBillEmailSchedule";

const result = document.createElement("output");
result.id = "test-result"; result.textContent = "pending"; document.body.append(result);
const cursor = { at: "2026-12-20T00:00:00.123456+00:00", id: "00000000-0000-4000-8000-000000000001" };
const job = (id: string, status: string) => ({ id, bill_id: id, scheduled_at: "2026-12-20T00:00:00Z", status });
const calls: string[] = [];
const request = async (path: string) => {
  calls.push(path);
  const params = new URL(path, location.origin).searchParams;
  return { enabled: true, counts: { failed: 2, sent: 100 }, next: params.has("at") || params.has("status") ? null : cursor,
    jobs: params.has("status") ? [job("failed", "failed")] : params.has("at") ? [job("older", "sent")] : [job("newer", "sent")] };
};
createRoot(document.getElementById("root")!).render(<FinanceBillEmailSchedule bills={[
  { id: "newer", santriName: "Baru", type: "SPP", period: "Uji", status: "unpaid" },
  { id: "older", santriName: "Lama", type: "SPP", period: "Uji", status: "unpaid" },
  { id: "failed", santriName: "Gagal", type: "SPP", period: "Uji", status: "unpaid" },
]} timeZone="Asia/Jakarta" request={request} />);
const wait = async (test: () => boolean) => {
  for (let i = 0; i < 100; i++) { if (test()) return; await new Promise(r => setTimeout(r, 50)); }
  throw Error("Timeout: " + document.body.textContent?.slice(0, 200));
};
const button = (label: string) => [...document.querySelectorAll("button")].find(b => b.textContent === label);
(async () => {
  await wait(() => !!button("Muat pengingat berikutnya"));
  button("Muat pengingat berikutnya")!.click();
  await wait(() => !!document.body.textContent?.includes("Lama"));
  const paged = new URL(calls.at(-1)!, location.origin);
  if (paged.searchParams.get("at") !== cursor.at || paged.searchParams.get("id") !== cursor.id) throw Error("Cursor changed");
  button("Gagal (2)")!.click();
  await wait(() => !!document.body.textContent?.includes("Gagal ·"));
  if (new URL(calls.at(-1)!, location.origin).searchParams.get("status") !== "failed" || document.body.textContent?.includes("Lama ·"))
    throw Error("Status filter did not replace the page");
  result.textContent = "passed";
})().catch(e => { result.textContent = String(e); });
