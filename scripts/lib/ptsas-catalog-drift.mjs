import { compareCatalogSummary } from './compare-catalog-summary.mjs';

export const PTSAS_PROJECT_REF = 'ptsasgdvgrbdtgyqieie';
const MARKER = '\nselect jsonb_object_agg(kind, fingerprints';

// Reuse the catalog definition used by the isolated rehearsal. No application
// rows, sequence values, Auth records, or Storage objects are selected.
export function buildPtsasCatalogQuery(source) {
  const offset = source.lastIndexOf(MARKER);
  if (offset < 0 || !source.includes('objects as (')) {
    throw new Error('Catalog source marker not found.');
  }
  return source.slice(0, offset) + [
    'select jsonb_build_object(',
    "  'context', jsonb_build_object(",
    "    'server_version_num', current_setting('server_version_num'),",
    "    'search_path', current_setting('search_path')),",
    "  'summary', (select coalesce(jsonb_agg(jsonb_build_object(",
    "    'kind', kind, 'object_count', object_count, 'fingerprint', fingerprint",
    '  ) order by kind collate "C"), \'[]\'::jsonb) from (',
    '    select kind, count(*)::integer as object_count,',
    '      md5(string_agg(object_name || \':\' || fingerprint, E\'\\n\' order by object_name collate "C")) as fingerprint',
    '    from objects group by kind',
    '  ) kinds),',
    "  'ledger', (select jsonb_build_object(",
    "    'object_count', count(*), 'first_version', min(version), 'last_version', max(version),",
    "    'fingerprint', md5(jsonb_agg(jsonb_build_array(version, name) order by version collate \"C\")::text)",
    '  ) from supabase_migrations.schema_migrations)',
    ') as snapshot;'
  ].join('\n');
}

function validateLedger(ledger) {
  if (!ledger || !Number.isSafeInteger(ledger.object_count) || ledger.object_count < 1
    || typeof ledger.first_version !== 'string' || !/^\d{14}$/.test(ledger.first_version)
    || typeof ledger.last_version !== 'string' || !/^\d{14}$/.test(ledger.last_version)
    || ledger.first_version > ledger.last_version
    || typeof ledger.fingerprint !== 'string' || !/^[0-9a-f]{32}$/.test(ledger.fingerprint)) {
    throw new Error('Invalid migration ledger summary.');
  }
}

export function comparePtsasSnapshot(reference, ledgerReference, actual, declaredProject) {
  if (declaredProject !== PTSAS_PROJECT_REF
    || reference.project_ref !== PTSAS_PROJECT_REF || ledgerReference.project_ref !== PTSAS_PROJECT_REF) {
    throw new Error('The declared project must be PTSAS.');
  }
  if (!actual || !actual.context || typeof actual.context.server_version_num !== 'string'
    || typeof actual.context.search_path !== 'string') throw new Error('Invalid catalog context.');
  validateLedger(ledgerReference.ledger);
  validateLedger(actual.ledger);
  const catalog = compareCatalogSummary(reference.summary, actual.summary);
  const contextMatches = reference.context.server_version_num === actual.context.server_version_num
    && reference.context.search_path === actual.context.search_path;
  const ledgerMatches = ['object_count', 'first_version', 'last_version', 'fingerprint']
    .every((field) => ledgerReference.ledger[field] === actual.ledger[field]);
  return {
    status: catalog.status === 'matched' && contextMatches && ledgerMatches ? 'matched' : 'different',
    contextMatches, ledgerMatches, comparedKinds: catalog.comparedKinds, differences: catalog.differences
  };
}
