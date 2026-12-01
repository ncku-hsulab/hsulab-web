import { useCallback, useEffect, useRef, useState } from "react";
import { createSignInAgain, type SignInAgainState } from "@/features/auth/lib/sign-in-again";

/** An editor's way back in after its session ends; see `createSignInAgain`. */
export function useSignInAgain() {
  const [state, setState] = useState<SignInAgainState>("idle");
  const controller = useRef<ReturnType<typeof createSignInAgain> | null>(null);
  const get = useCallback(() => (controller.current ??= createSignInAgain(setState)), []);
  useEffect(
    () => () => {
      controller.current?.dispose();
      controller.current = null;
    },
    [],
  );
  return {
    state,
    needed: state !== "idle",
    require: useCallback((then: () => void) => get().require(then), [get]),
    signIn: useCallback(() => get().signIn(), [get]),
  };
}

export type SignInAgain = ReturnType<typeof useSignInAgain>;
