/*
 * Task tours: each one walks a real workflow, two to six steps. A step spotlights one
 * control (`data-tour~="anchor"`), waits for the person to act, and moves on by itself when
 * its `until` happens. Pure, so every path through a tour can be tested without a browser.
 */

import type { WebsiteLevel } from "@/features/auth/lib/website-level";

export type TourId = "booking.create" | "profile.update" | "post.write" | "publication.add";

/** What ends a step. */
export type Until =
  /** The person clicked this step's anchor. */
  | { kind: "click" }
  /** The address reached a page (a string is a prefix of pathname + search). */
  | { kind: "path"; match: RegExp | string }
  /** Another anchor appeared on screen (a sheet opened, a saved row showed up). */
  | { kind: "visible"; anchor: string }
  /** This step's anchor left the screen (a dialog closed). */
  | { kind: "gone" }
  /** Only an explanation: the popover shows 下一步. */
  | { kind: "next" };

export type TourStep = {
  /** A `data-tour` name, matched as `[data-tour~="name"]`. */
  anchor: string;
  /** 2–8 characters. */
  title: string;
  /** One line at most. */
  body?: string;
  until: Until;
  /** Skipped when its anchor never appears (a control some people or screens do not have). */
  optional?: boolean;
  /**
   * The person fills in a form and the control is where it ends (送出, 建立草稿): the form
   * stays undimmed, focus stays where it is, and the popover keeps off the fields.
   */
  form?: boolean;
};

/** Who is asking: tours a person cannot finish are not offered. */
export type TourWho = { level: WebsiteLevel | null };

export type TourDef = {
  id: TourId;
  title: string;
  minutes?: number;
  /** The page the tour starts on; startTour goes there first. */
  start: string;
  needs?: (who: TourWho) => boolean;
  steps: TourStep[];
};

export type TourStatus = "waiting-anchor" | "active" | "done" | "ended";
export type TourState = { id: TourId; index: number; status: TourStatus };

export type TourEvent =
  | { type: "click"; anchor: string }
  | { type: "path"; pathname: string }
  | { type: "visible"; anchor: string }
  | { type: "gone"; anchor: string }
  | { type: "next" }
  | { type: "end" }
  | { type: "timeout" };

export const startState = (id: TourId): TourState => ({ id, index: 0, status: "waiting-anchor" });

export const isRunning = (state: TourState | null): state is TourState =>
  state !== null && (state.status === "waiting-anchor" || state.status === "active");

/** Whether an address (pathname, optionally with its search) satisfies a `path` until. */
export function pathMatches(match: RegExp | string, pathname: string) {
  return typeof match === "string" ? pathname.startsWith(match) : match.test(pathname);
}

function satisfies(step: TourStep, event: TourEvent) {
  const until = step.until;
  switch (event.type) {
    case "click":
      return until.kind === "click" && event.anchor === step.anchor;
    case "path":
      return until.kind === "path" && pathMatches(until.match, event.pathname);
    case "visible":
      return until.kind === "visible" && event.anchor === until.anchor;
    case "gone":
      return until.kind === "gone" && event.anchor === step.anchor;
    case "next":
      return until.kind === "next";
    default:
      return false;
  }
}

/** The next step, or done after the last one. */
function forward(def: TourDef, state: TourState): TourState {
  const index = state.index + 1;
  return index >= def.steps.length
    ? { ...state, index: def.steps.length - 1, status: "done" }
    : { ...state, index, status: "waiting-anchor" };
}

/**
 * One event against the current step:
 * - end: the person ended the tour;
 * - timeout: the step's anchor never appeared; optional steps are skipped, others end it;
 * - anything else moves on only when it is this step's `until`.
 */
export function advance(def: TourDef, state: TourState, event: TourEvent): TourState {
  if (state.id !== def.id || !isRunning(state)) return state;
  if (event.type === "end") return { ...state, status: "ended" };
  const step = def.steps[state.index];
  if (!step) return { ...state, status: "ended" };
  if (event.type === "timeout")
    return step.optional ? forward(def, state) : { ...state, status: "ended" };
  return satisfies(step, event) ? forward(def, state) : state;
}

/** The anchor became visible (active) or left the screen (waiting again). */
export function located(state: TourState, found: boolean): TourState {
  if (!isRunning(state)) return state;
  const status = found ? "active" : "waiting-anchor";
  return state.status === status ? state : { ...state, status };
}

/** Problems in a set of tours: each has 2–6 steps, a unique id and named anchors. */
export function validateTours(defs: readonly TourDef[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const def of defs) {
    if (seen.has(def.id)) problems.push(`${def.id}: duplicate id`);
    seen.add(def.id);
    if (def.steps.length < 2 || def.steps.length > 6)
      problems.push(`${def.id}: ${def.steps.length} steps (2–6)`);
    if (!def.start.startsWith("/")) problems.push(`${def.id}: start must be a path`);
    def.steps.forEach((step, index) => {
      if (!step.anchor.trim() || /\s/.test(step.anchor))
        problems.push(`${def.id} step ${index + 1}: anchor must be one name`);
      if (!step.title.trim()) problems.push(`${def.id} step ${index + 1}: empty title`);
      if (step.until.kind === "visible" && !step.until.anchor.trim())
        problems.push(`${def.id} step ${index + 1}: visible needs an anchor`);
    });
  }
  return problems;
}

export const tourAllowed = (def: TourDef, who: TourWho) => (def.needs ? def.needs(who) : true);

/**
 * Whether the browser is already on a tour's start page: the same pathname, and every search
 * parameter the start names.
 */
export function atStart(start: string, location: { pathname: string; search: string }) {
  const url = new URL(start, "https://start.invalid");
  if (url.pathname !== location.pathname) return false;
  const current = new URLSearchParams(location.search);
  for (const [key, value] of url.searchParams) if (current.get(key) !== value) return false;
  return true;
}
