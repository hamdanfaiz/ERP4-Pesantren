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
assert.throws(
  () => auditServerApiAuthRoutes(source.replace('notification", requireXenditSignature,', 'notification",')),
  /must verify the provider signature/,
  'The route-policy check must detect an Xendit callback without its configured callback-token middleware.',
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

function routeBlock(routeDeclaration) {
  const start = source.indexOf(routeDeclaration);
  const end = source.indexOf('\n  app.', start + routeDeclaration.length);
  assert.ok(start >= 0 && end > start, `Expected route declaration: ${routeDeclaration}`);
  return source.slice(start, end);
}
for (const declaration of [
  'app.get("/api/users/access-reviews/monthly"',
  'app.post("/api/users/access-reviews/monthly"',
]) {
  const route = routeBlock(declaration);
  assert.match(route, /requireAuth/, `${declaration} requires authentication`);
  assert.match(route, /requireTenantAdmin/, `${declaration} is scoped to an active tenant Admin`);
  assert.match(route, /requireUserManagementPermission\("users\.action\.manage-access"\)/,
    `${declaration} requires the existing access-management RBAC action`);
  assert.match(route, /actor\.tenantId/, `${declaration} derives tenant scope from the authenticated profile`);
  assert.doesNotMatch(route, /req\.query\.tenantId|req\.body\?\.tenantId/,
    `${declaration} does not accept tenant scope from the browser`);
}
const accessReviewWriteRoute = routeBlock('app.post("/api/users/access-reviews/monthly"');
assert.match(accessReviewWriteRoute, /req\.body\?\.snapshotSha256/,
  'access attestation binds to the reviewed snapshot sent by the authorized client');

for (const declaration of [
  'app.get("/api/public/marketplace/catalog"',
  'app.post("/api/public/marketplace/visits"',
  'app.post("/api/public/marketplace/order-requests"',
]) {
  const route = routeBlock(declaration);
  assert.match(route, /marketplaceRuntimeEnabled/, `${declaration} fails closed when Marketplace is disabled`);
  assert.match(route, /getPublishedPublicMarketplaceTenant/, `${declaration} requires a tenant-published public Marketplace`);
}
for (const declaration of [
  'app.post("/api/public/marketplace/visits"',
  'app.post("/api/public/marketplace/order-requests"',
]) assert.match(routeBlock(declaration), /consumePublicMarketplaceRateLimit/, `${declaration} is rate-limited`);
assert.match(await readFile(new URL('../src/server/supabaseMarketplace.ts', import.meta.url), 'utf8'),
  /order\?\.privacyConsent !== true/, 'public Marketplace requests require contact consent in the server service');
const acceptPublicMarketplaceRequest = routeBlock('app.post("/api/marketplace/public-order-requests/:requestId/accept"');
for (const permission of ['marketplace.action.create-order', 'marketplace.field.order-identities', 'marketplace.field.order-items'])
  assert.ok(acceptPublicMarketplaceRequest.includes(`requireMarketplacePermission(actor, "${permission}")`), `public request acceptance requires ${permission}`);
const declinePublicMarketplaceRequest = routeBlock('app.post("/api/marketplace/public-order-requests/:requestId/decline"');
for (const permission of ['marketplace.action.transition-order', 'marketplace.field.order-identities'])
  assert.ok(declinePublicMarketplaceRequest.includes(`requireMarketplacePermission(actor, "${permission}")`), `public request decline requires ${permission}`);

const counselingSummaryReadRoute = routeBlock('app.get("/api/boarding/counseling/shared-summaries"');
assert.match(counselingSummaryReadRoute, /requireAuth/, 'shared summaries require authentication');
assert.match(counselingSummaryReadRoute, /boarding\.tab\.counseling-consent/,
  'shared summaries require the Santri/Wali counseling portal tab');
assert.match(counselingSummaryReadRoute, /boarding\.action\.read-counseling-summary/,
  'shared summaries require a separate recipient read permission');

const counselingSummaryWriteRoute = routeBlock('app.put("/api/boarding/counseling/:sessionId/shared-summary"');
assert.match(counselingSummaryWriteRoute, /requireAuth/, 'summary publication requires authentication');
for (const permission of [
  'boarding.tab.counseling',
  'boarding.action.publish-counseling-summary',
  'boarding.field.counseling-student-identifiers',
  'boarding.field.counseling-notes',
]) assert.ok(counselingSummaryWriteRoute.includes('requireActorRolePermission(actor, "' + permission + '")'),
  'summary publication requires ' + permission);

const cardActorStart = source.indexOf('const printableCardActor = async');
const cardActorEnd = source.indexOf('const printableCardRouteError', cardActorStart);
assert.ok(cardActorStart >= 0 && cardActorEnd > cardActorStart, 'Printable-card actor gate exists');
const cardActor = source.slice(cardActorStart, cardActorEnd);
for (const required of [
  'requireMasterDataAdmin(actor)',
  '"master-data.tab.students"',
  '"master-data.action.print-student-card"',
  'requireAlumniPermission(actor, "alumni.action.print-card")',
  'requireCooperativePermission(actor, "cooperative.action.print-wallet-card")',
]) assert.ok(cardActor.includes(required), `Card reads and print requests require ${required}`);

const cardReadAndPrintRoutes = [
  'app.get("/api/printable-cards/:kind/designs"',
  'app.get("/api/printable-cards/:kind/designs/:id/artwork"',
  'app.get("/api/printable-cards/:kind/history"',
  'app.post("/api/printable-cards/:kind/requests"',
  'app.post("/api/printable-cards/:kind/reprints"',
];
for (const declaration of cardReadAndPrintRoutes) {
  const route = routeBlock(declaration);
  assert.match(route, /requireAuth/, `${declaration} requires authentication`);
  assert.match(route, /printableCardActor\(/, `${declaration} requires card-kind and tenant authorization`);
}

const saveCardDesignRoute = routeBlock('app.post("/api/printable-cards/:kind/designs"');
for (const permission of [
  'master-data.action.manage-student-card-designs',
  'alumni.action.manage-card-designs',
  'cooperative.action.manage-wallet-card-designs',
]) assert.ok(saveCardDesignRoute.includes(permission), `Design writes require ${permission}`);
assert.throws(
  () => assert.match(saveCardDesignRoute.replace('master-data.action.manage-student-card-designs', ''),
    /master-data\.action\.manage-student-card-designs/),
  'The card-design policy check detects a missing student-design manager guard',
);

const printableDesignSource = await readFile(new URL('../src/server/printableCardDesigns.ts', import.meta.url), 'utf8');
assert.match(printableDesignSource, /\.eq\("tenant_id", tenant\)/, 'Saved card designs are tenant-scoped');
assert.match(printableDesignSource, /\.eq\("kind", kind\)/, 'Saved card designs are kind-scoped');
assert.match(printableDesignSource, /storage\.from\(bucket\)\.download\(path\(tenant, kind, design\.artwork_hash, design\.content_type\)\)/,
  'Card artwork is read from its tenant and kind scoped private-storage path');

// Mutation check proves the guard catches a private route that accidentally loses requireAuth.
const profileRoute = 'app.get("/api/auth/profile", requireAuth,';
assert.ok(source.includes(profileRoute), 'Expected profile route declaration was not found for mutation check.');
assert.throws(
  () => auditServerApiAuthRoutes(source.replace(profileRoute, 'app.get("/api/auth/profile",')),
  /GET \/api\/auth\/profile is not explicitly protected/,
  'The route-policy check must detect an accidentally unguarded private API route.',
);

console.log(`Passed: ${policy.privateRoutes.length} private API routes require authentication; ${policy.publicCount} explicit public routes and ${policy.closedCount} deny-only routes are allowlisted.`);
