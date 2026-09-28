import { CalendarClock, Download, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Notice } from "@/features/workspace/components/page-layout";
import {
  formatDate,
  localInput,
  type WorkspaceCalendarState,
} from "@/features/booking/hooks/use-calendar";

export function EditorDialog({ state }: { state: WorkspaceCalendarState }) {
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
