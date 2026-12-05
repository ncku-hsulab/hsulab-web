import { useEffect, useState } from "react";

/** A short-lived flag (已複製) that turns itself off after a couple of seconds. */
export function useFlash(duration = 2400) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = window.setTimeout(() => setOn(false), duration);
    return () => window.clearTimeout(timer);
  }, [on, duration]);
  return [on, () => setOn(true)] as const;
}
