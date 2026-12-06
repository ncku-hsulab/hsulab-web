import { useCallback, useEffect, useRef, useState } from "react";
import { SPLIT_QUERY } from "@ncku-hsulab/ui/navigation/breakpoints";
import { useRealtimeRefresh } from "@/features/realtime/hooks/use-realtime";
import { useLoaderSeed } from "@/hooks/use-loader-seed";
import { notifyWorkspaceBadgesChanged } from "@/features/workspace/lib/badge-events";
import { toast } from "sonner";
import { getCalendar } from "@/features/booking/server/calendar.functions";
import {
  dayKey,
  stepDate,
  viewWindow,
  type WeekStart,
  type CalendarView,
} from "@/features/booking/lib/calendar-view";

export type Calendar = Awaited<ReturnType<typeof getCalendar>>;
export type CalendarEvent = Calendar["events"][number];
export type ActionResult = { ok: true } | { ok: false; error: string; reference?: string };

export const messages: Record<string, string> = {
  CONFLICT: "時段或預約狀態已變動，請重新選擇。",
  FORBIDDEN: "登入或成員關聯已失效，請重新登入。",
  INVALID: "請確認日期、時間與內容。",
  NOT_FOUND: "這筆資料已不存在，請重新整理。",
  RATE_LIMIT: "這項操作已達目前上限，請稍後再試。",
  STALE: "資料剛被更新，請再試一次。",
  UNAVAILABLE: "暫時無法完成操作，請稍後再試。",
};

export type CalendarPreload = {
  date: string;
  view: CalendarView;
  calendar: Calendar;
  fetchedAt: number;
};

const weekStartOf = (snapshot: { calendar: Calendar } | null): WeekStart =>
  snapshot?.calendar.preferences.weekStart ?? 1;

/** Phones (below the split breakpoint) open on a day. */
const narrow = () => !window.matchMedia(SPLIT_QUERY).matches;

/**
 * The window the calendar opens on, read by the route loader so the page commits with its
 * data (one request, shared with hover preloading) instead of mounting empty and fetching
 * from an effect. Browser only: the window depends on the viewer's screen and time zone.
 */
