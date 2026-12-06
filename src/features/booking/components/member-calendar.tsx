import { DocLink } from "@/features/docs/doc-link";
import { Link } from "@tanstack/react-router";
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Lock,
  MapPin,
  Search,
  Users,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@ncku-hsulab/ui/button";
import { Skeleton } from "@ncku-hsulab/ui/skeleton";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { meetingTitle } from "@/features/booking/lib/booking-categories";
import {
  dayKey,
  dayStart,
  rangeLabel,
  stepDate,
  viewWindow,
  type CalendarView,
} from "@/features/booking/lib/calendar-view";
import type { SharedBlock } from "@/features/booking/lib/member-calendar";
import {
  getCalendarMembersFn,
  getMemberCalendarFn,
} from "@/features/booking/server/member-calendar.functions";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import { EmptyState, ErrorState } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
import { InfoTip } from "./info-tip";
import { MonthView } from "./month-view";
import { Panel } from "./panel";
import { TimeGrid, type GridItem } from "./time-grid";
import { WeekStrip } from "./week-strip";

type Directory = Awaited<ReturnType<typeof getCalendarMembersFn>>;
type Person = Directory["members"][number];
type Result = Awaited<ReturnType<typeof getMemberCalendarFn>>;
const spring = { type: "spring" as const, stiffness: 420, damping: 40, mass: 0.9 };
const order: CalendarView[] = ["day", "week", "month"];

function itemFor(block: SharedBlock): GridItem {
  const time = { key: block.key, startsAt: block.startsAt, endsAt: block.endsAt };
  if (block.kind === "meeting")
    return {
      ...time,
      allDay: block.allDay,
      tone: "booking",
      category: block.category,
      title: meetingTitle(
        block.category,
        block.purpose,
        [block.organizer, ...block.people].join("、"),
      ),
      location: block.location,
    };
  if (block.kind === "event")
    return {
      ...time,
      allDay: block.allDay,
      tone: "other",
      title: block.title,
      location: block.location,
    };
  return { ...time, allDay: block.allDay, tone: "private", title: "忙碌", readOnly: true };
}

/**
 * 成員行事曆: one member's calendar as the lab sees it, read-only. Wide screens keep the
 * people beside the calendar; phones show the list first and the calendar once chosen.
 */
