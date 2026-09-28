import {
  CalendarClock,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  Info,
  Inbox,
  Loader2,
  Mail,
  MailX,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Skeleton } from "@/shared/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { useMediaQuery } from "@/shared/hooks/use-media-query";
import { EmptyState, ErrorState, Notice } from "@/features/workspace/shell/page";
import { Segmented } from "@/features/workspace/ui/segmented";
import {
  formatDate,
  localInput,
  shiftDay,
  statusNames,
  timeLabel,
  useWorkspaceCalendar,
  type WorkspaceCalendarState,
} from "./use-calendar";

const slotHeight = 24; // px per 30 minutes; the hook scrolls to 08:00 at 8 × 48px.

type Mode = "personal" | "booking";
type BookingView = "incoming" | "outgoing" | "history" | "activity";

/**
 * Full-height calendar app: the page never scrolls; only the time grid or the active list
 * does. "我的行事曆" is personal scheduling, "預約" is a master–detail view for requests
 * and booking other members.
 */
export function WorkspaceCalendar() {
  const state = useWorkspaceCalendar();
  const { calendar, loading, message, editor, tab, recipientId, recipient, busy } = state;
  const desktop = useMediaQuery("(min-width: 1024px)");
  const [mode, setMode] = useState<Mode>("personal");
  const [mobileDetail, setMobileDetail] = useState(false);
  const setView = state.setView;

  // Seven columns do not fit a phone; start small screens on the day view.
  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) setView("day");
  }, [setView]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setMobileDetail(false);
    state.setRecipientId("");
    state.setTab(next === "personal" ? "calendar" : "incoming");
  };
  const openBookingView = (view: BookingView) => {
    state.setRecipientId("");
    state.setTab(view);
    setMobileDetail(true);
  };
  const openPerson = (id: string) => {
    state.setRecipientId(id);
    state.setTab("calendar");
    setMobileDetail(true);
  };

  const incoming = calendar?.incoming.length ?? 0;
  const outgoing = calendar?.outgoing.length ?? 0;
  const bookingSelection = recipientId ? "person" : tab;
  const showList = desktop || !mobileDetail;
  const showDetail = desktop || mobileDetail;

  return (
    <div className="flex h-[calc(100dvh-8rem-env(safe-area-inset-bottom))] flex-col overflow-hidden lg:h-dvh">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4 lg:h-16 lg:px-6">
        <h1 className="hidden text-lg font-semibold sm:block">行事曆</h1>
        <Segmented
          label="行事曆模式"
          value={mode}
          options={[
            { value: "personal", label: "我的行事曆" },
            { value: "booking", label: incoming ? `預約 · ${incoming}` : "預約" },
          ]}
          onChange={switchMode}
        />
        <div className="ml-auto flex items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="行事曆說明">
                <Info />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 text-[13px] leading-relaxed">
              <p className="font-medium">使用說明</p>
              <ul className="mt-2 grid gap-1.5 text-muted-foreground">
                <li>預設可預約；已確認的行程會自動保留為忙碌。</li>
                <li>預約須經對方確認，確認後才出現在雙方行事曆。</li>
                <li>Email 寄送尚未啟用；ICS 為快照，取消後須自行更新外部行事曆。</li>
                <li>時區：{state.timeZone || "裝置時區"}</li>
              </ul>
            </PopoverContent>
          </Popover>
          {mode === "personal" ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => state.openForm("availability")}
                disabled={!calendar || loading || busy}
              >
                <SlidersHorizontal />
                <span className="hidden sm:inline">可約設定</span>
              </Button>
              <Button
                size="sm"
                disabled={!calendar || loading || busy}
                onClick={() => state.openForm("personal")}
              >
                <CalendarPlus />
                <span className="hidden sm:inline">新增行程</span>
              </Button>
            </>
          ) : (
            recipient && (
              <Button size="sm" disabled={busy} onClick={() => state.openForm("booking")}>
                <CalendarPlus />
                <span className="hidden sm:inline">指定時間</span>
              </Button>
            )
          )}
        </div>
      </header>

      {message && !editor && (
        <Notice tone="error" className="mx-4 mt-3 lg:mx-6">
          {message}
        </Notice>
      )}

      {!calendar && loading ? (
        <div className="grid flex-1 gap-3 p-4 lg:p-6">
          <Skeleton className="h-10 rounded-lg" />
          <Skeleton className="h-full rounded-xl" />
        </div>
      ) : !calendar ? (
        <div className="p-4 lg:p-6">
          <ErrorState
            title="行事曆暫時無法讀取"
            description="請確認登入狀態後重試。"
            onRetry={() => void state.refresh()}
            retrying={loading}
          />
        </div>
      ) : mode === "personal" ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:p-5">
          <CalendarToolbar state={state} />
          <TimeGrid state={state} />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          {showList && (
            <aside
              aria-label="預約與成員"
              className="flex min-h-0 w-full shrink-0 flex-col border-border lg:w-80 lg:border-r"
            >
              <nav aria-label="預約清單" className="grid gap-0.5 border-b border-border p-2">
                {(
                  [
                    ["incoming", "收到的預約", Inbox, incoming],
                    ["outgoing", "我送出的", Send, outgoing],
                    ["history", "紀錄與動態", History, 0],
                  ] as const
                ).map(([view, label, Icon, count]) => {
                  const selected =
                    bookingSelection === view ||
                    (view === "history" && bookingSelection === "activity");
                  return (
                    <button
                      key={view}
                      type="button"
                      aria-current={selected && desktop ? "page" : undefined}
                      onClick={() => openBookingView(view)}
                      className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-left text-sm hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-accent-foreground"
                    >
                      <Icon className="size-4 text-muted-foreground" />
                      <span className="flex-1">{label}</span>
                      {count > 0 && (
                        <span className="rounded-full bg-primary px-1.5 text-[11px] leading-[18px] font-semibold text-primary-foreground tabular-nums">
                          {count}
                        </span>
                      )}
                      {!desktop && <ChevronRight className="size-4 text-muted-foreground" />}
                    </button>
                  );
                })}
              </nav>
              <div className="min-h-0 flex-1 overflow-y-auto p-2">
                <PeoplePanel state={state} onPicked={openPerson} bare />
              </div>
            </aside>
          )}
          {showDetail && (
            <section aria-label="預約內容" className="flex min-h-0 min-w-0 flex-1 flex-col">
              {!desktop && (
                <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-2">
                  <Button variant="ghost" size="sm" onClick={() => setMobileDetail(false)}>
                    <ChevronLeft />
                    返回
                  </Button>
                  <span className="truncate text-sm font-medium">
                    {recipient
                      ? `預約 ${recipient.displayName}`
                      : tab === "incoming"
                        ? "收到的預約"
                        : tab === "outgoing"
                          ? "我送出的"
                          : "紀錄與動態"}
                  </span>
                </div>
              )}
              {recipientId ? (
                <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:p-5">
                  <CalendarToolbar state={state} />
                  <TimeGrid state={state} />
                </div>
              ) : (
                <div className="min-h-0 flex-1 overflow-y-auto p-3 lg:p-5">
                  {(tab === "history" || tab === "activity") && (
                    <Segmented
                      label="紀錄類型"
                      className="mb-3"
                      value={tab}
                      options={[
                        { value: "history", label: "預約紀錄" },
                        { value: "activity", label: "通知動態" },
                      ]}
                      onChange={(next) => state.setTab(next)}
                    />
                  )}
                  <BookingLists state={state} />
                </div>
              )}
            </section>
          )}
        </div>
      )}
      <EditorDialog state={state} />
    </div>
  );
}

