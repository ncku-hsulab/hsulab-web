import { Trash2 } from "lucide-react";
import { Button } from "@ncku-hsulab/ui/button";
import { alertLabel, rangeLabel, recurrenceLabel } from "@/features/booking/lib/calendar-view";
import { deleteEventFn } from "@/features/booking/server/booking.functions";
import type { ActionResult, CalendarEvent } from "@/features/booking/hooks/use-calendar";
import { DeletionWizard, type DeletionPlan } from "@/features/workspace/components/deletion-wizard";

/** What deleting a personal event (one occurrence, or the whole event) takes with it. */
export function eventDeletionPlan(event: CalendarEvent, scope: "occurrence" | "all"): DeletionPlan {
  const title = event.title || "（無標題）";
  const when = rangeLabel(event.startsAt, event.endsAt, event.allDay);
  const alerts = event.alerts.map((minutes) => alertLabel(minutes, event.allDay)).join("、");
  // Their refresh is not instant: Google can take up to about a day.
  const feed = "訂閱這個行事曆的 iPhone、Mac 或 Google 日曆會在它們下次更新時移除（可能要幾小時）";
  if (scope === "occurrence")
    return {
      title: `${title}（${when}）`,
      version: 0,
      level: "confirm",
      removed: [`${when}這一次`, ...(alerts ? [`這一次的提醒（${alerts}）`] : [])],
      changed: [feed],
      kept: [`系列的其他次數（${recurrenceLabel(event.recurrence)}）`],
    };
  return {
    title,
    version: 0,
    // A whole repeating series is many events at once; a single event is just itself.
    level: event.recurrence ? "hold" : "confirm",
    removed: [
      event.recurrence ? `整個重複系列（${recurrenceLabel(event.recurrence)}）` : `行程（${when}）`,
      ...(alerts ? [`尚未發出的提醒（${alerts}）`] : []),
      ...(event.location || event.url || event.notes ? ["地點、連結與備註"] : []),
    ],
    changed: [feed, ...(event.showAs === "BUSY" ? ["這段時間不再顯示為忙碌，別人可以約你"] : [])],
    kept: [],
  };
}

/** Delete with the shared flow: one confirmation, or review and hold for a series. */
export function EventDeletion({
  event,
  scope,
  label,
  run,
  onDeleted,
  className,
}: {
  event: CalendarEvent;
  scope: "occurrence" | "all";
  label: string;
  /** Styles the trigger, e.g. as a row in a destructive action group. */
  className?: string;
  run: (action: () => Promise<ActionResult>, success: string) => Promise<boolean>;
  onDeleted: () => void;
}) {
  return (
    <DeletionWizard
      load={async () => ({ ok: true, plan: eventDeletionPlan(event, scope) })}
      execute={async () => ({
        ok: await run(
          () =>
            deleteEventFn({
              data:
                scope === "occurrence"
                  ? { eventId: event.id, occurrence: event.startsAt }
                  : { eventId: event.id },
            }),
          scope === "occurrence" ? "已刪除此活動" : "已刪除行程",
        ),
      })}
      onComplete={onDeleted}
      trigger={
        className ? (
          <button type="button" className={className}>
            {label}
          </button>
        ) : (
          <Button variant="ghost" className="text-destructive">
            <Trash2 aria-hidden />
            {label}
          </Button>
        )
      }
    />
  );
}