export async function preloadCalendar(): Promise<CalendarPreload | null> {
  if (typeof window === "undefined") return null;
  const view: CalendarView = narrow() ? "day" : "week";
  const date = dayKey(new Date());
  const { startsAt, endsAt } = viewWindow(view, date);
  try {
    const calendar = await getCalendar({
      data: { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
    });
    return { date, view, calendar, fetchedAt: Date.now() };
  } catch {
    // The page's own read reports the error with its usual message.
    return null;
  }
}

export function useCalendar(preloaded: CalendarPreload | null) {
  const [date, setDate] = useState(() => preloaded?.date ?? dayKey(new Date()));
  const [view, setViewState] = useState<CalendarView>(preloaded?.view ?? "week");
  const [ready, setReady] = useState(Boolean(preloaded));
  const [snapshot, setSnapshot] = useState(() =>
    preloaded
      ? {
          calendar: preloaded.calendar,
          window: `${preloaded.view}:${preloaded.date}:1`,
          at: preloaded.fetchedAt,
        }
      : null,
  );
  const [loading, setLoading] = useState(!preloaded);
  const [failed, setFailed] = useState(false);
  // Direction of the last move, for the sliding page transition (−1 back, 1 forward).
  const [direction, setDirection] = useState<1 | -1>(1);
  const generation = useRef(0);
  const [fresh] = useState(() =>
    preloaded && Date.now() - preloaded.fetchedAt < 10_000
      ? // Preloaded for a Monday week; a Sunday start loads its own window.
        preloaded.calendar.preferences.weekStart === 1
        ? `${preloaded.view}:${preloaded.date}:1`
        : null
      : null,
  );
  const skip = useRef(fresh);
  // A newer read of the opening window (a revisit's background reload) replaces what is shown
  // when that window is still on screen, nothing is loading over it and it is newer than what
  // is shown. Bookings are changed
  // through actions that reload on their own, so there is no local edit to keep.
  useLoaderSeed(preloaded, !loading, (source) => {
    if (
      source &&
      source.fetchedAt > (snapshot?.at ?? 0) &&
      source.calendar.preferences.weekStart === 1 &&
      `${source.view}:${source.date}:1` === `${view}:${date}:${weekStartOf(snapshot)}`
    ) {
      setSnapshot({
        calendar: source.calendar,
        window: `${source.view}:${source.date}:1`,
        at: source.fetchedAt,
      });
      setFailed(false);
    }
  });
  const preloadedOnce = useRef(Boolean(preloaded));

  useEffect(() => {
    if (preloadedOnce.current) return;
    // The viewport is only known after hydration; phones open on the day view.
    // oxlint-disable-next-line react/set-state-in-effect -- synchronize viewport after hydration
    if (narrow()) setViewState("day");
    setReady(true);
  }, []);

  // The member's week start arrives with the calendar; Monday until then.
  const weekStart = weekStartOf(snapshot);
  const load = useCallback(async () => {
    const current = ++generation.current;
    const startedAt = Date.now();
    setLoading(true);
    const { startsAt, endsAt } = viewWindow(view, date, weekStart);
    try {
      const calendar = await getCalendar({
        data: { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
      });
      if (current !== generation.current) return false;
      setSnapshot({ calendar, window: `${view}:${date}:${weekStart}`, at: startedAt });
      setFailed(false);
      return true;
    } catch {
      if (current === generation.current) setFailed(true);
      return false;
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [date, view, weekStart]);

  // A booking answered elsewhere, a new invitation or reminder: reload what is shown.
  useRealtimeRefresh(["calendar", "notifications"], () => {
    if (ready) void load();
  });

  useEffect(() => {
    if (!ready) return;
    // Compare rather than consume, so a re-run effect (Strict Mode) still skips.
    if (skip.current === `${view}:${date}:${weekStart}`) return;
    skip.current = null;
    void load();
  }, [date, view, weekStart, ready, load]);

  /** Runs a server action, then reports it and refreshes; returns whether it worked. */
  const run = useCallback(
    async (action: () => Promise<ActionResult>, success: string) => {
      try {
        const result = await action();
        if (!result.ok) {
          const text = messages[result.error] ?? messages.UNAVAILABLE;
          // An unexpected failure carries a short reference that matches the server log.
          toast.error(result.reference ? `${text}（代碼 ${result.reference}）` : text);
          if (result.error === "CONFLICT" || result.error === "STALE") void load();
          return false;
        }
        notifyWorkspaceBadgesChanged();
        toast.success(success);
        void load();
        return true;
      } catch {
        toast.error(`${messages.UNAVAILABLE}（代碼 REQUEST_FAILED）`);
        return false;
      }
    },
    [load],
  );

  const order: CalendarView[] = ["day", "week", "month"];
  return {
    date,
    view,
    direction,
    calendar: snapshot?.calendar ?? null,
    // Older data stays on screen while the next window loads, so the page never flashes empty.
    stale: Boolean(snapshot && snapshot.window !== `${view}:${date}:${weekStart}`),
    weekStart,
    loading,
    failed,
    refresh: load,
    run,
    goTo(next: string, nextView: CalendarView = view) {
      setDirection(next >= date ? 1 : -1);
      setDate(next);
      setViewState(nextView);
    },
    step(by: 1 | -1) {
      setDirection(by);
      setDate((current) => stepDate(view, current, by));
    },
    today() {
      const key = dayKey(new Date());
      setDirection(key >= date ? 1 : -1);
      setDate(key);
    },
    setView(next: CalendarView) {
      setDirection(order.indexOf(next) >= order.indexOf(view) ? 1 : -1);
      setViewState(next);
    },
  };
}

export type CalendarState = ReturnType<typeof useCalendar>;