function Avatar({ name, self }: { name: string; self?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold",
        self ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground",
      )}
    >
      {name.slice(0, 1)}
    </span>
  );
}

function PeoplePanel({
  state,
  onPicked,
  bare,
}: {
  state: WorkspaceCalendarState;
  onPicked?: (id: string) => void;
  bare?: boolean;
}) {
  const { calendar, recipientId, search, loading } = state;
  const matches = (calendar?.recipients ?? []).filter((member) =>
    `${member.displayName} ${member.title ?? ""}`.toLowerCase().includes(search.toLowerCase()),
  );
  const pick = (id: string) => {
    if (onPicked) onPicked(id);
    else {
      state.setRecipientId(id);
      state.setTab("calendar");
    }
  };
  const row =
    "flex min-h-11 w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted aria-pressed:bg-accent aria-pressed:text-accent-foreground";
  return (
    <div className={cn(!bare && "rounded-xl border border-border bg-card p-3 shadow-soft")}>
      {!bare && (
        <>
          <button
            type="button"
            aria-pressed={!recipientId}
            onClick={() => pick("")}
            className={row}
          >
            <Avatar name="我" self />
            <span className="text-sm font-medium">我的行事曆</span>
          </button>
          <div className="my-3 h-px bg-border" />
        </>
      )}
      <Label htmlFor="calendar-people-search" className="mb-2 px-1 text-xs text-muted-foreground">
        找人預約
      </Label>
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="calendar-people-search"
          type="search"
          value={search}
          onChange={(event) => state.setSearch(event.target.value)}
          placeholder="搜尋姓名或職稱"
          className="pl-9"
        />
      </div>
      <div className="grid max-h-[50dvh] gap-0.5 overflow-y-auto lg:max-h-[calc(100dvh-20rem)]">
        {matches.map((member) => (
          <button
            key={member.id}
            type="button"
            aria-pressed={recipientId === member.id}
            onClick={() => pick(member.id)}
            className={row}
          >
            <Avatar name={member.displayName} />
            <span className="min-w-0">
              <strong className="block truncate text-sm font-medium">{member.displayName}</strong>
              <small className="block truncate text-xs text-muted-foreground">
                {member.title || "成員"}
              </small>
            </span>
          </button>
        ))}
        {!loading && calendar && matches.length === 0 && (
          <p className="px-2 py-4 text-center text-[13px] text-muted-foreground">
            {search ? "找不到符合的成員。" : "目前沒有其他公開成員。"}
          </p>
        )}
      </div>
    </div>
  );
}

