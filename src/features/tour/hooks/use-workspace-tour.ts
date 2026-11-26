import { useRouter } from "@tanstack/react-router";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { hasLevel, type WebsiteLevel } from "@/features/auth/lib/website-level";
import { useMediaQuery } from "@/hooks/use-media-query";
import { saveWorkspaceTourFn } from "@/features/tour/server/tour.functions";
import {
  afterRun,
  availableTopics,
  buildPlan,
  emptyMemory,
  parseMemory,
  resumeIndex,
  type TourMemory,
} from "@/features/tour/lib/tour-plan";
import {
  closingTopic,
  tourTopics,
  type TopicId,
  type TourNeed,
} from "@/features/tour/lib/tour-topics";
import { WORKSPACE_TOUR_VERSION } from "@/features/tour/lib/tour-version";

const memoryKey = "hsulab.workspace.tour";

/** This device's tour memory; storage can be missing or blocked, which reads as empty. */
function readMemory(): TourMemory {
  try {
    return parseMemory(
      JSON.parse(window.localStorage.getItem(memoryKey) ?? "null"),
      WORKSPACE_TOUR_VERSION,
    );
  } catch {
    return emptyMemory(WORKSPACE_TOUR_VERSION);
  }
}
function writeMemory(memory: TourMemory) {
  try {
    window.localStorage.setItem(memoryKey, JSON.stringify(memory));
  } catch {
    // Resuming is a convenience; the tour still runs from the start.
  }
}

/** Whether a website level opens what a topic or step needs. */
export const levelAllows = (level: WebsiteLevel | null) => (need: TourNeed) =>
  hasLevel(level, need);

export const topicsForLevel = (level: WebsiteLevel | null) =>
  availableTopics(tourTopics, levelAllows(level));

/**
 * The workspace tour: offered once per revision (never forced), reopened from the sidebar or
 * the phone's top bar, the whole tour or a single unit. Finishing or closing is saved for
 * the member on the server; where a full tour stopped and which units were seen stay on
 * this device.
 */
export function useWorkspaceTour({ level, due }: { level: WebsiteLevel | null; due: boolean }) {
  const router = useRouter();
  const [handled, setHandled] = useState(false);
  const [centerOpen, setCenterOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [memory, setMemory] = useState<TourMemory>(() => emptyMemory(WORKSPACE_TOUR_VERSION));
  const reduced = Boolean(useReducedMotion());
  const desktop = useMediaQuery("(min-width: 1024px)");
  const touch = useMediaQuery("(pointer: coarse)");
  const current = useRef<{ stop: () => void } | null>(null);
  const saved = useRef(false);
  useEffect(() => () => current.current?.stop(), []);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- device storage is read after hydration
    setMemory(readMemory());
  }, []);

  /** Finished or closed: saved once, so the offer does not come back on the next visit. */
  function settle() {
    setHandled(true);
    if (!due || saved.current) return;
    saved.current = true;
    void saveWorkspaceTourFn({ data: { version: WORKSPACE_TOUR_VERSION } }).catch(() => undefined);
  }

  async function start(only?: TopicId[], from: "start" | "resume" = "start") {
    setCenterOpen(false);
    current.current?.stop();
    const whole = !only;
    const plan = buildPlan(whole ? [...tourTopics, closingTopic] : tourTopics, {
      allows: levelAllows(level),
      viewport: desktop ? "desktop" : "mobile",
      facts: { touch, editor: hasLevel(level, "editor") },
      only,
    });
    if (plan.length === 0) return;
    setRunning(true);
    // Driver.js loads only when someone starts a tour.
    const runner = await import("@/features/tour/lib/tour-runner").catch(() => null);
    if (!runner) {
      setRunning(false);
      toast.error("導覽暫時無法載入，請重新整理後再試。");
      return;
    }
    current.current = runner.startTour(plan, {
      navigate: (href) => void router.navigate({ href }),
      reducedMotion: reduced,
      phone: !desktop,
      start: whole && from === "resume" ? resumeIndex(plan, readMemory().resume) : 0,
      onEnd: (outcome, reached) => {
        current.current = null;
        setRunning(false);
        const next = afterRun(readMemory(), {
          plan,
          reached,
          completed: outcome === "completed",
          whole,
        });
        writeMemory(next);
        setMemory(next);
        settle();
      },
    });
  }

  const offer = due && !handled && !running && !centerOpen;
  // Once offered, other suggestions wait for the next visit, even after the offer is saved.
  const [offeredThisVisit, setOfferedThisVisit] = useState(due);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- latch: once offered, stays offered
    if (due) setOfferedThisVisit(true);
  }, [due]);
  return {
    offer,
    /** The tour was offered on this visit: the install suggestion waits for the next one. */
    offeredThisVisit,
    dismissOffer: settle,
    centerOpen,
    openCenter: () => setCenterOpen(true),
    closeCenter: () => {
      setCenterOpen(false);
      settle();
    },
    start: (only?: TopicId[]) => void start(only),
    resume: () => void start(undefined, "resume"),
    memory,
    running,
  };
}
