import { createContext, useContext } from "react";
import type { TopicId } from "@/features/tour/lib/tour-topics";

/**
 * Starts one tour topic from inside a page (說明's 「帶我做一次」). The workspace shell owns the
 * tour and provides this; outside the shell nothing is available.
 */
export type TourLauncher = {
  available: (id: TopicId) => boolean;
  label: (id: TopicId) => string;
  start: (id: TopicId) => void;
};

export const TourLauncherContext = createContext<TourLauncher>({
  available: () => false,
  label: (id) => id,
  start: () => undefined,
});

export const useTourLauncher = () => useContext(TourLauncherContext);
