/**
 * Process-local memo for provider reports. Concurrent callers share one request; a result
 * is reused for `ttl`, a failure for a short while so an outage is not hammered, and an
 * empty result just as briefly: new data (the first events after a release) shows up
 * within seconds instead of waiting out the full reuse time. Each web replica keeps its
 * own memo, so short reuse also keeps replicas from disagreeing for long.
 */
const entries = new Map<string, { expires: number; value: Promise<unknown> }>();
export const shortTtl = 20_000;

export function cached<T>(
  key: string,
  ttl: number,
  load: () => Promise<T>,
  isEmpty?: (value: T) => boolean,
): Promise<T> {
  const now = Date.now();
  const hit = entries.get(key);
  if (hit && hit.expires > now) return hit.value as Promise<T>;
  const entry = { expires: now + ttl, value: load() as Promise<unknown> };
  entries.set(key, entry);
  entry.value.then(
    (value) => {
      let empty = false;
      try {
        empty = Boolean(isEmpty?.(value as T));
      } catch {
        // A report of an unexpected shape is treated as not worth keeping long.
        empty = true;
      }
      if (empty && entries.get(key) === entry)
        entry.expires = Math.min(entry.expires, Date.now() + shortTtl);
    },
    () => {
      if (entries.get(key) === entry) entry.expires = Math.min(entry.expires, now + shortTtl);
    },
  );
  return entry.value as Promise<T>;
}

/** Test hook. */
export function clearCache() {
  entries.clear();
}
