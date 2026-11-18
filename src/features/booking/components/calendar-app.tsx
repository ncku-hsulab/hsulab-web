import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Plus,
  Settings2,
  TriangleAlert,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { dayKey, dayStart, viewWindow } from "@/features/booking/lib/calendar-view";
import type { TimeRange } from "@/features/booking/lib/booking-availability";
import { getPeopleCalendarsFn } from "@/features/booking/server/calendar.functions";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import {
  useCalendar,
  type CalendarEvent,
  type CalendarPreload,
} from "@/features/booking/hooks/use-calendar";
import { ErrorState } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { BookingCenter } from "./booking-center";
import { lengthLabel, useBookingComposer, type ComposerStep } from "./booking-composer";
import { useCalendarSettings, type SettingsStep } from "./calendar-settings";
import { EventDetails, type Detail } from "./event-details";
import { EventForm } from "./event-form";
import { MonthView } from "./month-view";
import { Panel, type PanelPage } from "./panel";
import { TimeGrid, type GridItem } from "./time-grid";
import { WeekStrip } from "./week-strip";

type Mode = "calendar" | "booking";
type Step = "detail" | "form" | ComposerStep | SettingsStep;
type PeopleCalendars = Awaited<ReturnType<typeof getPeopleCalendarsFn>>;
const overlaps = (a: TimeRange, b: { startsAt: string | Date; endsAt: string | Date }) =>
  a.startsAt < new Date(b.endsAt) && a.endsAt > new Date(b.startsAt);
const spring = { type: "spring" as const, stiffness: 420, damping: 40, mass: 0.9 };

