import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  History,
  Info,
  Inbox,
  Send,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMediaQuery } from "@/hooks/use-media-query";
import { ErrorState, Notice } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
import { useWorkspaceCalendar } from "@/features/booking/hooks/use-calendar";
import { EditorDialog } from "./editor-dialog";
import { BookingLists } from "./booking-lists";
import { TimeGrid } from "./time-grid";
import { CalendarToolbar } from "./calendar-toolbar";
import { PeoplePanel } from "./people-panel";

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
                    ["history", "紀錄與動態", History, calendar.unreadCount],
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
                        { value: "activity", label: `通知動態 · ${calendar.unreadCount} 未讀` },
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
