import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Notice } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
import {
  localInput,
  shiftDay,
  type WorkspaceCalendarState,
} from "@/features/booking/hooks/use-calendar";

export function CalendarToolbar({ state }: { state: WorkspaceCalendarState }) {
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
