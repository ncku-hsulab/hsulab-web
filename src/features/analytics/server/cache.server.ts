/**
 * Process-local memo for provider reports. Concurrent callers share one request; a result
 * is reused for `ttl`, and a failure for a short while so an outage is not hammered.
 */
const entries = new Map<string, { expires: number; value: Promise<unknown> }>();
const failureTtl = 30_000;

export function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = entries.get(key);
  if (hit && hit.expires > now) return hit.value as Promise<T>;
  const entry = { expires: now + ttl, value: load() as Promise<unknown> };
  entries.set(key, entry);
  entry.value.catch(() => {
    if (entries.get(key) === entry) entry.expires = Math.min(entry.expires, now + failureTtl);
  });
  return entry.value as Promise<T>;
}

/** Test hook. */
export function clearCache() {
  entries.clear();
}
