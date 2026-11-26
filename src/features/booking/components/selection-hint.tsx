import { X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { useTourRunning } from "@/features/tour/hooks/use-tour-running";
import { useMediaQuery } from "@/hooks/use-media-query";

const storageKey = "hsulab-calendar-select-hint";

function readDone() {
  try {
    return window.localStorage.getItem(storageKey) === "done";
  } catch {
    return true;
  }
}

/** Remembers that this browser has selected a time once, so the hint stops showing. */
export function markSelectionLearned() {
  try {
    window.localStorage.setItem(storageKey, "done");
  } catch {
    // Private mode: the hint simply shows again next time.
  }
}

/** A one-time pill over the grid saying how to select; gone after the first selection. */
export function SelectionHint({ learned }: { learned: boolean }) {
  const reduced = useReducedMotion();
  const touch = useMediaQuery("(pointer: coarse)");
  // Read after mounting: the server never knows, and the hint is not worth a flash.
  const [done, setDone] = useState(true);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- browser storage is read once mounted
    setDone(readDone());
  }, []);
  // The guided tour explains selecting itself; the pill would sit under its note.
  const touring = useTourRunning();
  const visible = !done && !learned && !touring;
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0, transition: { delay: reduced ? 0 : 0.4 } }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
          className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center px-4"
        >
          <p className="pointer-events-auto flex items-center gap-1 rounded-full bg-foreground/85 py-1 pr-1 pl-3.5 text-[12.5px] text-background shadow-soft backdrop-blur">
            {touch ? "按住後拖曳以選取時段" : "拖曳以選取時段"}
            <button
              type="button"
              aria-label="不再顯示"
              onClick={() => {
                markSelectionLearned();
                setDone(true);
              }}
              className="grid size-6 place-items-center rounded-full text-background/70 hover:text-background"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
