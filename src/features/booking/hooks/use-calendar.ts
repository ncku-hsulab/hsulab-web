import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  acceptBookingFn,
  addAvailabilityFn,
  addPersonalEventFn,
  cancelBookingFn,
  cancelPersonalEventFn,
  declineBookingFn,
  getCalendar,
  getBookingNotificationsFn,
  markBookingNotificationReadFn,
  removeAvailabilityFn,
  requestBookingFn,
  withdrawBookingFn,
} from "@/features/booking/server/booking.functions";
import { freeBookingRanges } from "@/features/booking/lib/booking-availability";
import {
  nextBookingRequestKey,
  type PendingBookingRequest,
} from "@/features/booking/lib/booking-request-key";

export type Calendar = Awaited<ReturnType<typeof getCalendar>>;
export type ActionResult = { ok: true } | { ok: false; error: string };
export type Tab = "calendar" | "incoming" | "outgoing" | "history" | "activity";
export type Editor = "booking" | "personal" | "availability" | Calendar["events"][number] | null;
export const messages: Record<string, string> = {
  CONFLICT: "時段或預約狀態已變動，請重新選擇。",
  FORBIDDEN: "登入或成員關聯已失效，請重新登入。",
  INVALID: "請確認日期、時間與內容。",
  NOT_FOUND: "這筆資料已不存在，請重新整理。",
  RATE_LIMIT: "這項操作已達目前上限，請稍後再試。",
  UNAVAILABLE: "暫時無法完成操作，請稍後再試。",
};
export const statusNames: Record<string, string> = {
  PENDING: "待回覆",
  WITHDRAWN: "已撤回",
  DECLINED: "已婉拒",
  CANCELED: "已取消",
  EXPIRED: "已逾期",
  ENDED: "已結束",
  REQUESTED: "收到預約請求",
  CONFIRMED: "預約已確認",
};
export function localInput(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
export function shiftDay(date: Date, count: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + count);
  return next;
}
export function formatDate(value: string | Date): string {
  return new Intl.DateTimeFormat("zh-TW", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(value),
  );
}
export function timeLabel(date: Date): string {
  return new Intl.DateTimeFormat("zh-TW", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function firstCalendarDay(date: string, view: "week" | "day"): Date {
  const day = new Date(`${date}T00:00:00`);
  return view === "week" ? shiftDay(day, -((day.getDay() + 6) % 7)) : day;
}

export function useWorkspaceCalendar() {
  const [snapshot, setSnapshot] = useState<{ calendar: Calendar; window: string } | null>(null);
  const calendar = snapshot?.calendar ?? null;
  const [date, setDate] = useState(() => localInput(new Date()).slice(0, 10));
  // Keep hydration markup stable; resolve the viewport before starting the first read.
  const [view, setView] = useState<"week" | "day">("week");
  const [viewportReady, setViewportReady] = useState(false);
  const [tab, setTab] = useState<Tab>("calendar");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const reportSuccess = (text: string, warning = false) => {
    setMessage("");
    if (warning) toast.warning(text);
    else toast.success(text);
  };
  const [recipientId, setRecipientId] = useState("");
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<Editor>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [timeZone, setTimeZone] = useState("");
  const [now, setNow] = useState(() => new Date());
  const pendingRequest = useRef<PendingBookingRequest | null>(null);
  const selectedWindow = useRef<{ start: Date; end: Date } | null>(null);
  const generation = useRef(0);
  const actionPending = useRef(false);
  const timeline = useRef<HTMLDivElement>(null);
  const hasCalendar = calendar !== null;
  const firstDay = firstCalendarDay(date, view);
  const days = Array.from({ length: view === "week" ? 7 : 1 }, (_, index) =>
    shiftDay(firstDay, index),
  );
  const endsAt = shiftDay(firstDay, days.length).toISOString();
  const recipient = calendar?.recipients.find((member) => member.id === recipientId);

  const refresh = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    try {
      const from = firstCalendarDay(date, view);
      const startsAt = from.toISOString();
      const endsAt = shiftDay(from, view === "week" ? 7 : 1).toISOString();
      const next = await getCalendar({ data: { startsAt, endsAt } });
      if (current !== generation.current) return false;
      setSnapshot({ calendar: next, window: `${date}:${view}` });
      setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
      setNow(new Date());
      return true;
    } catch (error) {
      if (current === generation.current) {
        // Retain a failed refresh only for the same window; never present old days as new data.
        const denied = error instanceof Error && error.message === "FORBIDDEN";
        setSnapshot((previous) =>
          denied || previous?.window !== `${date}:${view}` ? null : previous,
        );
        setMessage(denied ? messages.FORBIDDEN : "更新行事曆失敗，請重新整理後再試。");
      }
      return false;
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [date, view]);

  useLayoutEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- synchronize viewport after hydration
    setView(window.matchMedia("(max-width: 767px)").matches ? "day" : "week");
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    setViewportReady(true);
  }, []);

  useEffect(() => {
    if (!viewportReady) return;
    let canceled = false;
    void Promise.resolve().then(() => {
      if (!canceled) return refresh();
    });
    return () => {
      canceled = true;
      generation.current += 1;
    };
  }, [date, view, refresh, viewportReady]);
  // Set the initial scroll before painting, and preserve it during data refreshes.
  useLayoutEffect(() => {
    if (timeline.current) timeline.current.scrollTop = 8 * 48;
  }, [hasCalendar, tab, view]);

  async function run(
    action: () => Promise<ActionResult>,
    success: string,
    refreshAfter = true,
  ): Promise<boolean> {
    if (actionPending.current) return false;
    actionPending.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await action();
      if (!result.ok) {
        if (result.error === "CONFLICT") await refresh();
        setMessage(messages[result.error] ?? messages.UNAVAILABLE);
        return false;
      }
      const updated = refreshAfter ? await refresh() : true;
      if (updated) reportSuccess(success);
      else reportSuccess(`${success} 最新行事曆讀取失敗，請重試。`, true);
      return true;
    } catch {
      setMessage(messages.UNAVAILABLE);
      return false;
    } finally {
      actionPending.current = false;
      setBusy(false);
    }
  }

  function openForm(kind: "booking" | "personal" | "availability", from?: Date, to?: Date) {
    const next =
      from ??
      new Date(
        Math.max(
          new Date(`${date}T09:00:00`).getTime(),
          Math.ceil((new Date().getTime() + 3_600_000) / 900_000) * 900_000,
        ),
      );
    const finish = to ?? new Date(next.getTime() + 1_800_000);
    selectedWindow.current = { start: next, end: finish };
    setStart(localInput(next));
    setEnd(localInput(finish));
    setMessage("");
    setEditor(kind);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    // Preserve the selected instant during repeated DST hours; reject nonexistent local times.
    const selected = selectedWindow.current;
    const from =
      selected && localInput(selected.start) === start ? selected.start : new Date(start);
    const to = selected && localInput(selected.end) === end ? selected.end : new Date(end);
    if (
      !Number.isFinite(from.getTime()) ||
      !Number.isFinite(to.getTime()) ||
      from >= to ||
      localInput(from) !== start ||
      localInput(to) !== end
    ) {
      setMessage(messages.INVALID);
      return;
    }
    const window = { startsAt: from.toISOString(), endsAt: to.toISOString(), timeZone };
    let action: () => Promise<ActionResult>;
    let success: string;
    if (editor === "booking") {
      if (
        !recipient ||
        !recipient.availability.some(
          (range) => range.startsAt <= window.startsAt && range.endsAt >= window.endsAt,
        )
      ) {
        setMessage("請選擇雙方可預約範圍內的時間。");
        return;
      }
      const purpose = String(fields.get("purpose") ?? "").trim();
      const location = String(fields.get("location") ?? "").trim();
      const fingerprint = JSON.stringify([recipientId, window, purpose, location]);
      pendingRequest.current = nextBookingRequestKey(pendingRequest.current, fingerprint);
      const requestKey = pendingRequest.current.key;
      action = () =>
        requestBookingFn({ data: { ...window, recipientId, requestKey, purpose, location } });
      success = "預約請求已送出，待對方確認。";
    } else if (editor === "availability") {
      action = () => addAvailabilityFn({ data: window });
      success = "已更新限定可約時段。";
    } else {
      action = () =>
        addPersonalEventFn({
          data: { ...window, title: String(fields.get("purpose") ?? "").trim() },
        });
      success = "私人行程已加入，其他成員只會看到忙碌時間。";
    }
    void run(action, success).then((ok) => {
      if (ok) {
        if (editor === "booking") {
          pendingRequest.current = null;
          setTab("outgoing");
        }
        setEditor(null);
      }
    });
  }

  const ownBusy = (calendar?.events ?? []).map((event) => ({
    startsAt: new Date(event.startsAt),
    endsAt: new Date(event.endsAt),
  }));
  const free = recipient
    ? recipient.availability.map((range) => ({
        startsAt: new Date(range.startsAt),
        endsAt: new Date(range.endsAt),
      }))
    : recipientId
      ? []
      : freeBookingRanges(
          {
            startsAt: new Date(Math.max(firstDay.getTime(), now.getTime())),
            endsAt: new Date(endsAt),
          },
          ownBusy,
        );
  const today = localInput(now).slice(0, 10);
  const minDate = localInput(shiftDay(now, -364)).slice(0, 10);
  const maxDate = localInput(shiftDay(now, 359)).slice(0, 10);

  const actions = {
    readNotification: (id: string) =>
      run(
        async () => {
          const result = await markBookingNotificationReadFn({ data: { id } });
          if (result.ok) {
            setSnapshot((previous) => {
              if (!previous) return previous;
              const unread = previous.calendar.notifications.some(
                (item) => item.id === id && !item.readAt,
              );
              return {
                ...previous,
                calendar: {
                  ...previous.calendar,
                  notifications: previous.calendar.notifications.map((item) =>
                    item.id === id ? { ...item, readAt: result.readAt } : item,
                  ),
                  unreadCount: Math.max(0, previous.calendar.unreadCount - Number(unread)),
                },
              };
            });
          }
          return result;
        },
        "通知已標為已讀。",
        false,
      ),
    moreNotifications: () =>
      run(
        async () => {
          if (!calendar?.nextCursor) return { ok: true };
          const current = generation.current;
          const page = await getBookingNotificationsFn({ data: calendar.nextCursor });
          if (current === generation.current) {
            setSnapshot((previous) =>
              previous
                ? {
                    ...previous,
                    calendar: {
                      ...previous.calendar,
                      ...page,
                      notifications: [
                        ...previous.calendar.notifications,
                        ...page.notifications.filter(
                          (item) =>
                            !previous.calendar.notifications.some(
                              (existing) => existing.id === item.id,
                            ),
                        ),
                      ],
                    },
                  }
                : previous,
            );
          }
          return { ok: true };
        },
        "已載入較早通知。",
        false,
      ),
    accept: (bookingId: string) =>
      run(() => acceptBookingFn({ data: { bookingId } }), "預約已確認，雙方行事曆已更新。"),
    decline: (bookingId: string) =>
      run(() => declineBookingFn({ data: { bookingId } }), "已婉拒預約。"),
    withdraw: (bookingId: string) =>
      run(() => withdrawBookingFn({ data: { bookingId } }), "已撤回預約。"),
    removeAvailability: (id: string) =>
      run(() => removeAvailabilityFn({ data: { id } }), "已移除限定時段。"),
    cancelEvent: (event: CalendarEvent) =>
      run(
        () =>
          event.bookingId
            ? cancelBookingFn({ data: { bookingId: event.bookingId } })
            : cancelPersonalEventFn({ data: { eventId: event.id } }),
        "行程已取消。",
      ).then((ok) => {
        if (ok) setEditor(null);
      }),
  };

  return {
    calendar,
    loading: loading || (calendar !== null && snapshot?.window !== `${date}:${view}`),
    busy,
    message,
    setMessage,
    date,
    setDate,
    view,
    setView,
    tab,
    setTab,
    recipientId,
    setRecipientId,
    recipient,
    search,
    setSearch,
    editor,
    setEditor,
    start,
    setStart,
    end,
    setEnd,
    timeZone,
    now,
    timeline,
    firstDay,
    days,
    free,
    today,
    minDate,
    maxDate,
    refresh,
    openForm,
    submit,
    actions,
  };
}

export type WorkspaceCalendarState = ReturnType<typeof useWorkspaceCalendar>;
export type CalendarEvent = Calendar["events"][number];
