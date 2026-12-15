// Compare per-kind catalog fingerprints without storing function definitions or application rows.
export function compareCatalogSummary(expected, actual) {
  function index(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('Expected a nonempty catalog summary.');
    const entries = new Map();
    for (const row of rows) {
      if (!row || typeof row.kind !== 'string' || !/^[a-z_]+$/.test(row.kind)
        || !Number.isSafeInteger(row.object_count) || row.object_count < 1
        || typeof row.fingerprint !== 'string' || !/^[0-9a-f]{32}$/.test(row.fingerprint)
        || entries.has(row.kind)) throw new Error('Invalid or duplicate catalog kind.');
      entries.set(row.kind, row);
    }
    return entries;
  }
  const a = index(expected);
  const b = index(actual);
  const kinds = [...new Set([...a.keys(), ...b.keys()])].sort();
  const differences = kinds.filter((kind) => {
    const left = a.get(kind), right = b.get(kind);
    return !left || !right || left.object_count !== right.object_count || left.fingerprint !== right.fingerprint;
  }).map((kind) => ({
    kind, productionCount: a.get(kind)?.object_count ?? 0, localCount: b.get(kind)?.object_count ?? 0,
  }));
  return { status: differences.length ? 'different' : 'matched', comparedKinds: kinds.length, differences };
}
