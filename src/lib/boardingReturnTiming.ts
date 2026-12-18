/** Unknown historical times are never interpreted as on-time returns. */
export function boardingReturnDelay(expected?: string | null, actual?: string | null): number | null {
  if (!expected || !actual) return null;
  const planned = Date.parse(expected), returned = Date.parse(actual);
  if (!Number.isFinite(planned) || !Number.isFinite(returned)) return null;
  return Math.max(0, Math.floor((returned - planned) / 60_000));
}