/** The workspace calendar: personal events and group bookings in one place. */
export function CalendarApp({ preloaded }: { preloaded: CalendarPreload | null }) {
  const state = useCalendar(preloaded);
  const { calendar, view, date, direction } = state;
  const reduced = useReducedMotion();
  const desktop = useMediaQuery("(min-width: 1024px)");
  const [mode, setMode] = useState<Mode>("calendar");
  const [stack, setStack] = useState<Step[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [range, setRange] = useState<{ startsAt: Date; endsAt: Date } | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const open = (step: Step) => setStack([step]);
  const push = (step: Step) => setStack((current) => [...current, step]);
  const back = () => setStack((current) => current.slice(0, -1));
  const close = () => setStack([]);

  // Arranging a meeting: the chosen people's calendars over mine, and a dragged draft time.
  const [arranging, setArranging] = useState(false);
  const [draft, setDraft] = useState<TimeRange | null>(null);
  const [others, setOthers] = useState<PeopleCalendars>([]);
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
      setOthers([]);
    },
  });
  const chosenIds = composer.chosen.map((person) => person.id).join(",");
  const settings = useCalendarSettings({
    push: (step) => push(step),
    onChanged: () => void state.refresh(),
  });

  // Links from email and push: ?booking=… or ?event=…&at=…
  const [deepLink, setDeepLink] = useState(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    return {
      booking: params.get("booking"),
      event: params.get("event"),
      at: params.get("at"),
      // ?settings=hours opens booking hours (from the profile editor).
      settings: params.get("settings") === "hours",
    };
  });
  useEffect(() => {
    if (!deepLink || !calendar) return;
    if (deepLink.settings) {
      // oxlint-disable-next-line react/set-state-in-effect -- a deep link opens once
      setDeepLink(null);
      window.history.replaceState(window.history.state, "", window.location.pathname);
      settings.load();
      setStack(["settings", "hours"]);
      return;
    }
    if (deepLink.at && dayKey(new Date(deepLink.at)) !== date && !state.loading) {
      state.goTo(dayKey(new Date(deepLink.at)), "day");
      return;
    }
    if (state.stale || state.loading) return;
    const invitation = calendar.invitations.find((item) => item.bookingId === deepLink.booking);
    const own = calendar.organizing.find((item) => item.bookingId === deepLink.booking);
    const event = calendar.events.find(
      (item) =>
        (deepLink.booking && item.booking?.id === deepLink.booking) ||
        (deepLink.event &&
          item.id === deepLink.event &&
          (!deepLink.at || item.startsAt === new Date(deepLink.at).toISOString())),
    );
    const found: Detail | null = invitation
      ? { kind: "invitation", invitation }
      : own
        ? { kind: "organizing", booking: own }
        : event
          ? { kind: "event", event }
          : null;
    // oxlint-disable-next-line react/set-state-in-effect -- a deep link opens once, after its data arrives
    setDeepLink(null);
    window.history.replaceState(window.history.state, "", window.location.pathname);
    if (found) {
      setDetail(found);
      setStack(["detail"]);
    }
  }, [deepLink, calendar, date, state, settings]);

  const { days, startsAt: windowStart, endsAt: windowEnd } = viewWindow(view, date);
  const windowKey = `${windowStart.toISOString()}|${windowEnd.toISOString()}`;
  useEffect(() => {
    if (!arranging || !chosenIds) return;
    let live = true;
    const [from, to] = windowKey.split("|");
    getPeopleCalendarsFn({
      data: { startsAt: from!, endsAt: to!, memberIds: chosenIds.split(",") },
    })
      .then((result) => live && setOthers(result))
      .catch(() => live && setOthers([]));
    return () => {
      live = false;
    };
  }, [arranging, chosenIds, windowKey]);
  const items: GridItem[] = useMemo(() => {
    if (!calendar) return [];
    return [
      ...calendar.events.map((event) => ({
        key: event.key,
        title: event.title || "（無標題）",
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
        title: `${invitation.purpose}（待回覆）`,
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
      ...others.flatMap((person) =>
        person.events.map((event) => ({
          key: `other:${event.key}`,
          title: `${person.displayName}・${event.title ?? "忙碌"}`,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
          allDay: event.allDay,
          location: event.location,
          tone: (event.title === null ? "private" : "other") as GridItem["tone"],
          readOnly: true,
        })),
      ),
      ...(draft
        ? [
            {
              key: "draft",
              title: "新會議",
              startsAt: draft.startsAt.toISOString(),
              endsAt: draft.endsAt.toISOString(),
              allDay: false,
              tone: "draft" as const,
            },
          ]
        : []),
    ];
  }, [arranging, items, others, draft]);
  const shade = arranging ? others.flatMap((person) => person.outside) : [];
  // Who the draft collides with (blocks sending) and who it is outside working hours for.
  const conflicts = draft
    ? [
        ...(calendar?.events.some(
          (event) => (event.booking || event.showAs === "BUSY") && overlaps(draft, event),
        )
          ? ["你"]
          : []),
        ...others
          .filter((person) => person.events.some((event) => overlaps(draft, event)))
          .map((person) => person.displayName),
      ]
    : [];
  const outsideFor = draft
    ? others
        .filter((person) => person.outside.some((range) => overlaps(draft, range)))
        .map((person) => person.displayName)
        .filter((name) => !conflicts.includes(name))
    : [];
  const endArranging = () => {
    setArranging(false);
    setDraft(null);
    setOthers([]);
    composer.reset();
  };

  const openItem = (key: string) => {
    if (!calendar) return;
    if (key === "draft") return void proceed();
    if (key.startsWith("invitation:")) {
      const invitation = calendar.invitations.find(
        (item) => `invitation:${item.bookingId}` === key,
      );
      if (invitation) setDetail({ kind: "invitation", invitation });
    } else {
      const event = calendar.events.find((item) => item.key === key);
      if (event) setDetail({ kind: "event", event });
    }
    open("detail");
  };

  const title = new Intl.DateTimeFormat("zh-TW", { year: "numeric", month: "long" }).format(
    dayStart(date),
  );
  const pageFor = (step: Step): PanelPage | null => {
    if (step === "detail" && detail)
      return {
        key: "detail",
        title:
          detail.kind === "invitation"
            ? "邀請"
            : detail.kind === "organizing"
              ? "我發起的會議"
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
        content: <EventForm event={editing} range={range} run={state.run} onDone={close} />,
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
    if (!draft || conflicts.length) return;
    composer.setSlot(draft);
    open("details");
  }
  const invitations = calendar?.invitations.length ?? 0;

  return (
    <div className="flex h-[calc(100dvh-8rem-env(safe-area-inset-bottom))] flex-col overflow-hidden lg:h-dvh">
      <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3 pb-2 lg:px-6 lg:pt-5">
        <motion.h1
          key={title}
          initial={reduced ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-[20px] font-semibold tabular-nums lg:text-[22px]"
        >
          {arranging ? "約時間" : mode === "calendar" ? title : "預約"}
        </motion.h1>
        {(mode === "calendar" || arranging) && (
          <div className="flex items-center">
            <Button variant="ghost" size="icon" aria-label="上一段" onClick={() => state.step(-1)}>
              <ChevronLeft />
            </Button>
            <Button variant="ghost" size="sm" onClick={state.today}>
              今天
            </Button>
            <Button variant="ghost" size="icon" aria-label="下一段" onClick={() => state.step(1)}>
              <ChevronRight />
            </Button>
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          {!arranging && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="行事曆設定"
              onClick={() => {
                settings.load();
                open("settings");
              }}
            >
              <Settings2 />
            </Button>
          )}
          {arranging && (
            <Button variant="ghost" size="sm" onClick={endArranging}>
              <X />
              結束
            </Button>
          )}
          {desktop && !arranging && (
            <>
              <Button variant="outline" size="sm" onClick={findTime}>
                <Users />
                找人約時間
              </Button>
              <Button size="sm" onClick={newEvent}>
                <Plus />
                新增行程
              </Button>
            </>
          )}
        </div>
        {arranging ? (
          // One line: who (scrolls sideways when many), add, and on wide screens day/week.
          <div className="flex w-full min-w-0 items-center gap-2">
            <div className="-ml-4 flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pl-4 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] lg:ml-0 lg:pl-0">
              {composer.chosen.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  aria-label={`移除 ${person.displayName}`}
                  onClick={() => {
                    if (composer.chosen.length === 1) return endArranging();
                    composer.remove(person.id);
                  }}
                  className="flex shrink-0 items-center gap-1.5 rounded-full bg-card py-1 pr-2 pl-1 text-[13px] shadow-soft"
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
            {desktop && (
              <Segmented
                label="檢視"
                value={view}
                options={[
                  { value: "day", label: "日" },
                  { value: "week", label: "週" },
                ]}
                onChange={state.setView}
              />
            )}
          </div>
        ) : (
          <div className="flex w-full flex-wrap items-center gap-2">
            <Segmented
              label="行事曆模式"
              value={mode}
              options={[
                { value: "calendar", label: "行事曆" },
                { value: "booking", label: invitations ? `預約 · ${invitations}` : "預約" },
              ]}
              onChange={setMode}
            />
            {mode === "calendar" && (
              <Segmented
                label="檢視"
                className="ml-auto"
                value={view}
                options={[
                  { value: "day", label: "日" },
                  { value: "week", label: "週" },
                  { value: "month", label: "月" },
                ]}
                onChange={state.setView}
              />
            )}
          </div>
        )}
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col lg:px-5 lg:pb-5">
        {!calendar ? (
          state.failed ? (
            <ErrorState
              title="行事曆暫時無法讀取"
              description="請確認登入狀態後重試。"
              onRetry={() => void state.refresh()}
              retrying={state.loading}
            />
          ) : (
            <div className="grid flex-1 gap-3">
              <Skeleton className="h-full rounded-2xl" />
            </div>
          )
        ) : (
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={mode}
              initial={reduced ? false : { opacity: 0, y: 10, filter: "blur(2px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
              exit={
                reduced ? { opacity: 0 } : { opacity: 0, y: -6, transition: { duration: 0.12 } }
              }
              transition={spring}
              className="flex min-h-0 flex-1 flex-col"
            >
              {mode === "booking" && !arranging ? (
                <BookingCenter
                  calendar={calendar}
                  run={state.run}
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
                      now={now}
                      direction={direction}
                      onPick={(day) => state.goTo(day, "day")}
                    />
                  )}
                  <motion.div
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
                      <motion.div
                        key={`${view}:${days[0]}`}
                        custom={direction}
                        initial={reduced ? false : { opacity: 0, x: direction * 40 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={
                          reduced
                            ? { opacity: 0 }
                            : { opacity: 0, x: -direction * 40, transition: { duration: 0.14 } }
                        }
                        transition={spring}
                        className="flex min-h-0 flex-1 flex-col"
                      >
                        {view === "month" ? (
                          <MonthView
                            days={days}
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
                            onOpen={openItem}
                            onCreate={(selected) => {
                              if (arranging) return setDraft(selected);
                              setRange(selected);
                              setEditing(null);
                              open("form");
                            }}
                          />
                        )}
                      </motion.div>
                    </AnimatePresence>
                  </motion.div>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </div>

      {arranging && (
        <ArrangeBar
          draft={draft}
          conflicts={conflicts}
          outsideFor={outsideFor}
          onClear={() => setDraft(null)}
          onNext={proceed}
        />
      )}

      {!desktop && calendar && !arranging && (
        <FloatingAdd onEvent={newEvent} onBooking={findTime} />
      )}

      <Panel open={pages.length > 0} pages={pages} onBack={back} onClose={close} label="行事曆" />
    </div>
  );
}

/** Phones: one "+" that opens into the two ways to add something. */
function FloatingAdd({ onEvent, onBooking }: { onEvent: () => void; onBooking: () => void }) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  return (
    <div
      data-floating-dock=""
      className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 flex flex-col items-end gap-2"
    >
      <AnimatePresence>
        {open &&
          [
            { label: "找人約時間", icon: Users, action: onBooking },
            { label: "新增行程", icon: CalendarPlus, action: onEvent },
          ].map((item, index) => (
            <motion.button
              key={item.label}
              type="button"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.9 }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                transition: { ...spring, delay: reduced ? 0 : index * 0.04 },
              }}
              exit={
                reduced
                  ? { opacity: 0 }
                  : { opacity: 0, y: 8, scale: 0.9, transition: { duration: 0.12 } }
              }
              onClick={() => {
                setOpen(false);
                item.action();
              }}
              className="flex h-11 items-center gap-2 rounded-full bg-card px-4 text-[14px] font-medium shadow-[0_10px_30px_-10px_rgb(16_26_16/0.4)]"
            >
              <item.icon className="size-4" aria-hidden />
              {item.label}
            </motion.button>
          ))}
      </AnimatePresence>
      <motion.button
        type="button"
        aria-label={open ? "收合" : "新增"}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        animate={{ rotate: open ? 45 : 0 }}
        transition={spring}
        className="grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_14px_36px_-10px_rgb(16_26_16/0.55)]"
      >
        <Plus className="size-6" aria-hidden />
      </motion.button>
    </div>
  );
}

/** The time being arranged, its length, and what stands in the way, with the next step. */
function ArrangeBar({
  draft,
  conflicts,
  outsideFor,
  onClear,
  onNext,
}: {
  draft: TimeRange | null;
  conflicts: string[];
  outsideFor: string[];
  onClear: () => void;
  onNext: () => void;
}) {
  const reduced = useReducedMotion();
  const desktop = useMediaQuery("(min-width: 1024px)");
  const day = draft
    ? new Intl.DateTimeFormat("zh-TW", {
        month: "numeric",
        day: "numeric",
        weekday: "short",
      }).format(draft.startsAt)
    : "";
  const time = (at: Date) =>
    at.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={spring}
      className="shrink-0 border-t border-border bg-background/95 px-4 py-2.5 backdrop-blur lg:mx-5 lg:mb-5 lg:rounded-2xl lg:border-0 lg:bg-card lg:shadow-soft"
    >
      {!draft ? (
        <p className="truncate text-[13.5px] text-muted-foreground">
          {desktop ? "在行事曆上拖曳選擇時間，以 15 分鐘為單位" : "按住空白處再拖曳，選擇時間"}
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold tabular-nums">
              {day} {time(draft.startsAt)}–{time(draft.endsAt)}
              <span className="ml-2 text-[13px] font-normal whitespace-nowrap text-muted-foreground">
                {lengthLabel(draft)}
              </span>
            </p>
            {conflicts.length > 0 ? (
              <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-destructive">
                <TriangleAlert className="size-3.5 shrink-0" aria-hidden />和{conflicts.join("、")}
                的行程衝突，請換個時間
              </p>
            ) : (
              outsideFor.length > 0 && (
                <p className="mt-0.5 text-[13px] text-warning">
                  在{outsideFor.join("、")}的工作時間外，對方仍可決定是否接受
                </p>
              )
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClear}>
              重選
            </Button>
            <Button size="sm" disabled={conflicts.length > 0} onClick={onNext}>
              下一步
            </Button>
          </div>
        </div>
      )}
    </motion.div>
  );
}
