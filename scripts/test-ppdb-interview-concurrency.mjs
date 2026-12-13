import { execFileSync, spawn } from 'node:child_process';

const tenantId = 'c7600000-0000-4000-8000-000000000001';
const tenantSlug = 'ppdb-interview-race-test';
const actorId = 'c7600000-0000-4000-8000-000000000011';
const candidateIds = [
  'c7600000-0000-4000-8000-000000000101',
  'c7600000-0000-4000-8000-000000000102',
];
const employeeId = 'c7600000-0000-4000-8000-000000000301';
const referenceCode = 'UAT_PPDB_RACE_INTERVIEWER';
const holderName = 'ppdb-interview-race-holder';
const actorNames = ['ppdb-interview-race-a', 'ppdb-interview-race-b'];

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

function psqlArgs(dbUrl) {
  return [dbUrl, '-X', '-A', '-t', '-q', '-v', 'ON_ERROR_STOP=1'];
}

function query(dbUrl, sql, applicationName = 'ppdb-interview-race-check') {
  return execFileSync('psql', psqlArgs(dbUrl), {
    encoding: 'utf8',
    input: sql,
    env: { ...process.env, PGAPPNAME: applicationName },
    maxBuffer: 1024 * 1024,
  }).trim();
}

function startQuery(dbUrl, sql, applicationName) {
  const child = spawn('psql', psqlArgs(dbUrl), {
    env: { ...process.env, PGAPPNAME: applicationName },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const done = new Promise((resolve) => {
    child.on('error', (error) => resolve({ code: null, signal: null, stdout, stderr: `${stderr}${error.message}` }));
    child.on('close', (code, signal) => resolve({ code, signal, stdout, stderr }));
  });
  child.stdin.end(sql);
  return { child, done };
}

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function waitFor(dbUrl, sql, predicate, description, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let lastValue = '';
  while (Date.now() < deadline) {
    lastValue = query(dbUrl, sql);
    if (predicate(lastValue)) return lastValue;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${description}; last query result: ${lastValue || '<empty>'}`);
}

function localDbUrl() {
  const output = execFileSync('supabase', ['status', '-o', 'env'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 1024 * 1024,
  });
  const line = output.split(/\r?\n/).find((item) => item.startsWith('DB_URL='));
  if (!line) throw new Error('Supabase CLI did not expose DB_URL for the local stack');
  const value = line.slice('DB_URL='.length).trim().replace(/^['"]|['"]$/g, '');
  const parsed = new URL(value);
  if (!['postgresql:', 'postgres:'].includes(parsed.protocol)
    || !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)
    || parsed.pathname !== '/postgres') {
    throw new Error('PPDB interview concurrency tests only run against the local Supabase postgres database');
  }
  return value;
}

function cleanup(dbUrl) {
  query(dbUrl, `
    SELECT pg_terminate_backend(pid)
    FROM pg_stat_activity
    WHERE application_name IN ('${holderName}', '${actorNames[0]}', '${actorNames[1]}')
      AND pid <> pg_backend_pid();
    DELETE FROM public.ppdb_interview_appointment_events WHERE tenant_id = '${tenantId}'::uuid;
    DELETE FROM public.ppdb_interview_appointments WHERE tenant_id = '${tenantId}'::uuid;
    DELETE FROM public.candidates WHERE tenant_id = '${tenantId}'::uuid;
    DELETE FROM public.hris_employees WHERE tenant_id = '${tenantId}'::uuid;
    -- An active Admin profile seeds tenant reference defaults; remove all isolated
    -- tenant references before removing their creator profile and tenant.
    DELETE FROM public.tenant_reference_items WHERE tenant_id = '${tenantId}'::uuid;
    DELETE FROM public.organization_units WHERE tenant_id = '${tenantId}'::uuid;
    DELETE FROM public.tenant_naming_series_allocations WHERE tenant_id = '${tenantId}'::uuid;
    DELETE FROM public.tenant_naming_series_counters WHERE tenant_id = '${tenantId}'::uuid;
    DELETE FROM public.tenant_naming_series_events WHERE tenant_id = '${tenantId}'::uuid;
    DELETE FROM public.tenant_naming_series WHERE tenant_id = '${tenantId}'::uuid;
    DELETE FROM public.user_profiles WHERE id = '${actorId}'::uuid;
    DELETE FROM public.profiles WHERE tenant_id = '${tenantId}'::uuid;
    DELETE FROM auth.users WHERE id = '${actorId}'::uuid;
    DELETE FROM public.tenants WHERE id = '${tenantId}'::uuid;
  `);
}

function scheduleCall(candidateId) {
  return `
    SET ROLE service_role;
    SELECT public.manage_admin_ppdb_interview_appointment(
      '${tenantId}'::uuid, '${actorId}'::uuid, 'schedule', '${candidateId}'::uuid,
      '${employeeId}'::uuid, date_trunc('minute', now() + INTERVAL '3 days'),
      date_trunc('minute', now() + INTERVAL '3 days') + INTERVAL '1 hour',
      'Concurrent UAT', NULL::uuid
    );
    RESET ROLE;
  `;
}

async function main() {
  const dbUrl = localDbUrl();
  let holder;
  let actorA;
  let actorB;
  try {
    cleanup(dbUrl);
    query(dbUrl, `
      INSERT INTO public.tenants (id, slug, name, status)
      VALUES ('${tenantId}'::uuid, '${tenantSlug}', 'PPDB interview race test', 'active');
      INSERT INTO auth.users (
        id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at
      ) VALUES (
        '${actorId}'::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'ppdb-interview-race@test.invalid', '', now(), '{}', '{}', now(), now()
      );
      INSERT INTO public.profiles (user_id, tenant_id, email, display_name, role, status, module_permissions)
      VALUES ('${actorId}'::uuid, '${tenantId}'::uuid, 'ppdb-interview-race@test.invalid', 'Admin Uji', 'admin', 'active', '{"ppdb":true}');
      INSERT INTO public.tenant_reference_items (
        tenant_id, domain, code, name, description, status, created_by_user_id, updated_by_user_id
      ) VALUES (
        '${tenantId}'::uuid, 'hris_job_title', '${referenceCode}', 'Ustadz', 'Jabatan sintetis untuk tes konkurensi.', 'active',
        '${actorId}'::uuid, '${actorId}'::uuid
      );
      INSERT INTO public.tenant_reference_items (
        tenant_id, domain, code, name, description, status, nis_grade_code,
        created_by_user_id, updated_by_user_id
      ) VALUES (
        '${tenantId}'::uuid, 'academic_grade_level', 'UAT_GRADE_VII', 'VII',
        'Jenjang kelas tujuh sintetis untuk tes jadwal wawancara.', 'active', '07',
        '${actorId}'::uuid, '${actorId}'::uuid
      );
      INSERT INTO public.organization_units (
        id, tenant_id, code, name, unit_type, status, created_by_user_id, updated_by_user_id
      ) VALUES (
        'c7600000-0000-4000-8000-000000000501'::uuid, '${tenantId}'::uuid, 'PPDB', 'PPDB', 'lainnya', 'active',
        '${actorId}'::uuid, '${actorId}'::uuid
      );
      INSERT INTO public.candidates (id, tenant_id, registration_id, name, grade, stage) VALUES
        ('${candidateIds[0]}'::uuid, '${tenantId}'::uuid, 'RACE-001', 'Calon Uji A', 'VII', 'Interview'),
        ('${candidateIds[1]}'::uuid, '${tenantId}'::uuid, 'RACE-002', 'Calon Uji B', 'VII', 'Interview');
      INSERT INTO public.hris_employees (
        id, tenant_id, employee_number, full_name, job_title, department, employment_status,
        created_by_user_id, updated_by_user_id
      ) VALUES (
        '${employeeId}'::uuid, '${tenantId}'::uuid, 'RACE-EMP-001', 'Pewawancara Uji', 'Ustadz', 'PPDB', 'active',
        '${actorId}'::uuid, '${actorId}'::uuid
      );
    `);

    holder = startQuery(dbUrl, `
      BEGIN;
      SELECT pg_advisory_xact_lock(pg_catalog.hashtextextended(
        '${tenantId}:ppdb-interviewer:${employeeId}', 0
      ));
      SELECT pg_sleep(600);
      COMMIT;
    `, holderName);
    await waitFor(
      dbUrl,
      `SELECT count(*) FROM pg_stat_activity WHERE application_name = '${holderName}' AND wait_event = 'PgSleep';`,
      (value) => value === '1',
      'the synthetic interviewer lock holder to acquire its lock',
    );

    actorA = startQuery(dbUrl, scheduleCall(candidateIds[0]), actorNames[0]);
    actorB = startQuery(dbUrl, scheduleCall(candidateIds[1]), actorNames[1]);
    try {
      await waitFor(
        dbUrl,
        `SELECT count(*) FROM pg_stat_activity
         WHERE application_name IN ('${actorNames[0]}', '${actorNames[1]}') AND wait_event_type = 'Lock';`,
        (value) => value === '2',
        'both appointment writes to wait on the same interviewer lock',
      );
    } catch (error) {
      query(dbUrl, `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = '${holderName}';`);
      const [a, b] = await Promise.all([actorA.done, actorB.done]);
      throw new Error(`${error.message}\nActor A: ${a.stderr || a.stdout}\nActor B: ${b.stderr || b.stdout}`);
    }

    query(dbUrl, `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = '${holderName}';`);
    const [a, b] = await Promise.all([actorA.done, actorB.done]);
    const results = [a, b];
    const winners = results.filter((result) => result.code === 0);
    const rejected = results.filter((result) => result.code !== 0);
    requireCondition(winners.length === 1, `Expected one interview schedule to succeed; actor A: ${a.stderr || a.stdout}; actor B: ${b.stderr || b.stdout}`);
    requireCondition(rejected.length === 1, 'Expected the overlapping interview schedule to be rejected');
    requireCondition(
      rejected[0].stderr.includes('Jadwal pewawancara bertabrakan dengan jadwal lain'),
      `The losing schedule did not return the expected conflict error: ${rejected[0].stderr || rejected[0].stdout}`,
    );

    const integrity = query(dbUrl, `
      SELECT
        (SELECT count(*) FROM public.ppdb_interview_appointments
         WHERE tenant_id = '${tenantId}'::uuid AND interviewer_employee_id = '${employeeId}'::uuid AND status = 'scheduled')::text
        || ':' ||
        (SELECT count(*) FROM public.ppdb_interview_appointment_events
         WHERE tenant_id = '${tenantId}'::uuid AND event_type = 'scheduled')::text;
    `);
    requireCondition(integrity === '1:1', `Expected one appointment and one audit event after the race; got ${integrity}`);
    console.log('PPDB interview concurrency test passed: one winner, one overlap rejection, one appointment, and one audit event.');
  } finally {
    if (holder) {
      try { query(dbUrl, `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = '${holderName}';`); } catch {}
      await holder.done;
    }
    if (actorA) await actorA.done;
    if (actorB) await actorB.done;
    cleanup(dbUrl);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});



