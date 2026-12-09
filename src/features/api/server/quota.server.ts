/**
 * Fixed-window counters for the versioned API: per subject for writes and Crossref lookups,
 * per client address (and overall) for introspecting unknown tokens at Portal.
 */
import { FixedWindowLimiter } from "@/server/rate-limit.server";

export const apiQuotas = {
  /** State-changing and rendering calls, per subject. */
  write: new FixedWindowLimiter(300, 60_000),
  /** Crossref lookups and DOI confirmation, per subject. */
  doi: new FixedWindowLimiter(30, 60_000),
  /** Portal introspection of tokens not in the cache, per client address. */
  introspectClient: new FixedWindowLimiter(60, 60_000),
  /** Portal introspection overall. */
  introspectAll: new FixedWindowLimiter(600, 60_000),
};
