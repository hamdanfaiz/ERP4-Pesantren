export function compareCatalogFingerprints(canonical, replayed) {
  const changed = Object.keys(canonical).filter((key) => key in replayed && canonical[key] !== replayed[key]);
  const onlyCanonical = Object.keys(canonical).filter((key) => !(key in replayed));
  const onlyReplayed = Object.keys(replayed).filter((key) => !(key in canonical));
  const byKind = {};
  for (const key of changed) {
    const kind = key.split(':', 1)[0];
    byKind[kind] = (byKind[kind] || 0) + 1;
  }
  const blocking = changed.some((key) => !key.startsWith('column_position:'))
    || onlyCanonical.length > 0 || onlyReplayed.length > 0;
  return { changed, onlyCanonical, onlyReplayed, byKind, blocking };
}
