import { DocLink } from "@/features/docs/doc-link";
import { Link } from "@tanstack/react-router";
import { CalendarClock, ChevronLeft, ChevronRight, Lock, MapPin, Users } from "lucide-react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@ncku-hsulab/ui/button";
import { ListSkeleton, Skeleton } from "@ncku-hsulab/ui/skeleton";
import { LoadError, PageState, useRememberedCount } from "@ncku-hsulab/ui/loading";
import { useMediaQuery } from "@ncku-hsulab/ui/hooks/use-media-query";
import { NavigationRow, Row, Section } from "@ncku-hsulab/ui/list";
import { ListToolbar } from "@ncku-hsulab/ui/list-toolbar";
import { PANES_QUERY, SPLIT_QUERY } from "@ncku-hsulab/ui/navigation/breakpoints";
import { useNavigate } from "@ncku-hsulab/ui/navigation/link";
import { NavAddButton } from "@ncku-hsulab/ui/nav-actions";
import { EmptyState, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { Segmented } from "@ncku-hsulab/ui/segmented";
import { usePlay, useStage, ViewTransition } from "@ncku-hsulab/ui/view-transition";
import { useFillContent } from "@/features/booking/hooks/use-fill-content";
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
 * people beside the full-height calendar (panes); narrower screens show the list first and
 * the calendar a level below it, once chosen (`?member=`).
 */
export function MemberCalendar({
  member: ref,
  onPick,
}: {
  /** Slug or id from `?member=`. */
  member: string | null;
  onPick: (member: string | null) => void;
}) {
  const desktop = useMediaQuery(PANES_QUERY);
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
    if (!window.matchMedia(SPLIT_QUERY).matches) setViewState("day");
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
  const [search, setSearch] = useState("");
  const picker = (
    <MemberPicker
      directory={directory}
      failed={directoryFailed}
      onRetry={loadDirectory}
      search={search}
      current={person?.id ?? null}
      onPick={(picked) => onPick(picked.slug)}
    />
  );
  const navigate = useNavigate();
  const frame = useRef<HTMLDivElement>(null);
  const listOnly = !desktop && !ref;
  useFillContent(frame, `${desktop}|${Boolean(ref)}`);
  // Panes: another member is a sibling in the list beside, so the calendar rises in place.
  const pane = useRef<HTMLElement>(null);
  usePlay(pane, useStage(desktop ? (ref ?? "") : "level", 0));
  const unit = view === "day" ? "天" : view === "week" ? "週" : "個月";
  // Phones drop the year so the views fit on the same line.
  const title = new Intl.DateTimeFormat("zh-TW", {
    year: desktop ? "numeric" : undefined,
    month: "long",
  }).format(dayStart(date));
  const crumbs = [
    { label: "行事曆與預約", href: "/workspace/calendar" },
    { label: "成員行事曆", href: "/workspace/calendar/members" },
    ...(ref && person
      ? [{ label: person.displayName, href: `/workspace/calendar/members?member=${ref}` }]
      : []),
  ];
  const searchField = { value: search, onChange: setSearch, placeholder: "搜尋成員" };

  return (
    <>
      {/* Below the panes breakpoint the list and a member's calendar are two levels. */}
      <ViewTransition
        viewKey={desktop ? "panes" : ref ? `member:${ref}` : "list"}
        depth={!desktop && ref ? 1 : 0}
      >
        <PageHeader
          title={ref && !desktop ? (person?.displayName ?? "成員行事曆") : "成員行事曆"}
          breadcrumbs={crumbs}
          info={
            result?.state === "shared" || !ref ? (
              <>
                公開的行程顯示標題、時間與地點；不公開的行程只顯示為「忙碌」，看不到內容。標為「空閒」的行程與尚未回覆的邀請不會出現。進度報告公開主題、地點與參加者；其他會議只顯示「會議」。備註與連結永遠不會給別人看。{" "}
                <DocLink topic="booking" section="availability" variant="info" />
              </>
            ) : undefined
          }
          actions={
            person?.accepting && result?.state === "shared" ? (
              <NavAddButton
                label={`和 ${person.displayName} 約時間`}
                onClick={() =>
                  navigate(`/workspace/calendar?with=${encodeURIComponent(person.id)}`)
                }
              />
            ) : undefined
          }
        />
        {listOnly ? (
          <>
            <ListToolbar search={searchField} />
            {picker}
          </>
        ) : (
          <div
            ref={frame}
            className="-mx-4 flex h-[calc(100dvh-12rem)] gap-6 overflow-hidden sm:-mx-6 lg:mx-0"
          >
            {desktop && (
              <aside aria-label="成員" className="flex w-80 shrink-0 flex-col overflow-hidden">
                <ListToolbar search={searchField} placement="bar" />
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
                  {picker}
                </div>
              </aside>
            )}
            <section ref={pane} className="flex min-w-0 flex-1 flex-col" aria-label="成員的行事曆">
              {!ref ? (
                <div className="grid flex-1 place-items-center p-6">
                  <EmptyState
                    icon={<Users />}
                    title="選一位成員"
                    info="看得到對方公開的行程；不公開的行程只顯示為「忙碌」。"
                  />
                </div>
              ) : result?.state === "not-found" ? (
                <div className="grid flex-1 place-items-center p-6">
                  <EmptyState
                    icon={<Users />}
                    title="找不到這位成員"
                    info="對方可能已離開實驗室，或連結有誤。"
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
                    info={
                      result.member.accepting
                        ? "仍可以直接約時間：約的時候會顯示對方哪些時段忙碌。"
                        : "對方目前也不開放別人約時間。"
                    }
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
                <div className="px-4 sm:px-6 lg:px-0">
                  <LoadError
                    message={
                      failed === "RATE_LIMIT"
                        ? "查看得太頻繁，請稍候再試。"
                        : "行事曆暫時無法讀取，請確認登入狀態後重試。"
                    }
                    onRetry={() => setAttempt((value) => value + 1)}
                  />
                </div>
              ) : (
                <>
                  <div className="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-2 px-4 pb-2 sm:px-6 lg:px-0">
                    {desktop && person && (
                      <span className="mr-2 flex min-w-0 items-center gap-2 text-[15px] font-semibold">
                        <MemberAvatar
                          memberId={person.id}
                          name={person.displayName}
                          hasPhoto={person.hasPhoto}
                          className="size-7 text-[11px]"
                        />
                        <span className="truncate">{person.displayName}</span>
                      </span>
                    )}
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
                  <div className="relative flex min-h-0 flex-1 flex-col">
                    {/* The grid keeps its frame; its fill appears only when a read takes
                        longer than 300 ms, and the week fades in over it. */}
                    <PageState
                      status={result ? "ready" : "loading"}
                      skeleton={<Skeleton className="h-[60vh] rounded-2xl" />}
                      className="flex min-h-0 flex-1 flex-col"
                    >
                      {result && (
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
                            <m.div
                              key={`${view}:${days[0]}`}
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
                            </m.div>
                          </AnimatePresence>
                        </>
                      )}
                    </PageState>
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </ViewTransition>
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
    </>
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
        <h3 className="text-[20px] font-semibold text-balance">{title}</h3>
        <p className="mt-1 text-[15px] text-muted-foreground tabular-nums">
          {rangeLabel(block.startsAt, block.endsAt, block.allDay)}
        </p>
      </div>
      {(block.location || block.kind === "meeting") && (
        <Section
          label="詳細資料"
          className="mb-0"
          footer={`這是${owner || "對方"}公開的行程；備註與連結只有本人與參加者看得到。`}
        >
          {block.location && <Row icon={MapPin} label={block.location} />}
          {block.kind === "meeting" && (
            <>
              <Row label="發起人" value={block.organizer} />
              {block.people.length > 0 && (
                <Row label="參加者" value={block.people.join("、")} stack />
              )}
            </>
          )}
        </Section>
      )}
    </div>
  );
}

/** Searchable people, teachers first; those who opted out are listed and say so. */
function MemberPicker({
  directory,
  failed,
  onRetry,
  search,
  current,
  onPick,
}: {
  directory: Directory | null;
  failed: boolean;
  onRetry: () => void;
  search: string;
  current: string | null;
  onPick: (person: Person) => void;
}) {
  const skeletonRows = useRememberedCount(
    "member-calendar:people",
    directory ? directory.members.length : undefined,
    5,
  );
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
  const skeleton = <ListSkeleton variant="profile" caption groups={2} rows={skeletonRows} />;
  // Every return has the same PageState at its root, so the people fade in over a placeholder.
  if (!directory)
    return (
      <PageState
        status={failed ? "error" : "loading"}
        skeleton={skeleton}
        message="暫時讀不到成員。"
        onRetry={onRetry}
      />
    );
  if (groups.length === 0)
    return (
      <PageState status="ready" skeleton={skeleton}>
        <EmptyState title={query ? "沒有符合的成員" : "目前沒有其他成員"} />
      </PageState>
    );
  return (
    <PageState status="ready" skeleton={skeleton}>
      {groups.map((group) => (
        <Section key={group.label} caption={group.label}>
          {group.people.map((person) => (
            <NavigationRow
              key={person.id}
              leading={
                <MemberAvatar
                  memberId={person.id}
                  name={person.displayName}
                  hasPhoto={person.hasPhoto}
                  className="size-9 text-[13px]"
                />
              }
              title={
                <span className={cn(person.id === current && "font-semibold")}>
                  {person.displayName}
                </span>
              }
              subtitle={person.shares ? person.title || "成員" : "未開放行事曆"}
              value={person.shares ? undefined : <Lock className="size-3.5" aria-label="未開放" />}
              onClick={() => onPick(person)}
            />
          ))}
        </Section>
      ))}
    </PageState>
  );
}
