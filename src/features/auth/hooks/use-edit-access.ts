import { useEffect, useState } from "react";
import { publicAuthStatus } from "@/features/auth/lib/public-auth-status";
import { getEditAccess, type EditTarget } from "@/features/auth/server/edit-access.functions";

/** Answers per target for this page view; a dialog reopened later asks nothing again. */
const answers = new Map<string, Promise<boolean>>();
const keyOf = (target: EditTarget) => `${target.kind}:${target.id}`;

async function lookup(targets: readonly EditTarget[]): Promise<boolean[]> {
  // Anonymous visitors stop at the sign-in check the public menu already makes.
  if (!(await publicAuthStatus()).signedIn) return targets.map(() => false);
  const missing = targets.filter((target) => !answers.has(keyOf(target)));
  if (missing.length) {
    const batch = getEditAccess({ data: { targets: missing } });
    missing.forEach((target, index) => {
      answers.set(
        keyOf(target),
        batch.then(
          (result) => result[index] === true,
          () => {
            answers.delete(keyOf(target));
            return false;
          },
        ),
      );
    });
  }
  return Promise.all(targets.map((target) => answers.get(keyOf(target)) ?? false));
}

/**
 * Whether the signed-in viewer may edit each target, decided after hydration so the server
 * HTML is the same for everyone. Null until known (and for an empty list); never throws.
 */
export function useEditAccess(targets: readonly EditTarget[]): boolean[] | null {
  const key = targets.map(keyOf).join("|");
  const [state, setState] = useState<{ key: string; allowed: boolean[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    let active = true;
    const wanted = key.split("|").map((entry) => {
      const [kind, id] = entry.split(":") as [EditTarget["kind"], string];
      return { kind, id };
    });
    lookup(wanted)
      .then((allowed) => {
        if (active) setState({ key, allowed });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [key]);
  return state?.key === key ? state.allowed : null;
}
