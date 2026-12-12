import { useRef, useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/features/workspace/components/confirm";
import { resetSiteSeoFn, saveSiteSeoFn } from "@/features/site/server/site-seo.functions";
import { seoGroupInput, type SeoGroup, type SeoGroupInput } from "@/features/site/lib/site-seo";
import { errorMessages } from "@/features/site/components/seo-form-parts";

import { remainingSeoEdits } from "@/features/site/lib/seo-draft";

/** Track edits separately from the server snapshot, so other tabs may refresh independently. */
export function useSeoDraft<T extends object>(saved: T, reload: () => Promise<void>) {
  const [edits, setEdits] = useState<Partial<T>>({});
  const section = useSeoSection(async () => {
    await reload();
    setEdits((now) => remainingSeoEdits(now, edits));
  });
  const draft = { ...saved, ...edits };
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  function update<K extends keyof T>(key: K, value: T[K]) {
    setEdits((previous) => {
      const next = { ...previous, [key]: value };
      if (!section.busy && JSON.stringify(value) === JSON.stringify(saved[key])) delete next[key];
      return next;
    });
  }
  function revert() {
    setEdits({});
    section.setError(null);
  }
  return { section, draft, dirty, update, revert };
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
        try {
          await reload();
          toast.success(success);
        } catch {
          setError("已儲存，但無法更新畫面。請稍後重新整理。");
        }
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