function CalendarToolbar({ state }: { state: WorkspaceCalendarState }) {
  const { days, firstDay, view, busy, date, minDate, maxDate, today, recipient, recipientId } =
    state;
  const last = days[days.length - 1] ?? firstDay;
  const range =
    days.length === 1
      ? new Intl.DateTimeFormat("zh-TW", {
          month: "long",
          day: "numeric",
          weekday: "short",
        }).format(firstDay)
      : `${firstDay.getMonth() + 1}/${firstDay.getDate()} – ${last.getMonth() + 1}/${last.getDate()}`;
  return (
    <div className="grid shrink-0 gap-2">
      <div className="flex items-center gap-2">
        <div className="flex items-center rounded-lg border border-border bg-card p-0.5">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={view === "week" ? "上一週" : "前一天"}
            disabled={busy || localInput(shiftDay(firstDay, -days.length)).slice(0, 10) < minDate}
            onClick={() => state.setDate(localInput(shiftDay(firstDay, -days.length)).slice(0, 10))}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => state.setDate(today)}
            disabled={busy}
            className="px-2.5"
          >
            今天
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={view === "week" ? "下一週" : "後一天"}
            disabled={busy || localInput(shiftDay(firstDay, days.length)).slice(0, 10) > maxDate}
            onClick={() => state.setDate(localInput(shiftDay(firstDay, days.length)).slice(0, 10))}
          >
            <ChevronRight />
          </Button>
        </div>
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold tabular-nums sm:text-lg">
          {range}
          <span className="ml-2 hidden text-[13px] font-normal text-muted-foreground sm:inline">
            {recipient
              ? `預約 ${recipient.displayName}`
              : recipientId
                ? "成員行事曆"
                : "我的行事曆"}
          </span>
        </h2>
        <Input
          aria-label="選擇日期"
          type="date"
          min={minDate}
          max={maxDate}
          value={date}
          disabled={busy}
          className="hidden h-9 w-auto bg-card sm:block"
          onChange={(event) => {
            if (event.target.value && event.target.validity.valid)
              state.setDate(event.target.value);
          }}
        />
        <Segmented
          label="日或週檢視"
          value={view}
          options={[
            { value: "week", label: "週" },
            { value: "day", label: "日" },
          ]}
          onChange={(next) => !busy && state.setView(next)}
        />
      </div>
      {recipient?.restrictedHours && (
        <Notice tone="info">此成員已限定可約時段；僅顯示雙方皆有空的時間。</Notice>
      )}
      {recipientId && !state.loading && !recipient && state.calendar && (
        <Notice tone="warning">此成員目前不在可預約清單，請選擇其他成員。</Notice>
      )}
      {recipient && !state.loading && recipient.availability.length === 0 && (
        <Notice tone="warning">這段日期沒有雙方可約時間，可切換日期或選擇其他成員。</Notice>
      )}
    </div>
  );
}

