/** Bound session lookup and delivery together, before the outbox lease expires. */
export async function withOfflineDeadline<T>(operation: (signal: AbortSignal) => Promise<T>, milliseconds = 20000): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("Waktu sinkronisasi terlampaui."));
    }, milliseconds);
  });
  try { return await Promise.race([operation(controller.signal), timeout]); }
  finally { if (timer !== undefined) clearTimeout(timer); }
}
