import {
  CalendarPlus,
  Settings,
  ChevronLeft,
  ChevronRight,
  Globe,
  Plus,
  Search,
  TriangleAlert,
  UserPlus,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { useRouter } from "@tanstack/react-router";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@ncku-hsulab/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@ncku-hsulab/ui/dropdown-menu";
import { useMediaQuery } from "@ncku-hsulab/ui/hooks/use-media-query";
import { PANES_QUERY } from "@ncku-hsulab/ui/navigation/breakpoints";
import { useNavigate } from "@ncku-hsulab/ui/navigation/link";
import { useNavStack } from "@ncku-hsulab/ui/navigation/nav-stack";
import { NavIconButton, NavMoreMenu } from "@ncku-hsulab/ui/nav-actions";
import { LoadError, PageState, PendingIndicator } from "@ncku-hsulab/ui/loading";
import { NavButton, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { Segmented } from "@ncku-hsulab/ui/segmented";
import { dayKey, dayStart, viewWindow } from "@/features/booking/lib/calendar-view";
import { mergeRanges, type TimeRange } from "@/features/booking/lib/booking-availability";
import {
  getPeopleCalendarsFn,
  getSuggestedTimesFn,
} from "@/features/booking/server/calendar.functions";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import {
  useCalendar,
  type CalendarEvent,
  type CalendarPreload,
} from "@/features/booking/hooks/use-calendar";
import { meetingTitle } from "@/features/booking/lib/booking-categories";
import { Skeleton } from "@ncku-hsulab/ui/skeleton";
import { BookingCenter } from "./booking-center";
import { lengthLabel, useBookingComposer, type ComposerStep } from "./booking-composer";
import { settingsDeepLink, useCalendarSettings, type SettingsStep } from "./calendar-settings";
import { EventDetails, type Detail } from "./event-details";
import { findSubject } from "@/features/booking/lib/calendar-subject";
import { useSubjectOpener } from "@/features/booking/hooks/use-subject-opener";
import { useFillContent } from "@/features/booking/hooks/use-fill-content";
import { CalendarSearch } from "./calendar-search";
import { EventForm } from "./event-form";
import { MonthView } from "./month-view";
import { Panel, type PanelPage } from "./panel";
import { TimeGrid, type GridItem } from "./time-grid";
import { WeekStrip } from "./week-strip";

type Mode = "calendar" | "booking";
type Step = "detail" | "form" | "search" | ComposerStep | SettingsStep;
type PeopleCalendars = Awaited<ReturnType<typeof getPeopleCalendarsFn>>;
/** Invitees get until 30 minutes before to answer, so it cannot start sooner. */
const minimumNotice = 30 * 60_000;
const overlaps = (a: TimeRange, b: { startsAt: string | Date; endsAt: string | Date }) =>
  a.startsAt < new Date(b.endsAt) && a.endsAt > new Date(b.startsAt);
const spring = { type: "spring" as const, stiffness: 420, damping: 40, mass: 0.9 };

/** Resolves when the page's own entrance (the shell's ViewTransition) has finished. */
function afterPageSettles(): Promise<void> {
  const view = document.querySelector("[data-view-key]");
  const running = (view?.getAnimations({ subtree: true }) ?? []).map(
    (animation) => animation.finished,
  );
  // The entrance runs 0.26 s on Motion's own timer when it shows no Web Animation.
  const settled = running.length
    ? Promise.allSettled(running).then(() => undefined)
    : new Promise<void>((resolve) => setTimeout(resolve, 280));
  // Never wait long: a missed or endless animation must not hold the sheet back.
  return Promise.race([settled, new Promise<void>((resolve) => setTimeout(resolve, 450))]);
}

/** The workspace calendar: personal events and group bookings in one place. */
export function CalendarApp({ preloaded }: { preloaded: CalendarPreload | null }) {
  const state = useCalendar(preloaded);
  const { calendar, view, date, direction } = state;
  const navigate = useNavigate();
  const router = useRouter();
  const frame = useRef<HTMLDivElement>(null);
  useFillContent(frame);
  const reduced = useReducedMotion();
  const desktop = useMediaQuery(PANES_QUERY);
  const [mode, setMode] = useState<Mode>("calendar");
  // The panel's pages (not history entries: browser back leaves the calendar, as for a sheet).
  const nav = useNavStack<Step>();
  const { pages: stack, reset: resetStack } = nav;
  const [detail, setDetail] = useState<Detail | null>(null);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [range, setRange] = useState<{ startsAt: Date; endsAt: Date } | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  /** Shows `step` alone: a panel that opens shows it still; an open one moves to it. */
  const open = (step: Step) =>
    nav.reset([step], stack.length === 0 ? "still" : stack.length > 1 ? "back" : "sibling");
  const push = nav.push;
  const back = nav.back;
  const close = () => nav.reset([]);
  /** Leaves the deep link's address for the calendar's own, without a page change. */
  const clearDeepLink = useCallback(
    () => void router.navigate({ to: "/workspace/calendar", replace: true, resetScroll: false }),
    [router],
  );

  // Arranging a meeting: the chosen people's calendars over mine, and a dragged draft time.
  const [arranging, setArranging] = useState(false);
  const [draft, setDraft] = useState<TimeRange | null>(null);
  const [loaded, setLoaded] = useState<{
    key: string;
    people: PeopleCalendars;
    failed: boolean;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const composer = useBookingComposer({
    run: state.run,
    onPeople: () => {
      close();
      setArranging(true);
      // Phones arrange one day at a time; wide screens keep the week.
      if (!desktop) state.setView("day");
      else if (view === "month") state.setView("week");
    },
    onDone: () => {
      close();
      setArranging(false);
      setDraft(null);
      setTarget(null);
      setLoaded(null);
    },
    // Inviting more from an event goes back to it; otherwise the sheet closes.
    onCancel: () => (stack.length > 1 ? back() : close()),
    onFailed: () => setAttempt((current) => current + 1),
  });
  const chosenIds = composer.chosen.map((person) => person.id).join(",");
  const settings = useCalendarSettings({
    push: (step) => push(step),
    onChanged: () => void state.refresh(),
  });

  const loadSettings = settings.load;

  // Links from email and push: ?booking=… or ?event=…&at=…
  const [deepLink, setDeepLink] = useState(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    return {
      booking: params.get("booking"),
      event: params.get("event"),
      at: params.get("at"),
      // ?settings=hours (and the other sections): the settings sheet, open on that section.
      settings: settingsDeepLink(params.get("settings")),
      // ?with=<member id>: 找人約時間 with that person chosen (from 成員行事曆).
      with: params.get("with"),
    };
  });
  useEffect(() => {
    if (!deepLink || !calendar) return;
    if (deepLink.with) {
      const memberId = deepLink.with;
      // oxlint-disable-next-line react/set-state-in-effect -- a deep link opens once
      setDeepLink(null);
      clearDeepLink();
      // Arriving from 成員行事曆: let the page settle first, so the sheet rises once over a
      // still page instead of sliding in while the page itself is still fading in.
      // Not cancelled on re-run: clearing the deep link above re-runs this effect at once.
      void Promise.all([
        afterPageSettles(),
        composer.startWith(memberId).catch(() => undefined),
      ]).then(() => resetStack(["people"]));
      return;
    }
    if (deepLink.settings) {
      // oxlint-disable-next-line react/set-state-in-effect -- a deep link opens once
      setDeepLink(null);
      clearDeepLink();
      loadSettings();
      resetStack(["settings", deepLink.settings]);
      return;
    }
    if (deepLink.at && dayKey(new Date(deepLink.at)) !== date && !state.loading) {
      state.goTo(dayKey(new Date(deepLink.at)), "day");
      return;
    }
    if (state.stale || state.loading) return;
    const found = findSubject(calendar, {
      bookingId: deepLink.booking,
      eventId: deepLink.event,
      at: deepLink.at,
    });
    // oxlint-disable-next-line react/set-state-in-effect -- a deep link opens once, after its data arrives
    setDeepLink(null);
    clearDeepLink();
    if (found) {
      setDetail(found);
      resetStack(["detail"]);
    }
  }, [deepLink, calendar, date, state, loadSettings, composer, clearDeepLink, resetStack]);

  const opener = useSubjectOpener(calendar, (next, stacked) => {
    setDetail(next);
    if (stacked) push("detail");
    else open("detail");
  });

  const {
    days,
    startsAt: windowStart,
    endsAt: windowEnd,
  } = viewWindow(view, date, state.weekStart);
  const windowKey = `${windowStart.toISOString()}|${windowEnd.toISOString()}`;
  useEffect(() => {
    if (!arranging || !chosenIds) return;
    let live = true;
    const [from, to] = windowKey.split("|");
    const key = `${windowKey}|${chosenIds}|${attempt}`;
    getPeopleCalendarsFn({
      data: { startsAt: from!, endsAt: to!, memberIds: chosenIds.split(",") },
    })
      .then((people) => live && setLoaded({ key, people, failed: false }))
      .catch(() => live && setLoaded({ key, people: [], failed: true }));
    return () => {
      live = false;
    };
  }, [arranging, chosenIds, windowKey, attempt]);
  // Only an answer for exactly these people and days says who is free; until it arrives the
  // previous calendars may stay on screen, but a time cannot be sent.
  const current = loaded?.key === `${windowKey}|${chosenIds}|${attempt}`;
  const others = useMemo(
    () => (loaded?.people ?? []).filter((person) => chosenIds.split(",").includes(person.id)),
    [loaded, chosenIds],
  );
  // Someone who can no longer be booked is missing from the answer: not free either.
  const complete = chosenIds.split(",").every((id) => others.some((person) => person.id === id));
  // The soonest times everyone is free: one tap instead of dragging.
  const [suggested, setSuggested] = useState<{ key: string; times: TimeRange[] | null } | null>(
    null,
  );
  const suggestKey = `${chosenIds}|${attempt}`;
  useEffect(() => {
    if (!arranging || !chosenIds) return;
    let live = true;
    getSuggestedTimesFn({ data: { memberIds: chosenIds.split(",") } })
      .then(
        (times) =>
          live &&
          setSuggested({
            key: suggestKey,
            times: times.map((time) => ({
              startsAt: new Date(time.startsAt),
              endsAt: new Date(time.endsAt),
            })),
          }),
      )
      // Only a shortcut: dragging on the calendar still works without it.
      .catch(() => live && setSuggested({ key: suggestKey, times: null }));
    return () => {
      live = false;
    };
  }, [arranging, chosenIds, suggestKey]);
  // While arranging the day opens at working hours; a suggested time scrolls into view.
  const [target, setTarget] = useState<Date | null>(null);
  const show = (startsAt: Date) => {
    setTarget(startsAt);
    if (startsAt < windowStart || startsAt >= windowEnd) state.goTo(dayKey(startsAt));
  };
  const focus = !arranging
    ? undefined
    : target && target >= windowStart && target < windowEnd
      ? { key: target.toISOString(), hour: Math.max(target.getHours() - 1, 0) }
      : { key: "working-hours", hour: 8 };
  const items: GridItem[] = useMemo(() => {
    if (!calendar) return [];
    return [
      ...calendar.events.map((event) => ({
        key: event.key,
        title: event.booking
          ? meetingTitle(
              event.booking.category,
              event.title,
              // Many share one subject, so a progress report also says with whom.
              event.booking.category !== "PROGRESS"
                ? ""
                : event.booking.isOrganizer
                  ? event.booking.participants
                      .filter((person) => ["ACCEPTED", "PENDING"].includes(person.response))
                      .map((person) => person.name)
                      .join("、")
                  : event.booking.organizer,
            )
          : event.title || "（無標題）",
        category: event.booking?.category,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        allDay: event.allDay,
        location: event.location,
        tone: (event.booking
          ? "booking"
          : event.showAs === "FREE"
            ? "free"
            : "busy") as GridItem["tone"],
      })),
      // Invitations waiting for my answer appear as tentative, like the iPhone's.
      ...calendar.invitations.map((invitation) => ({
        key: `invitation:${invitation.bookingId}`,
        title: `${meetingTitle(
          invitation.category,
          invitation.purpose,
          invitation.category === "PROGRESS" ? invitation.from : "",
        )}（待回覆）`,
        category: invitation.category,
        startsAt: invitation.startsAt,
        endsAt: invitation.endsAt,
        allDay: false,
        location: invitation.location,
        tone: "tentative" as const,
      })),
    ];
  }, [calendar]);
  const arrangingItems: GridItem[] = useMemo(() => {
    if (!arranging) return items;
    return [
      ...items,
      ...others.flatMap((person, index) =>
        // A meeting we share is already there as mine.
        person.events
          .filter((event) => !event.shared)
          // Two chosen people in one progress report: shown once.
          .filter(
            (event) =>
              !event.meeting ||
              !others
                .slice(0, index)
                .some((earlier) =>
                  earlier.events.some((other) => other.meeting?.id === event.meeting!.id),
                ),
          )
          .map((event) => ({
            key: `other:${event.key}`,
            title: event.meeting
              ? `${meetingTitle(
                  event.meeting.category,
                  event.meeting.purpose,
                  `${event.meeting.organizer} ↔ ${event.meeting.people.join("、")}`,
                )}${event.pending ? "（待回覆）" : ""}`
              : `${person.displayName}・${event.title ?? "忙碌"}`,
            category: event.meeting?.category,
            startsAt: event.startsAt,
            endsAt: event.endsAt,
            allDay: event.allDay,
            location: event.location,
            tone: (event.meeting
              ? event.pending
                ? "tentative"
                : "booking"
              : event.title === null
                ? "private"
                : "other") as GridItem["tone"],
            readOnly: !event.meeting,
          })),
      ),
    ];
  }, [arranging, items, others]);
  const shade = arranging
    ? [
        ...mergeRanges(
          others.flatMap((person) =>
            person.outside.map((range) => ({
              startsAt: new Date(range.startsAt),
              endsAt: new Date(range.endsAt),
            })),
          ),
        ),
        ...others.flatMap((person) =>
          person.timeOff.map((range) => ({ ...range, label: `${person.displayName} 休假` })),
        ),
      ]
    : [];
  // Who the draft collides with (blocks sending) and who it is outside working hours for.
  const conflicts = draft
    ? [
        ...(calendar?.events.some(
          (event) => (event.booking || event.showAs === "BUSY") && overlaps(draft, event),
        )
          ? ["你"]
          : []),
        ...others
          .filter((person) =>
            person.events.some((event) => !event.pending && overlaps(draft, event)),
          )
          .map((person) => person.displayName),
      ]
    : [];
  const outsideFor = draft
    ? others
        .filter((person) => person.outside.some((range) => overlaps(draft, range)))
        .map((person) => person.displayName)
        .filter((name) => !conflicts.includes(name))
    : [];
  const offFor = draft
    ? others
        .filter((person) => person.timeOff.some((range) => overlaps(draft, range)))
        .map((person) => person.displayName)
        .filter((name) => !conflicts.includes(name))
    : [];
  const check: ArrangeCheck = !draft
    ? { state: "none" }
    : draft.startsAt.getTime() <= now.getTime() + minimumNotice
      ? {
          state: "blocked",
          message:
            draft.startsAt <= now
              ? "這個時間已經過了，請換個時間"
              : "至少要在 30 分鐘後開始，請換個時間",
        }
      : draft.startsAt < windowStart || draft.endsAt > windowEnd
        ? { state: "elsewhere" }
        : (current && (loaded?.failed || !complete)) || (state.failed && state.stale)
          ? { state: "failed" }
          : !current || state.stale
            ? { state: "checking" }
            : conflicts.length > 0
              ? { state: "blocked", message: `和${conflicts.join("、")}的行程衝突，請換個時間` }
              : { state: "ready", outsideFor, offFor };
  const endArranging = () => {
    setArranging(false);
    setDraft(null);
    setTarget(null);
    setLoaded(null);
    composer.reset();
  };

  const openItem = (key: string) => {
    if (!calendar) return;
    if (key.startsWith("other:")) {
      const event = others
        .flatMap((person) => person.events)
        .find((item) => `other:${item.key}` === key);
      if (!event?.meeting) return;
      setDetail({ kind: "public", event, meeting: event.meeting });
    } else if (key.startsWith("invitation:")) {
      const invitation = calendar.invitations.find(
        (item) => `invitation:${item.bookingId}` === key,
      );
      if (!invitation) return;
      setDetail({ kind: "invitation", invitation });
    } else {
      const event = calendar.events.find((item) => item.key === key);
      if (!event) return;
      setDetail({ kind: "event", event });
    }
    open("detail");
  };

  const title = new Intl.DateTimeFormat("zh-TW", { year: "numeric", month: "long" }).format(
    dayStart(date),
  );
  const unit = view === "day" ? "天" : view === "week" ? "週" : "個月";
  // The calendar shows the device's time, like the iPhone; say so when it is not the
  // member's own calendar time zone (e.g. while travelling).
  const [deviceZone] = useState(() =>
    typeof window === "undefined" ? null : Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  const otherZone = calendar && deviceZone && deviceZone !== calendar.timeZone ? deviceZone : null;

  // Keyboard: ←/→ move, T today, D/W/M switch views, / searches (not while typing or with
  // a panel open, and never over a modifier shortcut).
  const keys = useRef({ state, arranging, mode, panelOpen: stack.length > 0, open });
  useEffect(() => {
    keys.current = { state, arranging, mode, panelOpen: stack.length > 0, open };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { state, arranging, mode, panelOpen, open } = keys.current;
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (panelOpen || document.querySelector("[role=dialog],[role=alertdialog]")) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input,textarea,select,[contenteditable=true],[role=tablist]")) return;
      if (mode !== "calendar" && !arranging) return;
      const views: Record<string, "day" | "week" | "month"> = { d: "day", w: "week", m: "month" };
      const key = event.key.toLowerCase();
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        // A focused timeline scrolls sideways itself when it is wider than the screen.
        const region = target?.closest("[role=region]");
        if (region && region.scrollWidth > region.clientWidth) return;
        state.step(event.key === "ArrowLeft" ? -1 : 1);
      } else if (key === "t") state.today();
      else if (key in views && !(arranging && key === "m")) state.setView(views[key]!);
      else if ((event.key === "/" || event.code === "Slash") && !arranging) open("search");
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const pageFor = (step: Step): PanelPage | null => {
    if (step === "detail" && detail)
      return {
        key: "detail",
        title:
          detail.kind === "invitation"
            ? "邀請"
            : detail.kind === "organizing"
              ? "我發起的會議"
              : detail.kind === "record"
                ? "紀錄"
                : "行程",
        content: (
          <EventDetails
            detail={detail}
            run={state.run}
            onClose={close}
            onEdit={(event) => {
              setEditing(event);
              setRange(null);
              push("form");
            }}
            onInvite={(bookingId, existing) => {
              composer.startInvite(bookingId, existing);
              push("people");
            }}
          />
        ),
      };
    if (step === "form")
      return {
        key: `form:${editing?.id ?? "new"}`,
        title: editing ? (editing.booking ? "我的提醒" : "編輯行程") : "新增行程",
        form: true,
        content: (
          <EventForm
            event={editing}
            range={range}
            defaults={
              calendar
                ? {
                    lengthMinutes: calendar.preferences.defaultMeetingMinutes,
                    alertMinutes: calendar.preferences.defaultAlertMinutes,
                  }
                : undefined
            }
            run={state.run}
            onDone={close}
            // Opened from an event, 取消 goes back to it.
            onCancel={stack.length > 1 ? back : close}
          />
        ),
      };
    if (step === "search")
      return {
        key: "search",
        title: "搜尋行程",
        content: (
          <CalendarSearch
            opening={opener.opening}
            onOpen={(key, subject, record) => void opener.open(key, subject, record, true)}
          />
        ),
      };
    if (step === "people" || step === "details") return composer.pages[step];
    if (step in settings.pages) return settings.pages[step as SettingsStep];
    return null;
  };
  const pages = stack.map(pageFor).filter(Boolean) as PanelPage[];

  const newEvent = () => {
    setEditing(null);
    setRange(null);
    open("form");
  };
  const findTime = () => {
    composer.startNew();
    open("people");
  };
  function proceed() {
    if (!draft || check.state !== "ready") return;
    composer.setSlot(draft);
    open("details");
  }
  const invitations = calendar?.invitations.length ?? 0;

  const openSettings = () => {
    settings.load();
    open("settings");
  };
  const headerTitle = arranging ? "約時間" : mode === "calendar" ? title : "預約";

  return (
    <>
      <PageHeader
        title={<span className="tabular-nums">{headerTitle}</span>}
        navTitle={headerTitle}
        actions={
          arranging ? (
            <NavButton onClick={endArranging} strong={false}>
              結束
            </NavButton>
          ) : (
            <>
              {/* One ＋ for both ways to add; non-modal so a tour can point into it. */}
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <NavIconButton icon={Plus} label="新增" tour="calendar-add booking-start" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem data-tour="calendar-add-event" onSelect={newEvent}>
                    <CalendarPlus />
                    新增行程
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    data-tour="calendar-add-booking calendar-find-time"
                    onSelect={findTime}
                  >
                    <Users />
                    找人約時間
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <NavMoreMenu tour="calendar-sync">
                <DropdownMenuItem onSelect={() => open("search")}>
                  <Search />
                  搜尋行程
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => navigate("/workspace/calendar/members")}>
                  <UsersRound />
                  成員行事曆
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={openSettings}>
                  <Settings />
                  同步與通知
                </DropdownMenuItem>
              </NavMoreMenu>
            </>
          )
        }
      />
      <div
        ref={frame}
        className="-mx-4 flex h-[calc(100dvh-12rem)] flex-col overflow-hidden sm:-mx-6 lg:mx-0"
      >
        <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-2 px-4 pb-2 sm:px-6 lg:px-0">
          {!arranging && (
            <Segmented
              label="行事曆模式"
              value={mode}
              options={[
                { value: "calendar", label: "行事曆" },
                { value: "booking", label: invitations ? `預約 · ${invitations}` : "預約" },
              ]}
              onChange={setMode}
            />
          )}
          {arranging && (
            // Who (scrolls sideways when many) and add.
            <div className="flex w-full min-w-0 items-center gap-2">
              <div className="rail -my-1.5 -ml-4 flex min-w-0 flex-1 items-center gap-1.5 py-1.5 pl-4 [mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] lg:-ml-1.5 lg:pl-1.5">
                {composer.chosen.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    aria-label={`移除 ${person.displayName}`}
                    onClick={() => {
                      if (composer.chosen.length === 1) return endArranging();
                      composer.remove(person.id);
                    }}
                    className="flex shrink-0 items-center gap-1.5 rounded-full bg-card py-1 pr-2 pl-1 text-[13px]"
                  >
                    <MemberAvatar
                      memberId={person.id}
                      name={person.displayName}
                      hasPhoto={person.hasPhoto}
                      className="size-6 text-[10px]"
                    />
                    <span className="max-w-[7.5rem] truncate">{person.displayName}</span>
                    <X className="size-3.5 text-muted-foreground" aria-hidden />
                  </button>
                ))}
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0 rounded-full"
                aria-label="加人"
                onClick={() => {
                  composer.editPeople();
                  open("people");
                }}
              >
                <UserPlus />
                <span className="hidden sm:inline">加人</span>
              </Button>
            </div>
          )}
          {(mode === "calendar" || arranging) && (
            <div className="ml-auto flex items-center gap-2">
              <div className="flex items-center">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`上一${unit}`}
                  aria-keyshortcuts="ArrowLeft"
                  title={`上一${unit}（←）`}
                  onClick={() => state.step(-1)}
                >
                  <ChevronLeft />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-keyshortcuts="T"
                  title="今天（T）"
                  className="px-2"
                  onClick={state.today}
                >
                  今天
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`下一${unit}`}
                  aria-keyshortcuts="ArrowRight"
                  title={`下一${unit}（→）`}
                  onClick={() => state.step(1)}
                >
                  <ChevronRight />
                </Button>
              </div>
              {(!arranging || desktop) && (
                <div data-tour="calendar-views">
                  <Segmented
                    label="檢視"
                    value={view}
                    options={
                      arranging
                        ? [
                            { value: "day", label: "日" },
                            { value: "week", label: "週" },
                          ]
                        : [
                            { value: "day", label: "日" },
                            { value: "week", label: "週" },
                            { value: "month", label: "月" },
                          ]
                    }
                    onChange={state.setView}
                  />
                </div>
              )}
            </div>
          )}
          {otherZone && mode === "calendar" && !arranging && (
            <p
              className="flex w-full items-center gap-1 text-[12px] text-muted-foreground"
              title={`你的行事曆時區是 ${calendar?.timeZone}`}
            >
              <Globe className="size-3.5" aria-hidden />
              以裝置時區 {otherZone} 顯示
            </p>
          )}
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col">
          {!calendar && state.failed ? (
            <div className="px-4 sm:px-6 lg:px-0">
              <LoadError
                message="行事曆暫時無法讀取，請確認登入狀態後重試。"
                onRetry={() => void state.refresh()}
              />
            </div>
          ) : (
            // The first read of a calendar that did not come with the page (the route's loader
            // usually brings it): the grid's place fills after 300 ms, then the calendar fades in.
            <PageState
              status={calendar ? "ready" : "loading"}
              skeleton={<Skeleton className="h-[60vh] rounded-2xl" />}
              className="flex min-h-0 flex-1 flex-col"
            >
              {calendar && (
                <AnimatePresence mode="popLayout" initial={false}>
                  <m.div
                    key={mode}
                    initial={reduced ? false : { opacity: 0, y: 10, filter: "blur(2px)" }}
                    animate={{
                      opacity: 1,
                      y: 0,
                      filter: "blur(0px)",
                      transitionEnd: { filter: "none" },
                    }}
                    exit={
                      reduced
                        ? { opacity: 0 }
                        : { opacity: 0, y: -6, transition: { duration: 0.12 } }
                    }
                    transition={spring}
                    className="flex min-h-0 flex-1 flex-col"
                  >
                    {mode === "booking" && !arranging ? (
                      <BookingCenter
                        calendar={calendar}
                        run={state.run}
                        opening={opener.opening}
                        onOpenSubject={(key, subject, record) =>
                          void opener.open(key, subject, record)
                        }
                        onCompose={findTime}
                        onOpen={(next) => {
                          setDetail(next);
                          open("detail");
                        }}
                      />
                    ) : (
                      <>
                        {view === "day" && (
                          <WeekStrip
                            date={date}
                            weekStart={state.weekStart}
                            now={now}
                            direction={direction}
                            onPick={(day) => state.goTo(day, "day")}
                          />
                        )}
                        <m.div
                          className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
                          style={{ touchAction: view === "week" ? "auto" : "pan-y" }}
                          onPanEnd={(_, info) => {
                            // Swipe sideways to change day or month (the week scrolls instead).
                            if (
                              view === "week" ||
                              Math.abs(info.offset.x) < 80 ||
                              Math.abs(info.offset.x) < Math.abs(info.offset.y) * 1.5
                            )
                              return;
                            state.step(info.offset.x < 0 ? 1 : -1);
                          }}
                        >
                          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                            <m.div
                              key={`${view}:${days[0]}`}
                              custom={direction}
                              initial={reduced ? false : { opacity: 0, x: direction * 40 }}
                              animate={{ opacity: 1, x: 0 }}
                              exit={
                                reduced
                                  ? { opacity: 0 }
                                  : {
                                      opacity: 0,
                                      x: -direction * 40,
                                      transition: { duration: 0.14 },
                                    }
                              }
                              transition={spring}
                              className="flex min-h-0 flex-1 flex-col"
                            >
                              {view === "month" ? (
                                <MonthView
                                  days={days}
                                  weekStart={state.weekStart}
                                  month={date}
                                  items={items}
                                  now={now}
                                  onOpen={openItem}
                                  onPickDay={(key) => state.goTo(key, "day")}
                                />
                              ) : (
                                <TimeGrid
                                  days={days}
                                  items={arrangingItems}
                                  shade={shade}
                                  now={now}
                                  busy={state.loading}
                                  showDayHeader={view !== "day"}
                                  focus={focus}
                                  selected={arranging ? draft : undefined}
                                  selectionLabel={arranging ? "新會議" : "新行程"}
                                  onOpenSelection={proceed}
                                  hint={!arranging}
                                  slotMinutes={calendar?.slotMinutes}
                                  onOpen={openItem}
                                  onCreate={(selected) => {
                                    if (arranging) return setDraft(selected);
                                    setRange(selected);
                                    setEditing(null);
                                    open("form");
                                  }}
                                />
                              )}
                            </m.div>
                          </AnimatePresence>
                        </m.div>
                      </>
                    )}
                  </m.div>
                </AnimatePresence>
              )}
            </PageState>
          )}
        </div>

        {arranging && (
          <ArrangeBar
            draft={draft}
            check={check}
            onShow={() => draft && show(draft.startsAt)}
            suggestions={suggested?.key === suggestKey ? suggested.times : undefined}
            onSuggestion={(time) => {
              setDraft(time);
              show(time.startsAt);
            }}
            onRetry={() => {
              setAttempt((value) => value + 1);
              if (state.stale) void state.refresh();
            }}
            onClear={() => setDraft(null)}
            onNext={proceed}
          />
        )}
      </div>

      <Panel
        open={pages.length > 0}
        pages={pages}
        motion={nav.motion}
        onBack={back}
        onClose={close}
        label="行事曆"
      />
    </>
  );
}

