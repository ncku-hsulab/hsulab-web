import { createContext, useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/features/workspace/components/confirm";
import { resetSiteSeoFn, saveSiteSeoFn } from "@/features/site/server/site-seo.functions";
import { seoGroupInput, type SeoGroup, type SeoGroupInput } from "@/features/site/lib/site-seo";
import { errorMessages } from "@/features/site/components/seo-form-parts";

/**
 * Told which sections hold unsaved or saving changes, so the page takes a newer read of the
 * settings only when no draft would be lost (a section restarts when its saved values change).
 */
export const SeoEditingContext = createContext<
  ((section: string, editing: boolean) => void) | null
>(null);

/** Reports whether `section` has something unsaved or saving. */
export function useReportSeoEditing(section: string, editing: boolean) {
  const report = useContext(SeoEditingContext);
  useEffect(() => {
    report?.(section, editing);
    return () => report?.(section, false);
  }, [report, section, editing]);
}

type Result = { ok: true } | { ok: false; error: string };

/**
 * Save and reset for one settings section: validates with the same schema as the server,
 * reports success with a toast and keeps errors on the page, then reloads the settings.
 */
export function useSeoSection(reload: () => Promise<void>) {
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  // One write per section at a time, even before React re-renders.
  const running = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<Result>, success: string) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await action().catch((): Result => ({ ok: false, error: "UNAVAILABLE" }));
      if (result.ok) {
        toast.success(success);
        await reload();
      } else setError(errorMessages[result.error] ?? errorMessages.UNAVAILABLE!);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const save = (input: SeoGroupInput, success = "已儲存，公開網站約一分鐘內更新") => {
    const parsed = seoGroupInput.safeParse(input);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? errorMessages.INVALID!);
      return;
    }
    void run(() => saveSiteSeoFn({ data: input }) as Promise<Result>, success);
  };

  const reset = async (group: SeoGroup, what: string) => {
    const yes = await confirm(`${what}會改回網站內建的內容，目前的設定不會保留。`, {
      title: `${what}恢復預設？`,
      confirmLabel: "恢復預設",
      destructive: true,
    });
    if (yes)
      await run(() => resetSiteSeoFn({ data: { group } }) as Promise<Result>, `${what}已恢復預設`);
  };

  return { busy, error, setError, run, save, reset };
}
