import assert from "node:assert/strict";
import { buildCbtParticipantCards } from "../src/lib/cbtParticipantCards";
import { isRolePermissionAllowed } from "../src/rbac";

const rows = [
  { assignmentId: "a", studentName: "  Aisyah ", className: "VII A", examTitle: "Matematika", score: 99 },
  { assignmentId: "b", studentName: "", className: "VII B", examTitle: "Fikih", score: 80 },
];
assert.deepEqual(buildCbtParticipantCards([...rows, rows[0]], new Set(["a", "b", "unknown"])), [
  { assignmentId: "a", studentName: "Aisyah", className: "VII A", examTitle: "Matematika" },
]);
assert.deepEqual(buildCbtParticipantCards(rows, new Set()), []);
assert.equal(isRolePermissionAllowed("Admin", "cbt.action.print-participant-cards"), true);
assert.equal(isRolePermissionAllowed("Santri", "cbt.action.print-participant-cards"), false);
assert.equal(isRolePermissionAllowed("Admin", "cbt.action.print-participant-cards", { "cbt.action.print-participant-cards": false }), false);
console.log("Kartu peserta CBT lulus.");
