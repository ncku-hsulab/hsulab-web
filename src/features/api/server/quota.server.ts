/**
 * Fixed-window counters for the versioned API: per subject for writes and Crossref lookups,
 * per client address (and overall) for introspecting unknown tokens at Portal.
 * ponytail: per-process memory; move to a shared atomic store before running several instances.
 */
type Window = { until: number; count: number };

export class FixedWindow {
  private readonly hits = new Map<string, Window>();
  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Counts one use; returns 0 when allowed, otherwise the seconds until the window resets. */
  take(key: string, now = Date.now()): number {
    const entry = this.hits.get(key);
    if (!entry || entry.until <= now) {
      if (this.hits.size > 10_000) this.hits.clear();
      this.hits.set(key, { until: now + this.windowMs, count: 1 });
      return 0;
    }
    entry.count++;
    return entry.count > this.limit ? Math.max(1, Math.ceil((entry.until - now) / 1000)) : 0;
  }

  reset() {
    this.hits.clear();
  }
}

export const apiQuotas = {
  /** State-changing and rendering calls, per subject. */
  write: new FixedWindow(300, 60_000),
  /** Crossref lookups and DOI confirmation, per subject. */
  doi: new FixedWindow(30, 60_000),
  /** Portal introspection of tokens not in the cache, per client address. */
  introspectClient: new FixedWindow(60, 60_000),
  /** Portal introspection overall. */
  introspectAll: new FixedWindow(600, 60_000),
};
