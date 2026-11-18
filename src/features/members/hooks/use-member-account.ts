import { useEffect, useRef, useState } from "react";
import {
  getAccountTakeover,
  getMemberAccount,
} from "@/features/members/server/member-accounts.functions";

export type AccountDetails = Awaited<ReturnType<typeof getMemberAccount>>;
export type TakeoverPreview = Extract<
  Awaited<ReturnType<typeof getAccountTakeover>>,
  { ok: true }
>["preview"];
export type TakeoverState =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ready"; preview: TakeoverPreview }
  | { state: "error" };

/**
 * Keeps the latest answer for a request key; an answer for an older key reads as pending,
 * so switching members never flashes the previous member's account.
 */
function useKeyedRequest<T>(key: string | null, load: () => Promise<T>, fallback: T) {
  const [answer, setAnswer] = useState<{ key: string; value: T } | null>(null);
  // `load` and `fallback` are recreated each render; the key alone identifies the request.
  const request = useRef({ load, fallback });
  useEffect(() => {
    request.current = { load, fallback };
  });
  useEffect(() => {
    if (!key) return;
    let current = true;
    const { load: run, fallback: failed } = request.current;
    run()
      .then((value) => current && setAnswer({ key, value }))
      .catch(() => current && setAnswer({ key, value: failed }));
    return () => {
      current = false;
    };
  }, [key]);
  return answer && answer.key === key ? answer.value : null;
}

/** Who a member is bound to; re-read whenever the member's version changes. */
export function useAccountDetails(memberId: string, version: number) {
  return useKeyedRequest<AccountDetails>(
    `${memberId}:${version}`,
    () => getMemberAccount({ data: { id: memberId } }),
    { state: "FORBIDDEN" },
  );
}

/** Impact of moving an account onto this member from the profile that holds it. */
export function useTakeoverPreview(
  memberId: string,
  holderId: string | null,
  version: number,
): TakeoverState {
  const result = useKeyedRequest(
    holderId ? `${memberId}:${holderId}:${version}` : null,
    () => getAccountTakeover({ data: { id: memberId, holderId: holderId! } }),
    { ok: false as const, error: "UNAVAILABLE" as const },
  );
  if (!holderId) return { state: "idle" };
  if (!result) return { state: "loading" };
  return result.ok ? { state: "ready", preview: result.preview } : { state: "error" };
}