type ArrangeCheck =
  | { state: "none" | "elsewhere" | "checking" | "failed" }
  | { state: "blocked"; message: string }
  | { state: "ready"; outsideFor: string[]; offFor: string[] };

/** The time being arranged, its length, and what stands in the way, with the next step. */
function ArrangeBar({
  draft,
  check,
  onShow,
  suggestions,
  onSuggestion,
  onRetry,
  onClear,
  onNext,
}: {
  draft: TimeRange | null;
  check: ArrangeCheck;
  onShow: () => void;
  /** undefined while loading, null when they could not be read. */
  suggestions: TimeRange[] | null | undefined;
  onSuggestion: (time: TimeRange) => void;
  onRetry: () => void;
  onClear: () => void;
  onNext: () => void;
}) {
  const reduced = useReducedMotion();
  const desktop = useMediaQuery(PANES_QUERY);
  const dayOf = (at: Date) =>
    new Intl.DateTimeFormat("zh-TW", {
      month: "numeric",
      day: "numeric",
      weekday: "short",
    }).format(at);
  const hints =
    check.state === "ready"
      ? [
          check.offFor.length ? `${check.offFor.join("、")}那時休假` : "",
          check.outsideFor.length ? `在${check.outsideFor.join("、")}的工作時間外` : "",
        ]
          .filter(Boolean)
          .join("；")
      : "";
  const time = (at: Date) =>
    at.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return (
    <m.div
      initial={reduced ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={spring}
      data-tour="booking-arrange"
      data-scroll-inset=""
      className="shrink-0 bg-background/95 px-4 py-2.5 backdrop-blur lg:mt-3 lg:rounded-2xl lg:bg-card"
    >
      {!draft ? (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
          {suggestions && suggestions.length > 0 && (
            <div className="rail -mx-4 -my-1 flex min-w-0 items-center gap-2 px-4 py-1">
              <span className="shrink-0 text-[13px] font-medium">最近大家都有空</span>
              {suggestions.map((item) => (
                <Button
                  key={item.startsAt.toISOString()}
                  variant="secondary"
                  size="sm"
                  className="rounded-full tabular-nums"
                  onClick={() => onSuggestion(item)}
                >
                  {dayOf(item.startsAt)} {time(item.startsAt)}–{time(item.endsAt)}
                </Button>
              ))}
            </div>
          )}
          <p className="truncate text-[13.5px] text-muted-foreground">
            {suggestions?.length === 0 && "兩週內的工作時間沒有共同空檔。"}
            {desktop
              ? "在行事曆上拖曳選擇時間，以 15 分鐘為單位"
              : "點一下選一小時，或按住後拖曳選擇時間"}
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold tabular-nums">
              {/* Date and range each stay whole; a narrow screen breaks between them. */}
              <span className="whitespace-nowrap">{dayOf(draft.startsAt)}</span>{" "}
              <span className="whitespace-nowrap">
                {time(draft.startsAt)}–{time(draft.endsAt)}
              </span>
              <span className="ml-2 text-[13px] font-normal whitespace-nowrap text-muted-foreground">
                {lengthLabel(draft)}
              </span>
            </p>
            <div aria-live="polite">
              {check.state === "blocked" && (
                <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-destructive">
                  <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
                  {check.message}
                </p>
              )}
              {check.state === "failed" && (
                <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-destructive">
                  <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
                  讀不到大家的行程，還不能確認空檔
                </p>
              )}
              {hints && (
                <p className="mt-0.5 text-[13px] text-warning">{hints}，對方仍可決定是否接受</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClear}>
              重選
            </Button>
            {check.state === "elsewhere" ? (
              <Button size="sm" onClick={onShow}>
                回到這個時間
              </Button>
            ) : check.state === "failed" ? (
              <Button size="sm" onClick={onRetry}>
                重試
              </Button>
            ) : (
              <Button
                size="sm"
                data-tour="booking-next"
                disabled={check.state !== "ready"}
                aria-busy={check.state === "checking" || undefined}
                onClick={onNext}
              >
                {/* Checking everyone's calendars: a spinner only once it takes 300 ms. */}
                {check.state === "checking" && (
                  <PendingIndicator pending label="正在確認大家的空檔" />
                )}
                下一步
              </Button>
            )}
          </div>
        </div>
      )}
    </m.div>
  );
}
