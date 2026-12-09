/**
 * Fixed-window counters per key (a member, a client address, a token). Expired keys are
 * dropped and, at capacity, the least recently used keys go; no limiter forgets every count
 * at once, and an active key keeps its count.
 * Per process: several website instances would each keep their own counts.
 */
type Window = { until: number; count: number };

export class FixedWindowLimiter {
  private readonly hits = new Map<string, Window>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxKeys = 10_000,
  ) {}

  /** Counts one use. Returns 0 when allowed, otherwise the seconds until the window resets. */
  take(key: string, now = Date.now()): number {
    const entry = this.hits.get(key);
    if (entry && entry.until > now) {
      // Most recently used goes last, so eviction takes idle keys first.
      this.hits.delete(key);
      this.hits.set(key, entry);
      entry.count++;
      return entry.count > this.limit ? Math.max(1, Math.ceil((entry.until - now) / 1000)) : 0;
    }
    if (entry) this.hits.delete(key);
    else if (this.hits.size >= this.maxKeys) this.evict(now);
    this.hits.set(key, { until: now + this.windowMs, count: 1 });
    return 0;
  }

  /** Test helper: forget every count. */
  reset() {
    this.hits.clear();
  }

  private evict(now: number) {
    for (const [key, entry] of this.hits) if (entry.until <= now) this.hits.delete(key);
    // Map keeps insertion order and hits move a key to the end: the first keys are the least
    // recently used.
    for (const key of this.hits.keys()) {
      if (this.hits.size < this.maxKeys) break;
      this.hits.delete(key);
    }
  }
}
