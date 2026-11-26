/**
 * The workspace tour's revision. Raise it when a revised tour should be offered once more;
 * members who finished or closed an older one see the offer again.
 */
export const WORKSPACE_TOUR_VERSION = 1;

/** Offer the tour while the member has not finished or closed this revision. */
export const tourDue = (seenVersion: number | null, version = WORKSPACE_TOUR_VERSION) =>
  seenVersion === null || seenVersion < version;
