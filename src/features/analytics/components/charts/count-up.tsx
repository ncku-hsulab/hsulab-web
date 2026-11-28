import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const noop = () => () => undefined;

/** True once the page has hydrated; views mounted after that may animate in. */
export function useHydrated() {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

/**
 * A number that counts up when it first appears in the browser and when it changes.
 * The server and hydration render the final text, so nothing flashes; reduced motion
 * shows the value directly.
 */
export function CountUp({ value, format }: { value: number; format: (value: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const hydrated = useHydrated();
  const reduced = useReducedMotion();
  const shown = useRef<number | null>(null);
  // Mounted during hydration: the text is already right, start counting from here next time.
  const mountedHydrating = useRef(!hydrated);
  // React writes this once; afterwards the effect owns the text, so it never jumps back.
  const [initial] = useState(() => format(!hydrated || reduced ? value : 0));
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const from = shown.current ?? (mountedHydrating.current ? value : 0);
    shown.current = value;
    mountedHydrating.current = false;
    if (reduced || from === value) {
      element.textContent = format(value);
      return;
    }
    const controls = animate(from, value, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        element.textContent = format(latest);
      },
    });
    return () => controls.stop();
  }, [value, format, reduced]);
  return (
    <span ref={ref} className="tabular-nums">
      {initial}
    </span>
  );
}
