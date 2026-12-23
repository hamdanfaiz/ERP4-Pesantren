import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { auditServerApiAuthRoutes } from './api-route-auth-policy.mjs';

const source = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
const policy = auditServerApiAuthRoutes(source);
assert.throws(
  () => auditServerApiAuthRoutes(source.replace('notification", requireMidtransSignature,', 'notification",')),
  /must verify the provider signature/,
  'The route-policy check must detect an unverified payment notification.',
);
assert.throws(
  () => auditServerApiAuthRoutes(source.replace('), requireResendBillSignature, async', '), async')),
  /must verify the provider signature/,
  'The route-policy check must detect an unverified billing webhook.',
);

for (const route of [
  'app.get("/api/ppdb/candidates/:candidateId/interview-appointment"',
  'app.post("/api/ppdb/candidates/:candidateId/interview-appointment"',
  'app.post("/api/ppdb/interview-appointments/:appointmentId/transition"',
]) {
  const routeStart = source.indexOf(route);
  assert.notEqual(routeStart, -1, `Interview route is registered: ${route}`);
  const routeEnd = source.indexOf('\n  app.', routeStart + route.length);
  const routeBlock = source.slice(routeStart, routeEnd < 0 ? source.length : routeEnd);
  assert.match(routeBlock, /ppdbRuntimeEnabled\s*\|\|\s*!ppdbInterviewScheduleEnabled/, `${route} fails closed unless PPDB interview scheduling is enabled`);
}
const interviewGetStart = source.indexOf('app.get("/api/ppdb/candidates/:candidateId/interview-appointment"');
const interviewGetEnd = source.indexOf('\n  app.', interviewGetStart + 1);
const interviewGetBlock = source.slice(interviewGetStart, interviewGetEnd);
assert.match(interviewGetBlock, /ppdb\.field\.interview-notes/, 'candidate read response respects per-user interview-note permission');
const interviewPostStart = source.indexOf('app.post("/api/ppdb/candidates/:candidateId/interview-appointment"');
const interviewPostEnd = source.indexOf('\n  app.', interviewPostStart + 1);
const interviewPostBlock = source.slice(interviewPostStart, interviewPostEnd);
assert.match(interviewPostBlock, /ppdb\.field\.interview-notes/, 'interview-note writes require the field permission');
assert.match(interviewPostBlock, /Object\.hasOwn\(req\.body \|\| \{\}, "notes"\)/, 'actors without note-field access cannot submit even an empty note field');
const interviewTransitionStart = source.indexOf('app.post("/api/ppdb/interview-appointments/:appointmentId/transition"');
const interviewTransitionEnd = source.indexOf('\n  app.', interviewTransitionStart + 1);
const interviewTransitionBlock = source.slice(interviewTransitionStart, interviewTransitionEnd);

for (const [block, permission, label] of [
  [interviewGetBlock, 'ppdb.field.candidate-directory', 'interview schedule reads require candidate-directory access'],
  [interviewGetBlock, 'ppdb.field.selection-status', 'interview schedule reads require selection-status access'],
  [interviewGetBlock, 'ppdb.field.interview-schedule', 'interview schedule reads require schedule-field access'],
  [interviewGetBlock, 'ppdb.field.interviewers', 'interview schedule reads require interviewer-field access'],
  [interviewPostBlock, 'ppdb.action.manage-interviews', 'scheduling and rescheduling require the manage-interviews action'],
  [interviewPostBlock, 'ppdb.field.candidate-directory', 'scheduling requires candidate-directory access'],
  [interviewPostBlock, 'ppdb.field.selection-status', 'scheduling requires selection-status access'],
  [interviewPostBlock, 'ppdb.field.interview-schedule', 'scheduling requires schedule-field access'],
  [interviewPostBlock, 'ppdb.field.interviewers', 'scheduling requires interviewer-field access'],
  [interviewTransitionBlock, 'ppdb.field.interview-schedule', 'status transitions require schedule-field access'],
  [interviewTransitionBlock, 'ppdb.action.cancel-interviews', 'cancellation requires its own action permission'],
  [interviewTransitionBlock, 'ppdb.action.manage-interviews', 'completion requires its own action permission'],
]) {
  assert.ok(block.includes(`requirePpdbPermission(actor, "${permission}")`), label);
}
assert.match(interviewGetBlock, /isRolePermissionAllowed\(actor\.role as UserRole, "hris\.field\.employee-directory"/,
  'interview schedule reads require access to the HRIS employee directory');
assert.match(interviewPostBlock, /isRolePermissionAllowed\(actor\.role as UserRole, "hris\.field\.employee-directory"/,
  'scheduling requires access to the HRIS employee directory');

function assertPpdbStageWritePolicy(text) {
  const routeStart = text.indexOf('app.patch("/api/ppdb/candidates/:candidateId"');
  const routeEnd = text.indexOf('\n  app.', routeStart + 1);
  assert.ok(routeStart >= 0 && routeEnd > routeStart, 'PPDB candidate PATCH route exists');
  const route = text.slice(routeStart, routeEnd);
  for (const required of [
    'requireAuth',
    'loadPpdbActor(uid)',
    'requirePpdbPermission(actor, "ppdb.field.candidate-directory")',
    'requirePpdbCandidatePatchPermissions(actor, req.body)',
    'updateSupabasePpdbCandidate(actor.tenantId, actor.uid, req.params.candidateId, req.body)',
  ]) assert.ok(route.includes(required), `Candidate writes require ${required}`);
  const helperStart = text.indexOf('const requirePpdbCandidatePatchPermissions =');
  const helperEnd = text.indexOf('const loadAcademicActor', helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart, 'PPDB patch permission helper exists');
  const helper = text.slice(helperStart, helperEnd);
  for (const permission of ['ppdb.action.update-stage', 'ppdb.field.selection-status']) {
    assert.ok(helper.includes(`requirePpdbPermission(actor, "${permission}")`), `Stage writes require ${permission}`);
  }
}
assertPpdbStageWritePolicy(source);
assert.throws(
  () => assertPpdbStageWritePolicy(source.replace('requirePpdbPermission(actor, "ppdb.action.update-stage")', '')),
  'The stage permission check detects a missing action guard',
);

// Mutation check proves the guard catches a private route that accidentally loses requireAuth.
const profileRoute = 'app.get("/api/auth/profile", requireAuth,';
assert.ok(source.includes(profileRoute), 'Expected profile route declaration was not found for mutation check.');
assert.throws(
  () => auditServerApiAuthRoutes(source.replace(profileRoute, 'app.get("/api/auth/profile",')),
  /GET \/api\/auth\/profile is not explicitly protected/,
  'The route-policy check must detect an accidentally unguarded private API route.',
);

console.log(`Passed: ${policy.privateRoutes.length} private API routes require authentication; ${policy.publicCount} explicit public routes and ${policy.closedCount} deny-only routes are allowlisted.`);
