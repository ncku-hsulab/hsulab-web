import type { TourId } from "./model";

/** What the mounted TourProvider offers to code outside React (help pages, menus). */
export type TourController = {
  start: (id: TourId) => boolean;
  available: (id: TourId) => boolean;
};

let controller: TourController | null = null;

/** The provider registers itself while mounted; the returned function unregisters it. */
export function registerTourController(next: TourController) {
  controller = next;
  return () => {
    if (controller === next) controller = null;
  };
}

/**
 * Starts a tour: ends the one running, goes to its start page, then walks it. False, and
 * nothing happens, when this person cannot use it or the workspace is not mounted.
 */
export const startTour = (id: TourId): boolean => controller?.start(id) ?? false;

/** Whether `startTour(id)` would start (in React, `useTourAvailable`). */
export const tourAvailable = (id: TourId): boolean => controller?.available(id) ?? false;
