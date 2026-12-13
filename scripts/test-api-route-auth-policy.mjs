import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { auditServerApiAuthRoutes } from './api-route-auth-policy.mjs';

const source = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
const policy = auditServerApiAuthRoutes(source);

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

// Mutation check proves the guard catches a private route that accidentally loses requireAuth.
const profileRoute = 'app.get("/api/auth/profile", requireAuth,';
assert.ok(source.includes(profileRoute), 'Expected profile route declaration was not found for mutation check.');
assert.throws(
  () => auditServerApiAuthRoutes(source.replace(profileRoute, 'app.get("/api/auth/profile",')),
  /GET \/api\/auth\/profile is not explicitly protected/,
  'The route-policy check must detect an accidentally unguarded private API route.',
);

console.log(`Passed: ${policy.privateRoutes.length} private API routes require authentication; ${policy.publicCount} explicit public routes and ${policy.closedCount} deny-only routes are allowlisted.`);
