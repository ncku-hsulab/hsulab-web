import { CalendarPlus, ChevronLeft, ChevronRight, Plus, Settings2, Users } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { dayKey, dayStart, viewWindow } from "@/features/booking/lib/calendar-view";
import { addExtraSlotFn } from "@/features/booking/server/availability.functions";
import {
  useCalendar,
  type CalendarEvent,
  type CalendarPreload,
} from "@/features/booking/hooks/use-calendar";
import { ErrorState } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { BookingCenter } from "./booking-center";
import { useBookingComposer, type ComposerStep } from "./booking-composer";
import { useCalendarSettings, type SettingsStep } from "./calendar-settings";
import { EventDetails, type Detail } from "./event-details";
import { EventForm } from "./event-form";
import { MonthView } from "./month-view";
import { Panel, type PanelPage } from "./panel";
import { TimeGrid, type GridItem } from "./time-grid";
import { WeekStrip } from "./week-strip";

type Mode = "calendar" | "booking";
type Step = "detail" | "form" | "choose" | ComposerStep | SettingsStep;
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

  const composer = useBookingComposer({
    run: state.run,
    push: (step) => push(step),
    onDone: close,
  });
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

  const { days } = viewWindow(view, date);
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

  const openItem = (key: string) => {
    if (!calendar) return;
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
    if (step === "choose" && range)
      return {
        key: "choose",
        info: "「新增行程」是你自己的行程；「設為可預約時段」是額外開放給其他成員預約的時間。",
        title: `${range.startsAt.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}–${range.endsAt.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`,
        content: (
          <div className="grid gap-2 pt-1">
            <Button
              size="lg"
              className="justify-start"
              onClick={() => {
                setEditing(null);
                push("form");
              }}
            >
              <CalendarPlus />
              新增行程
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="justify-start"
              onClick={async () => {
                const ok = await state.run(
                  () =>
                    addExtraSlotFn({
                      data: {
                        startsAt: range.startsAt.toISOString(),
                        endsAt: range.endsAt.toISOString(),
                        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                      },
                    }),
                  "已加入可預約時段",
                );
                if (ok) close();
              }}
            >
              <Users />
              設為可預約時段
            </Button>
          </div>
        ),
      };
    if (step === "people" || step === "time" || step === "details") return composer.pages[step];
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
          {mode === "calendar" ? title : "預約"}
        </motion.h1>
        {mode === "calendar" && (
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
          {desktop && (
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
              {mode === "booking" ? (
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
                            items={items}
                            now={now}
                            busy={state.loading}
                            showDayHeader={view !== "day"}
                            onOpen={openItem}
                            onCreate={(selected) => {
                              setRange(selected);
                              setEditing(null);
                              open("choose");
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

      {!desktop && calendar && <FloatingAdd onEvent={newEvent} onBooking={findTime} />}

      <Panel open={pages.length > 0} pages={pages} onBack={back} onClose={close} label="行事曆" />
    </div>
  );
}

/** Phones: one "+" that opens into the two ways to add something. */
function FloatingAdd({ onEvent, onBooking }: { onEvent: () => void; onBooking: () => void }) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  return (
    <div className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 flex flex-col items-end gap-2">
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
