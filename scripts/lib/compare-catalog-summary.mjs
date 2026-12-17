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

export function compareCatalogDetails(expected, actual) {
  function index(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('Expected catalog details.');
    const entries = new Map();
    for (const row of rows) {
      if (!row || typeof row.kind !== 'string' || !/^[a-z_]+$/.test(row.kind)
        || typeof row.name !== 'string' || !row.name
        || typeof row.fingerprint !== 'string' || !/^[0-9a-f]{32}$/.test(row.fingerprint)) {
        throw new Error('Invalid catalog detail.');
      }
      const key = row.kind + ':' + row.name;
      if (entries.has(key)) throw new Error('Duplicate catalog detail.');
      entries.set(key, row);
    }
    return entries;
  }
  const a = index(expected), b = index(actual);
  const kinds = [...new Set([...a.values(), ...b.values()].map((row) => row.kind))].sort();
  return kinds.map((kind) => {
    const left = [...a].filter(([, row]) => row.kind === kind);
    const right = [...b].filter(([, row]) => row.kind === kind);
    const missing = left.filter(([key]) => !b.has(key)).map(([, row]) => row.name).sort();
    const extra = right.filter(([key]) => !a.has(key)).map(([, row]) => row.name).sort();
    const changed = left.filter(([key, row]) => b.has(key) && b.get(key).fingerprint !== row.fingerprint)
      .map(([, row]) => row.name).sort();
    return { kind, productionCount: left.length, localCount: right.length,
      missingCount: missing.length, extraCount: extra.length, changedCount: changed.length,
      examples: { missing: missing.slice(0, 50), extra: extra.slice(0, 50), changed: changed.slice(0, 50) } };
  });
}