function TimeGrid({ state }: { state: WorkspaceCalendarState }) {
  const { calendar, days, today, recipient, recipientId, free, busy, now, loading, timeline } =
    state;
  if (!calendar) return null;
  const nowKey = localInput(now).slice(0, 10);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-soft">
      {loading && (
        <div className="absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden bg-accent">
          <div className="h-full w-1/3 animate-[calendar-progress_1s_ease-in-out_infinite] bg-primary" />
        </div>
      )}
      <div
        ref={timeline}
        // Keyboard users must be able to scroll past disabled/past slots.
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="region"
        aria-label="全天時間表，可捲動查看"
        className="min-h-0 flex-1 overflow-auto overscroll-contain focus-visible:outline-offset-[-2px]"
      >
        <div
          className="grid min-w-full"
          style={{
            gridTemplateColumns: `3.25rem repeat(${days.length}, minmax(${days.length > 1 ? "5.5rem" : "0"}, 1fr))`,
          }}
        >
          <div className="sticky top-0 left-0 z-20 border-r border-b border-border bg-card" />
          {days.map((day) => {
            const isToday = localInput(day).slice(0, 10) === today;
            return (
              <div
                key={day.toISOString()}
                className="sticky top-0 z-10 flex flex-col items-center justify-center border-b border-l border-border bg-card/95 py-2 backdrop-blur"
                data-today={isToday}
              >
                <span
                  className={cn("text-[11px]", isToday ? "text-primary" : "text-muted-foreground")}
                >
                  {new Intl.DateTimeFormat("zh-TW", { weekday: "short" }).format(day)}
                </span>
                <strong
                  className={cn(
                    "mt-0.5 grid h-7 min-w-7 place-items-center rounded-full px-1.5 text-sm tabular-nums",
                    isToday && "bg-primary text-primary-foreground",
                  )}
                >
                  {day.getMonth() + 1}/{day.getDate()}
                </strong>
              </div>
            );
          })}
          <div className="sticky left-0 z-10 border-r border-border bg-card">
            {Array.from({ length: 24 }, (_, hour) => (
              <span
                key={hour}
                className="block pr-2 text-right font-mono text-[10.5px] text-muted-foreground"
                style={{ height: slotHeight * 2 }}
              >
                <span className="relative -top-1.5">
                  {hour === 0 ? "" : `${String(hour).padStart(2, "0")}:00`}
                </span>
              </span>
            ))}
          </div>
          {days.map((day) => {
            const next = shiftDay(day, 1);
            const span = next.getTime() - day.getTime();
            const intervals = Math.round(span / 1_800_000);
            const events = !recipientId
              ? calendar.events.filter(
                  (event) => new Date(event.startsAt) < next && new Date(event.endsAt) > day,
                )
              : [];
            const showNow = localInput(day).slice(0, 10) === nowKey;
            return (
              <div
                key={day.toISOString()}
                className="relative border-l border-border"
                style={{ height: slotHeight * 48 }}
              >
                {Array.from({ length: intervals }, (_, index) => {
                  const slotStart = new Date(day.getTime() + index * 1_800_000);
                  const slotEnd = new Date(slotStart.getTime() + 1_800_000);
                  const available = free
                    .map((range) => ({
                      startsAt: new Date(Math.max(range.startsAt.getTime(), slotStart.getTime())),
                      endsAt: new Date(Math.min(range.endsAt.getTime(), slotEnd.getTime())),
                    }))
                    .find((range) => range.endsAt.getTime() - range.startsAt.getTime() >= 900_000);
                  const occupied = (recipient?.busy ?? calendar.events).some(
                    (event) =>
                      new Date(event.startsAt) < slotEnd && new Date(event.endsAt) > slotStart,
                  );
                  return (
                    <button
                      type="button"
                      key={slotStart.toISOString()}
                      style={{ height: `${100 / intervals}%` }}
                      disabled={!available || busy}
                      data-open={Boolean(available)}
                      aria-label={`${formatDate(available?.startsAt ?? slotStart)}，${available ? (recipient ? `預約 ${recipient.displayName}` : "新增私人行程") : occupied ? "忙碌" : "不可選"}`}
                      onClick={() => {
                        if (available)
                          state.openForm(
                            recipient ? "booking" : "personal",
                            available.startsAt,
                            available.endsAt,
                          );
                      }}
                      className={cn(
                        "group/slot relative block w-full text-left text-[10.5px] outline-none",
                        index % 2 === 1
                          ? "border-b border-border"
                          : "border-b border-dashed border-border/60",
                        available
                          ? "cursor-pointer hover:bg-success-soft focus-visible:bg-success-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                          : "cursor-not-allowed bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--border)_55%,transparent)_0_2px,transparent_2px_7px)]",
                        available && recipient && "bg-success-soft/50",
                      )}
                    >
                      <span
                        className={cn(
                          "pointer-events-none absolute inset-x-1.5 top-0.5 truncate",
                          intervals !== 48
                            ? "text-muted-foreground"
                            : "hidden group-hover/slot:block group-focus-visible/slot:block",
                          available ? "text-success" : "text-muted-foreground",
                          occupied && "block",
                        )}
                      >
                        {intervals !== 48 ? `${timeLabel(slotStart)} ` : ""}
                        {occupied
                          ? "忙碌"
                          : available && intervals === 48
                            ? `＋ ${timeLabel(available.startsAt)}`
                            : ""}
                      </span>
                    </button>
                  );
                })}
                {events.map((event) => {
                  const from = Math.max(new Date(event.startsAt).getTime(), day.getTime());
                  const to = Math.min(new Date(event.endsAt).getTime(), next.getTime());
                  const booking = Boolean(event.bookingId);
                  return (
                    <button
                      type="button"
                      key={event.id}
                      style={{
                        top: `${((from - day.getTime()) / span) * 100}%`,
                        height: `${((to - from) / span) * 100}%`,
                      }}
                      onClick={() => {
                        state.setMessage("");
                        state.setEditor(event);
                      }}
                      aria-label={`${event.purpose ?? event.title ?? "私人行程"}，${formatDate(event.startsAt)}，查看詳情`}
                      className={cn(
                        "absolute inset-x-1 z-[5] min-h-6 overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 text-left text-[11.5px] leading-tight shadow-soft transition-transform hover:z-10 hover:scale-[1.02] motion-reduce:hover:scale-100",
                        booking
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-primary/60 bg-accent text-accent-foreground",
                      )}
                    >
                      <strong className="block truncate font-medium">
                        {event.purpose ?? event.title ?? "私人行程"}
                      </strong>
                      <span className="block truncate opacity-80 tabular-nums">
                        {timeLabel(new Date(event.startsAt))}–{timeLabel(new Date(event.endsAt))}
                      </span>
                    </button>
                  );
                })}
                {showNow && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-[6] h-px bg-destructive"
                    style={{ top: `${((now.getTime() - day.getTime()) / span) * 100}%` }}
                  >
                    <span className="absolute -top-[3px] -left-1 size-[7px] rounded-full bg-destructive" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ListCard({
  children,
  className,
  motionProps,
}: {
  children: ReactNode;
  className?: string;
  motionProps: ReturnType<typeof listMotion>;
}) {
  return (
    <motion.li
      {...motionProps}
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-soft sm:flex-row sm:items-center",
        className,
      )}
    >
      {children}
    </motion.li>
  );
}