export function MemberCalendar({
  member: ref,
  onPick,
}: {
  /** Slug or id from `?member=`. */
  member: string | null;
  onPick: (member: string | null) => void;
}) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  const reduced = useReducedMotion();
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [directoryFailed, setDirectoryFailed] = useState(false);
  const loadDirectory = useCallback(() => {
    getCalendarMembersFn()
      .then((next) => {
        setDirectory(next);
        setDirectoryFailed(false);
      })
      .catch(() => setDirectoryFailed(true));
  }, []);
  useEffect(loadDirectory, [loadDirectory]);

  const [view, setViewState] = useState<CalendarView>("week");
  const [date, setDate] = useState(() => dayKey(new Date()));
  const [direction, setDirection] = useState<1 | -1>(1);
  useEffect(() => {
    // Phones open on a day, like the personal calendar.
    // oxlint-disable-next-line react/set-state-in-effect -- synchronize viewport after hydration
    if (window.matchMedia("(max-width: 767px)").matches) setViewState("day");
  }, []);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const weekStart = directory?.weekStart ?? 1;
  const { days, startsAt, endsAt } = viewWindow(view, date, weekStart);
  const windowKey = `${ref}|${startsAt.toISOString()}|${endsAt.toISOString()}`;

  const [loaded, setLoaded] = useState<{ key: string; result: Result } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!ref) return;
    let live = true;
    const [, from, to] = windowKey.split("|");
    getMemberCalendarFn({ data: { member: ref, startsAt: from!, endsAt: to! } })
      .then((result) => {
        if (!live) return;
        setLoaded({ key: windowKey, result });
        setFailed(null);
      })
      .catch((error: unknown) => {
        if (!live) return;
        const code =
          typeof error === "object" && error && "code" in error ? String(error.code) : "";
        setFailed(code === "RATE_LIMIT" ? "RATE_LIMIT" : "UNAVAILABLE");
      });
    return () => {
      live = false;
    };
  }, [ref, windowKey, attempt]);
  // The previous window stays on screen (same person) while the next one loads.
  const result = loaded && loaded.key.split("|")[0] === ref ? loaded.result : null;
  const loading = Boolean(ref) && loaded?.key !== windowKey && !failed;

  const items = useMemo(
    () => (result?.state === "shared" ? result.blocks.map(itemFor) : []),
    [result],
  );
  const [opened, setOpened] = useState<SharedBlock | null>(null);
  const openItem = (key: string) => {
    if (result?.state !== "shared") return;
    const block = result.blocks.find((item) => item.key === key);
    if (block && block.kind !== "busy") setOpened(block);
  };

  const move = {
    step: (by: 1 | -1) => {
      setDirection(by);
      setDate((current) => stepDate(view, current, by));
    },
    today: () => {
      const key = dayKey(new Date());
      setDirection(key >= date ? 1 : -1);
      setDate(key);
    },
    goTo: (key: string, next: CalendarView = view) => {
      setDirection(key >= date ? 1 : -1);
      setDate(key);
      setViewState(next);
    },
    setView: (next: CalendarView) => {
      setDirection(order.indexOf(next) >= order.indexOf(view) ? 1 : -1);
      setViewState(next);
    },
  };
  // Keyboard, as on the personal calendar: ←/→ move, T today, D/W/M switch views.
  const keys = useRef({ move, ready: false });
  useEffect(() => {
    keys.current = { move, ready: Boolean(ref) && !opened };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { move, ready } = keys.current;
      if (!ready || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey)
        return;
      if (document.querySelector("[role=dialog],[role=alertdialog]")) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input,textarea,select,[contenteditable=true],[role=tablist]")) return;
      const views: Record<string, CalendarView> = { d: "day", w: "week", m: "month" };
      const key = event.key.toLowerCase();
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        const region = target?.closest("[role=region]");
        if (region && region.scrollWidth > region.clientWidth) return;
        move.step(event.key === "ArrowLeft" ? -1 : 1);
      } else if (key === "t") move.today();
      else if (key in views) move.setView(views[key]!);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const listed = directory?.members.find((person) => person.id === ref || person.slug === ref);
  const person = result && result.state !== "not-found" ? result.member : listed;
  const picker = (
    <MemberPicker
      directory={directory}
      failed={directoryFailed}
      onRetry={loadDirectory}
      current={person?.id ?? null}
      onPick={(picked) => onPick(picked.slug)}
    />
  );
  const showPicker = desktop || !ref;
  const unit = view === "day" ? "天" : view === "week" ? "週" : "個月";
  // Phones drop the year so the views fit on the same line.
  const title = new Intl.DateTimeFormat("zh-TW", {
    year: desktop ? "numeric" : undefined,
    month: "long",
  }).format(dayStart(date));

  return (
    <div className="flex h-[calc(100dvh-8rem-env(safe-area-inset-bottom))] overflow-hidden lg:h-dvh">
      {showPicker && (
        <aside className="flex w-full min-w-0 flex-col lg:w-80 lg:shrink-0 lg:pb-5 lg:pl-5">
          {picker}
        </aside>
      )}
      {(desktop || ref) && (
        <section className="flex min-w-0 flex-1 flex-col" aria-label="成員的行事曆">
          {!ref ? (
            <div className="grid flex-1 place-items-center p-6">
              <EmptyState
                icon={<Users />}
                title="選一位成員"
                description="看得到對方公開的行程；不公開的行程只顯示為「忙碌」。"
                className="bg-transparent"
              />
            </div>
          ) : (
            <>
              <header className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-2 px-4 pt-3 pb-2 lg:px-6 lg:pt-5">
                {!desktop && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="選其他成員"
                    className="-ml-2"
                    onClick={() => onPick(null)}
                  >
                    <ChevronLeft />
                  </Button>
                )}
                {person ? (
                  <div className="flex min-w-0 items-center gap-2.5">
                    <MemberAvatar
                      memberId={person.id}
                      name={person.displayName}
                      hasPhoto={person.hasPhoto}
                      className="size-8 text-[12px]"
                    />
                    <h1 className="truncate text-[18px] font-semibold lg:text-[20px]">
                      {person.displayName}
                    </h1>
                    {result?.state === "shared" && (
                      <InfoTip label="看得到什麼">
                        <p>
                          公開的行程顯示標題、時間與地點；不公開的行程只顯示為「忙碌」，看不到內容。標為「空閒」的行程與尚未回覆的邀請不會出現。
                        </p>
                        <p className="mt-2">
                          進度報告公開主題、地點與參加者；其他會議只顯示「會議」。備註與連結永遠不會給別人看。
                        </p>
                        <p className="mt-2">
                          <DocLink topic="booking" section="availability" variant="info" />
                        </p>
                      </InfoTip>
                    )}
                  </div>
                ) : (
                  <Skeleton className="h-8 w-40 rounded-full" />
                )}
                {person?.accepting && result?.state === "shared" && (
                  <Button asChild size="sm" variant="secondary" className="ml-auto rounded-full">
                    <Link
                      to="/workspace/calendar"
                      search={{ with: person.id }}
                      preload="intent"
                      preloadDelay={0}
                    >
                      <CalendarClock />
                      約時間
                    </Link>
                  </Button>
                )}
              </header>
              {result?.state === "not-found" ? (
                <div className="grid flex-1 place-items-center p-6">
                  <EmptyState
                    icon={<Users />}
                    title="找不到這位成員"
                    description="對方可能已離開實驗室，或連結有誤。"
                    className="bg-transparent"
                    action={
                      <Button variant="outline" onClick={() => onPick(null)}>
                        選其他成員
                      </Button>
                    }
                  />
                </div>
              ) : result?.state === "private" ? (
                <div className="grid flex-1 place-items-center p-6">
                  <EmptyState
                    icon={<Lock />}
                    title="這位成員未開放行事曆"
                    description={
                      result.member.accepting
                        ? "仍可以直接約時間：約的時候會顯示對方哪些時段忙碌。"
                        : "對方目前也不開放別人約時間。"
                    }
                    className="bg-transparent"
                    action={
                      result.member.accepting && (
                        <Button asChild>
                          <Link to="/workspace/calendar" search={{ with: result.member.id }}>
                            <CalendarClock />
                            改為約時間
                          </Link>
                        </Button>
                      )
                    }
                  />
                </div>
              ) : failed && !result ? (
                <div className="grid flex-1 place-items-center p-6">
                  <ErrorState
                    title="行事曆暫時無法讀取"
                    description={
                      failed === "RATE_LIMIT"
                        ? "查看得太頻繁，請稍候再試。"
                        : "請確認登入狀態後重試。"
                    }
                    onRetry={() => setAttempt((value) => value + 1)}
                  />
                </div>
              ) : (
                <>
                  <div className="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-2 px-4 pb-2 lg:px-6">
                    <h2 className="mr-1 text-[15px] font-semibold tabular-nums">{title}</h2>
                    <div className="flex items-center">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`上一${unit}`}
                        aria-keyshortcuts="ArrowLeft"
                        onClick={() => move.step(-1)}
                      >
                        <ChevronLeft />
                      </Button>
                      <Button variant="ghost" size="sm" aria-keyshortcuts="T" onClick={move.today}>
                        今天
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`下一${unit}`}
                        aria-keyshortcuts="ArrowRight"
                        onClick={() => move.step(1)}
                      >
                        <ChevronRight />
                      </Button>
                    </div>
                    <Segmented
                      label="檢視"
                      className="ml-auto"
                      value={view}
                      options={[
                        { value: "day", label: "日" },
                        { value: "week", label: "週" },
                        { value: "month", label: "月" },
                      ]}
                      onChange={move.setView}
                    />
                  </div>
                  <div className="relative flex min-h-0 flex-1 flex-col lg:px-5 lg:pb-5">
                    {!result ? (
                      <Skeleton className="h-full flex-1 rounded-2xl" />
                    ) : (
                      <>
                        {view === "day" && (
                          <WeekStrip
                            date={date}
                            weekStart={weekStart}
                            now={now}
                            direction={direction}
                            onPick={(day) => move.goTo(day, "day")}
                          />
                        )}
                        <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                          <motion.div
                            key={`${view}:${days[0]}`}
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
                                weekStart={weekStart}
                                month={date}
                                items={items}
                                now={now}
                                onOpen={openItem}
                                onPickDay={(key) => move.goTo(key, "day")}
                              />
                            ) : (
                              <TimeGrid
                                days={days}
                                items={items}
                                now={now}
                                busy={loading}
                                showDayHeader={view !== "day"}
                                onOpen={openItem}
                              />
                            )}
                          </motion.div>
                        </AnimatePresence>
                      </>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}
      <Panel
        open={opened !== null}
        label="行程"
        onBack={() => setOpened(null)}
        onClose={() => setOpened(null)}
        pages={
          opened
            ? [
                {
                  key: `detail:${opened.key}`,
                  title: "行程",
                  content: <SharedDetail block={opened} owner={person?.displayName ?? ""} />,
                },
              ]
            : []
        }
      />
    </div>
  );
}

/** What a public event or meeting says, nothing more than the calendar block carries. */
function SharedDetail({ block, owner }: { block: SharedBlock; owner: string }) {
  if (block.kind === "busy") return null;
  const title =
    block.kind === "meeting" ? meetingTitle(block.category, block.purpose) : block.title;
  return (
    <div className="grid gap-4 pt-1">
      <div>
        <h3 className="text-[18px] font-semibold text-balance">{title}</h3>
        <p className="mt-1 text-[14px] text-muted-foreground tabular-nums">
          {rangeLabel(block.startsAt, block.endsAt, block.allDay)}
        </p>
      </div>
      {block.location && (
        <p className="flex items-start gap-2 text-[14px]">
          <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          {block.location}
        </p>
      )}
      {block.kind === "meeting" && (
        <div className="grid gap-1 text-[14px]">
          <p>
            <span className="text-muted-foreground">發起人 </span>
            {block.organizer}
          </p>
          {block.people.length > 0 && (
            <p>
              <span className="text-muted-foreground">參加者 </span>
              {block.people.join("、")}
            </p>
          )}
        </div>
      )}
      <p className="text-[12.5px] text-muted-foreground">
        這是{owner || "對方"}公開的行程；備註與連結只有本人與參加者看得到。
      </p>
    </div>
  );
}

/** Searchable people, teachers first; those who opted out are listed and say so. */
function MemberPicker({
  directory,
  failed,
  onRetry,
  current,
  onPick,
}: {
  directory: Directory | null;
  failed: boolean;
  onRetry: () => void;
  current: string | null;
  onPick: (person: Person) => void;
}) {
  const id = useId();
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const people = (directory?.members ?? []).filter(
    (person) =>
      !query ||
      person.displayName.toLowerCase().includes(query) ||
      (person.title ?? "").toLowerCase().includes(query),
  );
  const groups = [
    { label: "老師", people: people.filter((person) => person.teacher) },
    { label: "成員", people: people.filter((person) => !person.teacher) },
  ].filter((group) => group.people.length > 0);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-4 pt-3 pb-2 lg:px-1 lg:pt-5">
        <Link
          to="/workspace/calendar"
          className="group mb-1 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft
            className="size-4 transition-transform group-hover:-translate-x-0.5"
            aria-hidden
          />
          我的行事曆
        </Link>
        <h1 className="text-[20px] font-semibold lg:text-[22px]">成員行事曆</h1>
        <div className="relative mt-3">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <label htmlFor={`${id}-search`} className="sr-only">
            搜尋成員
          </label>
          <input
            id={`${id}-search`}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜尋成員"
            className="h-10 w-full rounded-xl bg-muted/60 pr-3 pl-9 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4 lg:px-0">
        {!directory ? (
          failed ? (
            <div className="grid place-items-center gap-3 py-12 text-center">
              <p className="text-[13px] text-muted-foreground">暫時讀不到成員。</p>
              <Button size="sm" variant="outline" onClick={onRetry}>
                重試
              </Button>
            </div>
          ) : (
            <div className="grid gap-1 px-2" aria-busy="true" aria-label="讀取中">
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} className="h-14 rounded-xl" />
              ))}
            </div>
          )
        ) : groups.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-muted-foreground">
            {query ? "沒有符合的成員。" : "目前沒有其他成員。"}
          </p>
        ) : (
          groups.map((group) => (
            <section key={group.label} className="grid gap-0.5 pt-1">
              <h2 className="px-2 pt-1 text-[12px] font-medium text-muted-foreground">
                {group.label}
              </h2>
              <ul className="grid gap-0.5">
                {group.people.map((person) => {
                  const on = person.id === current;
                  return (
                    <li key={person.id}>
                      <button
                        type="button"
                        aria-current={on ? "true" : undefined}
                        onClick={() => onPick(person)}
                        className={cn(
                          "flex min-h-14 w-full items-center gap-3 rounded-xl px-2 text-left transition-colors hover:bg-muted",
                          on && "bg-muted",
                        )}
                      >
                        <MemberAvatar
                          memberId={person.id}
                          name={person.displayName}
                          hasPhoto={person.hasPhoto}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-medium">
                            {person.displayName}
                          </span>
                          <span className="block truncate text-[12px] text-muted-foreground">
                            {person.shares ? person.title || "成員" : "未開放行事曆"}
                          </span>
                        </span>
                        {!person.shares && (
                          <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
