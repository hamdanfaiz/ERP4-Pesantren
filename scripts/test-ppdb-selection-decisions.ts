import assert from "node:assert/strict";
import { listPpdbSelectionDecisions, mutatePpdbSelectionDecision, previewPpdbSelection } from "../src/server/supabasePpdb";

const tenant = "e8500000-0000-4000-8000-000000000001";
const actor = "e8500000-0000-4000-8000-000000000011";
const grade = "e8500000-0000-4000-8000-000000000021";
const track = "e8500000-0000-4000-8000-000000000031";
const candidate = "e8500000-0000-4000-8000-000000000041";
const decision = "e8500000-0000-4000-8000-000000000051";
const requestId = "e8500000-0000-4000-8000-000000000061";
const workflow = { examScores: { math: 80, science: 80, english: 80, tpa: 80, quran: 80 },
  interviewScores: { academicPotential: 4, personality: 4, communication: 4 } };
const weights = { exam: 60, interview: 40, religious: 0 };
async function main() {
  const originalFetch = globalThis.fetch;
  process.env.SUPABASE_URL = "https://unit.invalid";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
  process.env.PII_FINGERPRINT_KEY = "a".repeat(64);
  let mutation: any;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    let body: unknown;
    if (url.pathname.endsWith("/tenants")) body = [{ id: tenant }];
    else if (url.pathname.endsWith("/tenant_reference_items")) body = [{ id: grade, name: "VII" }];
    else if (url.pathname.endsWith("/ppdb_selection_tracks")) body = [{ id: track, grade_id: grade, name: "Jalur", quota: 1, active: true, revision: 2 }];
    else if (url.pathname.endsWith("/ppdb_selection_cohort_token")) body = "cohort-token";
    else if (url.pathname.endsWith("/ppdb_selection_decision_checked")) { mutation = JSON.parse(String(init?.body)); body = { id: decision }; }
    else if (url.pathname.endsWith("/ppdb_selection_decisions")) {
      assert.equal(url.searchParams.get("tenant_id"), "eq." + tenant);
      body = [{ id: decision, candidate_id: candidate, requested_at: "2026-12-18T10:00:00+00:00", state: "pending" }];
    } else if (url.pathname.endsWith("/candidates")) {
      assert.equal(url.searchParams.get("tenant_id"), "eq." + tenant);
      body = [{ id: candidate, registration_id: "UJI-1", name: "Calon Uji", grade_level_reference_id: grade,
        stage: "Interview", workflow_data: workflow, created_at: "2026-12-18T10:00:00+00:00" }];
    } else throw new Error("Unexpected endpoint " + url.pathname);
    return new Response(JSON.stringify(body), { status: 200 });
  };
  try {
    const preview = await previewPpdbSelection(tenant, { gradeId: grade, trackId: track, weights, quota: 1 });
    assert.equal(preview.trackRevision, 2);
    assert.equal(preview.rows[0].score, 80);
    assert.ok(!("evidence" in preview.rows[0]));
    const input = { action: "request", requestId, candidateId: candidate, gradeId: grade, trackId: track,
      trackRevision: 2, weights, quota: 1, rank: 1, evidenceHash: preview.rows[0].evidenceHash, outcome: "accepted", reason: "Rapat panitia" };
    await mutatePpdbSelectionDecision(tenant, actor, "Admin", input);
    assert.equal(mutation.p.cohortHash, "cohort-token");
    assert.equal(mutation.p.score, 80);
    assert.deepEqual(mutation.p.evidence.examScores, workflow.examScores);
    await assert.rejects(() => mutatePpdbSelectionDecision(tenant, actor, "Admin", { ...input, evidenceHash: "stale" }), /berubah/);
    const page = await listPpdbSelectionDecisions(tenant, actor, "Admin", { state: "pending" });
    assert.equal(page.decisions[0].name, "Calon Uji");
    await assert.rejects(() => listPpdbSelectionDecisions(tenant, actor, "Admin", { state: "pending", cursor: { createdAt: "bad", id: decision } }));
  } finally { globalThis.fetch = originalFetch; }
  console.log("Uji keputusan seleksi PPDB lulus.");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