function listMotion(index: number, reduced: boolean) {
  return {
    initial: reduced ? false : ({ opacity: 0, y: 6 } as const),
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.2, delay: reduced ? 0 : Math.min(index, 8) * 0.03 },
  };
}

function BookingLists({ state }: { state: WorkspaceCalendarState }) {
  const { calendar, tab, busy, actions } = state;
  const reduced = useReducedMotion();
  if (!calendar) return null;

  if (tab === "incoming" || tab === "outgoing") {
    const bookings = tab === "incoming" ? calendar.incoming : calendar.outgoing;
    if (!bookings.length)
      return (
        <EmptyState
          icon={tab === "incoming" ? <Inbox /> : <Send />}
          title={tab === "incoming" ? "目前沒有待回覆的預約" : "目前沒有等待回覆的請求"}
          description={
            tab === "incoming"
              ? "有人預約你時會出現在這裡。"
              : "從左側選擇成員，即可預約對方的時間。"
          }
        />
      );
    return (
      <ul className="grid gap-3" aria-label={tab === "incoming" ? "收到的預約" : "我送出的預約"}>
        {bookings.map((booking, index) => (
          <ListCard key={booking.id} motionProps={listMotion(index, Boolean(reduced))}>
            <div className="min-w-0 flex-1">
              <strong className="block font-medium text-pretty">{booking.purpose}</strong>
              <p className="mt-1 text-[13px] text-muted-foreground">
                {"from" in booking ? `來自 ${booking.from}` : `等待 ${booking.to} 回覆`}
                {booking.location ? ` · ${booking.location}` : ""}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-[13px] tabular-nums">
                <CalendarClock className="size-3.5 text-muted-foreground" />
                {formatDate(booking.startsAt)} — {formatDate(booking.endsAt)}
              </p>
              <small className="mt-1 block text-xs text-warning">
                回覆期限：{formatDate(booking.expiresAt)}
              </small>
            </div>
            <div className="flex gap-2 sm:shrink-0">
              {tab === "incoming" ? (
                <>
                  <Button
                    variant="outline"
                    className="flex-1 sm:flex-none"
                    disabled={busy}
                    onClick={() => void actions.decline(booking.id)}
                  >
                    <X />
                    婉拒
                  </Button>
                  <Button
                    className="flex-1 sm:flex-none"
                    disabled={busy}
                    onClick={() => void actions.accept(booking.id)}
                  >
                    <Check />
                    接受
                  </Button>
                </>
              ) : (
                <Button
                  variant="outline"
                  className="w-full sm:w-auto"
                  disabled={busy}
                  onClick={() => void actions.withdraw(booking.id)}
                >
                  撤回請求
                </Button>
              )}
            </div>
          </ListCard>
        ))}
      </ul>
    );
  }

  if (tab === "history")
    return (
      <section>
        <p className="mb-3 text-[13px] text-muted-foreground">最近 20 筆已完成或終止的預約。</p>
        {calendar.history.length === 0 ? (
          <EmptyState icon={<CalendarClock />} title="尚無預約紀錄" />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-soft">
            {calendar.history.map((booking) => (
              <li key={booking.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <strong className="block truncate text-sm font-medium">{booking.purpose}</strong>
                  <p className="truncate text-xs text-muted-foreground">
                    與 {booking.otherMember} · {formatDate(booking.startsAt)}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                  {statusNames[booking.status] ?? booking.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    );

  return calendar.notifications.length === 0 ? (
    <EmptyState icon={<Mail />} title="尚無預約動態" />
  ) : (
    <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-soft">
      {calendar.notifications.map((notification) => (
        <li key={notification.id} className="flex items-center gap-3 px-4 py-3">
          <span className="size-2 shrink-0 rounded-full bg-primary/60" aria-hidden />
          <div className="min-w-0 flex-1">
            <strong className="block text-sm font-medium">
              {statusNames[notification.kind] ?? notification.kind}
            </strong>
            <p className="text-xs text-muted-foreground">{formatDate(notification.createdAt)}</p>
          </div>
          <small className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
            {notification.delivery === "sent" ? (
              <>
                <Mail className="size-3.5" />
                Email 已送出
              </>
            ) : (
              <>
                <MailX className="size-3.5" />
                Email 尚未寄送
              </>
            )}
          </small>
        </li>
      ))}
    </ol>
  );
}

function EditorDialog({ state }: { state: WorkspaceCalendarState }) {
  const { editor, busy, recipient, calendar, message, loading, timeZone } = state;
  const title =
    editor === "booking"
      ? `預約 ${recipient?.displayName ?? "成員"}`
      : editor === "personal"
        ? "新增私人行程"
        : editor === "availability"
          ? "我的可約設定"
          : "行程詳情";
  return (
    <Dialog
      open={editor !== null}
      onOpenChange={(open) => {
        if (!open && !busy) state.setEditor(null);
      }}
    >
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => busy && event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle id="calendar-editor-title">{title}</DialogTitle>
          <DialogDescription>
            {editor === "booking"
              ? "送出後需對方確認；確認前不會出現在雙方行事曆。"
              : editor === "availability"
                ? "未設定時預設可約。新增後，僅在尚未結束的限定時段內接受預約；全部移除或到期後恢復預設。忙碌行程仍會扣除。"
                : editor === "personal"
                  ? "其他成員只會看到忙碌時間，標題僅自己可見。"
                  : "檢視或取消此行程。"}
          </DialogDescription>
        </DialogHeader>
        {message && <Notice tone="error">{message}</Notice>}
        {typeof editor === "string" ? (
          <>
            {editor === "availability" && (calendar?.availability.length ?? 0) > 0 && (
              <ul className="grid gap-2">
                {calendar?.availability.map((range) => (
                  <li
                    key={range.id}
                    className="flex items-center gap-3 rounded-lg border border-border px-3 py-2 text-[13px]"
                  >
                    <span className="min-w-0 flex-1 tabular-nums">
                      {formatDate(range.startsAt)} — {formatDate(range.endsAt)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="移除限定時段"
                      className="text-muted-foreground hover:text-destructive"
                      disabled={busy}
                      onClick={() => void state.actions.removeAvailability(range.id)}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={state.submit} key={editor} className="grid gap-4">
              <fieldset disabled={busy} className="grid gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="calendar-start">開始</Label>
                    <Input
                      id="calendar-start"
                      type="datetime-local"
                      required
                      value={state.start}
                      onChange={(event) => state.setStart(event.target.value)}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="calendar-end">結束</Label>
                    <Input
                      id="calendar-end"
                      type="datetime-local"
                      required
                      min={state.start}
                      max={
                        state.start &&
                        editor === "booking" &&
                        Number.isFinite(new Date(state.start).getTime())
                          ? localInput(new Date(new Date(state.start).getTime() + 3_600_000))
                          : undefined
                      }
                      value={state.end}
                      onChange={(event) => state.setEnd(event.target.value)}
                    />
                  </div>
                </div>
                {editor !== "availability" && (
                  <div className="grid gap-1.5">
                    <Label htmlFor="calendar-purpose">
                      {editor === "booking" ? "目的" : "標題"}
                    </Label>
                    <Input id="calendar-purpose" name="purpose" required maxLength={200} />
                  </div>
                )}
                {editor === "booking" && (
                  <div className="grid gap-1.5">
                    <Label htmlFor="calendar-location">
                      地點或線上會議連結{" "}
                      <span className="font-normal text-muted-foreground">（選填）</span>
                    </Label>
                    <Input id="calendar-location" name="location" maxLength={300} />
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  {timeZone} ·{" "}
                  {editor === "booking"
                    ? "至少一小時後，最遠 90 天，單次最多一小時。"
                    : editor === "availability"
                      ? "至少一小時後，最遠 90 天，單段最多 12 小時。"
                      : "僅自己可見標題，單次最多 24 小時。"}
                </p>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => state.setEditor(null)}>
                    取消
                  </Button>
                  <Button type="submit" disabled={loading || (editor === "booking" && !recipient)}>
                    {busy && <Loader2 className="animate-spin" />}
                    {busy
                      ? "處理中…"
                      : editor === "booking"
                        ? "送出預約請求"
                        : editor === "availability"
                          ? "新增限定時段"
                          : "加入我的行事曆"}
                  </Button>
                </DialogFooter>
              </fieldset>
            </form>
          </>
        ) : (
          editor && (
            <div className="grid gap-4">
              <div className="rounded-lg bg-muted/60 p-4">
                <h3 className="font-medium text-pretty">
                  {editor.purpose ?? editor.title ?? "私人行程"}
                </h3>
                <p className="mt-1.5 flex items-center gap-1.5 text-[13px] tabular-nums">
                  <CalendarClock className="size-3.5 text-muted-foreground" />
                  {formatDate(editor.startsAt)} — {formatDate(editor.endsAt)}
                </p>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  {editor.otherMember ? `與 ${editor.otherMember}` : "標題僅自己可見"}
                  {editor.location ? ` · ${editor.location}` : ""}
                </p>
              </div>
              <DialogFooter className="gap-2">
                {editor.bookingId && (
                  <Button variant="outline" asChild>
                    <a href={`/booking-ics/${encodeURIComponent(editor.bookingId)}`}>
                      <Download />
                      下載 ICS
                    </a>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => void state.actions.cancelEvent(editor)}
                >
                  {busy && <Loader2 className="animate-spin" />}
                  取消{editor.bookingId ? "預約" : "私人行程"}
                </Button>
              </DialogFooter>
            </div>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}
