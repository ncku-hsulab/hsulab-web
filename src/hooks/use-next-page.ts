import { useCallback, useRef, useState } from "react";
import { createPageGate, type PageGate } from "@/lib/page-gate";

export type NextPageStatus = "idle" | "loading" | "error";

/**
 * Appends cursor pages as the reader reaches the end of a list. `reset` belongs with every
 * fresh first page (filters, search, refresh) so late answers for the old list are dropped.
 */
export function useNextPage() {
  const gate = useRef<PageGate | null>(null);
  gate.current ??= createPageGate();
  const [status, setStatus] = useState<NextPageStatus>("idle");

  const reset = useCallback(() => {
    gate.current?.reset();
    setStatus("idle");
  }, []);

  /** Fetches the page after `cursor` once; `apply` returns false when the answer is unusable. */
  const load = useCallback(
    async <T>(
      cursor: unknown,
      fetchPage: () => Promise<T>,
      apply: (page: T) => boolean,
      options?: { retry?: boolean },
    ) => {
      const pages = gate.current;
      const ticket = pages?.begin(cursor, options);
      if (!pages || !ticket) return;
      setStatus("loading");
      let page: T;
      try {
        page = await fetchPage();
      } catch {
        if (pages.settle(ticket, false)) setStatus("error");
        return;
      }
      if (!pages.current(ticket)) return;
      const ok = apply(page);
      pages.settle(ticket, ok);
      setStatus(ok ? "idle" : "error");
    },
    [],
  );

  return { status, reset, load };
}
