import { useRouter } from "@tanstack/react-router";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { hasLevel, type WebsiteLevel } from "@/features/auth/lib/website-level";
import { useMediaQuery } from "@/hooks/use-media-query";
import { saveWorkspaceTourFn } from "@/features/tour/server/tour.functions";
import { availableTopics, buildPlan } from "@/features/tour/lib/tour-plan";
import {
  closingTopic,
  tourTopics,
  type TopicId,
  type TourNeed,
} from "@/features/tour/lib/tour-topics";
import { WORKSPACE_TOUR_VERSION } from "@/features/tour/lib/tour-version";

/** Whether a website level opens what a topic or step needs. */
export const levelAllows = (level: WebsiteLevel | null) => (need: TourNeed) =>
  hasLevel(level, need);

export const topicsForLevel = (level: WebsiteLevel | null) =>
  availableTopics(tourTopics, levelAllows(level));

/**
 * The workspace tour: offered once per revision (never forced), reopened from the sidebar or
 * the phone's top bar, the whole tour or a single topic. Finishing or closing is saved for
 * the member on the server.
 */
export function useWorkspaceTour({ level, due }: { level: WebsiteLevel | null; due: boolean }) {
  const router = useRouter();
  const [handled, setHandled] = useState(false);
  const [centerOpen, setCenterOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const reduced = Boolean(useReducedMotion());
  const desktop = useMediaQuery("(min-width: 1024px)");
  const touch = useMediaQuery("(pointer: coarse)");
  const current = useRef<{ stop: () => void } | null>(null);
  const saved = useRef(false);
  useEffect(() => () => current.current?.stop(), []);

  /** Finished or closed: saved once, so the offer does not come back on the next visit. */
  function settle() {
    setHandled(true);
    if (!due || saved.current) return;
    saved.current = true;
    void saveWorkspaceTourFn({ data: { version: WORKSPACE_TOUR_VERSION } }).catch(() => undefined);
  }

  async function start(only?: TopicId[]) {
    setCenterOpen(false);
    current.current?.stop();
    const plan = buildPlan(only ? tourTopics : [...tourTopics, closingTopic], {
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
      onEnd: () => {
        current.current = null;
        setRunning(false);
        settle();
      },
    });
  }

  return {
    offer: due && !handled && !running && !centerOpen,
    dismissOffer: settle,
    centerOpen,
    openCenter: () => setCenterOpen(true),
    closeCenter: () => {
      setCenterOpen(false);
      settle();
    },
    start: (only?: TopicId[]) => void start(only),
    running,
  };
}
