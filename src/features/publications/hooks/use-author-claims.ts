import { useCallback, useEffect, useState } from "react";
import {
  changePublicationAuthorClaim,
  getAuthorClaimOptions,
} from "@/features/publications/server/publication-author-link.functions";

export type AuthorClaimOptions = Awaited<ReturnType<typeof getAuthorClaimOptions>>;

/** A member's own claim on one byline entry: ask for it, or withdraw the ask. */
export type OwnClaimAction =
  | { action: "request"; position: number; version: number }
  | { action: "cancel"; position: number };

/**
 * The signed-in viewer's claim choices for one published output, loaded after the page is
 * shown (the public HTML is the same for everyone). Anonymous visitors get `signed-out`.
 */
export function useAuthorClaims(id: string, enabled: boolean) {
  const [options, setOptions] = useState<AuthorClaimOptions | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setOptions(await getAuthorClaimOptions({ data: { id } }));
    } catch {
      setOptions({ state: "unavailable" });
    }
  }, [id]);

  // Loads after the page is shown; the state changes only once the request answers.
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    getAuthorClaimOptions({ data: { id } })
      .catch((): AuthorClaimOptions => ({ state: "unavailable" }))
      .then((next) => {
        if (current) setOptions(next);
      });
    return () => {
      current = false;
    };
  }, [enabled, id]);

  const act = useCallback(
    async (input: OwnClaimAction) => {
      setPending(true);
      setFailed(false);
      const result = await changePublicationAuthorClaim({
        data:
          input.action === "request"
            ? { action: "request", id, version: input.version, position: input.position }
            : { action: "cancel", id, position: input.position },
      }).catch(() => ({ ok: false as const }));
      setPending(false);
      if (!result.ok) setFailed(true);
      await load();
    },
    [id, load],
  );

  return { options, pending, failed, act };
}
