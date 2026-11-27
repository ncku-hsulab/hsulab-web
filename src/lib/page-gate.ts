/**
 * Guards the "next page" requests of one cursor list: at most one in flight, each cursor
 * asked for once, a failed cursor only again on an explicit retry, and answers that arrive
 * after a reset (new filters, a fresh first page) recognised as stale.
 */
export type PageTicket = { readonly generation: number; readonly key: string };

export type PageGate = {
  /** Starts over; tickets handed out before are stale from now on. */
  reset(): void;
  /** A ticket when `cursor` should be fetched now; null at the end, while busy, or after a failure. */
  begin(cursor: unknown, options?: { retry?: boolean }): PageTicket | null;
  /** Whether a ticket still belongs to the current list (its answer may be applied). */
  current(ticket: PageTicket): boolean;
  /** Ends a request; returns false (and changes nothing) when the ticket is stale. */
  settle(ticket: PageTicket, ok: boolean): boolean;
  readonly busy: boolean;
};

/** Cursors are plain values (ids, `{ id, updatedAt }`); equal content means the same page. */
export function cursorKey(cursor: unknown): string {
  return JSON.stringify(cursor);
}

export function createPageGate(): PageGate {
  let generation = 0;
  let inFlight: string | null = null;
  let failed: string | null = null;
  const loaded = new Set<string>();
  return {
    reset() {
      generation += 1;
      inFlight = null;
      failed = null;
      loaded.clear();
    },
    begin(cursor, options) {
      if (cursor === null || cursor === undefined || inFlight !== null) return null;
      const key = cursorKey(cursor);
      if (loaded.has(key) || (failed === key && !options?.retry)) return null;
      inFlight = key;
      failed = null;
      return { generation, key };
    },
    current(ticket) {
      return ticket.generation === generation && inFlight === ticket.key;
    },
    settle(ticket, ok) {
      if (!this.current(ticket)) return false;
      inFlight = null;
      if (ok) loaded.add(ticket.key);
      else failed = ticket.key;
      return true;
    },
    get busy() {
      return inFlight !== null;
    },
  };
}
