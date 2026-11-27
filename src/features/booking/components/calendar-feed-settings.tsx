import { CalendarClock, Copy, RefreshCw, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  getCalendarFeedFn,
  revokeCalendarFeedFn,
  rotateCalendarFeedFn,
} from "@/features/booking/server/notification.functions";
import { messages } from "@/features/booking/hooks/use-calendar";
import { useConfirm } from "@/features/workspace/components/confirm";
import { feedStatus } from "@/features/notifications/lib/sync-status";
import { Group } from "./form-rows";
import { SyncTiming, syncDelayNote } from "./sync-timing";

type Feed = Awaited<ReturnType<typeof getCalendarFeedFn>>;

/**
 * The private ICS subscription link: create, add to a calendar app, regenerate (the old
 * link stops at once) or revoke. Moved here from the calendar's settings sheet.
 */
export function CalendarFeedSettings() {
  const confirm = useConfirm();
  const [feed, setFeed] = useState<Feed | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setFeed(await getCalendarFeedFn());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    let live = true;
    getCalendarFeedFn()
      .then((next) => live && setFeed(next))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const rotate = async (success: string) => {
    setBusy(true);
    const result = await rotateCalendarFeedFn().catch(() => ({ ok: false as const }));
    setBusy(false);
    if (result.ok) {
      toast.success(success);
      await load();
    } else toast.error(messages.UNAVAILABLE);
  };
  const status = failed ? { text: "暫時讀不到，請稍後再試", on: false } : feedStatus(feed);

  return (
    <section data-tour="settings-feed" aria-labelledby="settings-feed" className="grid gap-3">
      <div className="px-1">
        <h2 id="settings-feed" className="text-[15px] font-semibold">
          行事曆訂閱（ICS）
        </h2>
        <p
          aria-live="polite"
          className={status?.on ? "text-[13px] text-success" : "text-[13px] text-muted-foreground"}
        >
          {status?.text ?? "讀取中…"}
        </p>
      </div>
      {feed === null && (
        <Button disabled={busy} onClick={() => void rotate("已建立訂閱連結")}>
          建立我的訂閱連結
        </Button>
      )}
      {feed && !feed.path && (
        <div className="grid gap-2 rounded-2xl bg-warning-soft p-4 text-[13px]">
          <p>為了安全，這個連結無法再次顯示。重新產生後即可使用。</p>
          <Button size="sm" disabled={busy} onClick={() => void rotate("已產生新連結")}>
            重新產生
          </Button>
        </div>
      )}
      {feed?.path && <FeedLinks path={feed.path} lastReadAt={feed.lastReadAt} />}
      {feed && (
        <div className="flex flex-wrap gap-2">
          {feed.path && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={async () => {
                if (
                  await confirm("舊的連結會立刻失效，已訂閱的裝置需要重新加入。", {
                    title: "重新產生連結？",
                    confirmLabel: "重新產生",
                    destructive: true,
                  })
                )
                  await rotate("已產生新連結");
              }}
            >
              <RefreshCw />
              重新產生連結
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive"
            disabled={busy}
            onClick={async () => {
              if (
                !(await confirm(
                  "已訂閱的行事曆之後抓不到新變更；已顯示的行程要在那邊移除訂閱才會消失。",
                  { title: "停止訂閱？", confirmLabel: "停止", destructive: true },
                ))
              )
                return;
              const result = await revokeCalendarFeedFn();
              if (result.ok) {
                toast.success("已停止訂閱");
                await load();
              } else toast.error(messages[result.error] ?? messages.UNAVAILABLE);
            }}
          >
            停止訂閱
          </Button>
        </div>
      )}
      <p className="px-1 text-[12px] leading-relaxed text-muted-foreground">
        訂閱後，外部行事曆會定期抓取你已確認的行程；待回覆的邀請不會出現。訂閱連結等同密碼，拿到的人都能看到你的行程，請勿公開分享。
        {syncDelayNote}
      </p>
      <SyncTiming />
    </section>
  );
}

function FeedLinks({ path, lastReadAt }: { path: string; lastReadAt: string | null }) {
  const https = `${window.location.origin}${path}`;
  const webcal = https.replace(/^https?:/, "webcal:");
  return (
    <div className="grid gap-2">
      <Group>
        <a
          href={webcal}
          className="flex min-h-13 items-center gap-3 px-3.5 text-[14px] hover:bg-muted/70"
        >
          <Smartphone className="size-4 text-muted-foreground" aria-hidden />
          <span className="flex-1">加入 iPhone／Mac 行事曆</span>
          <span aria-hidden>›</span>
        </a>
        <a
          href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-13 items-center gap-3 px-3.5 text-[14px] hover:bg-muted/70"
        >
          <CalendarClock className="size-4 text-muted-foreground" aria-hidden />
          <span className="flex-1">加入 Google 日曆</span>
          <span aria-hidden>›</span>
        </a>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(https);
              toast.success("已複製訂閱連結");
            } catch {
              toast.error("無法複製，請長按連結手動複製");
            }
          }}
          className="flex min-h-13 w-full items-center gap-3 px-3.5 text-left text-[14px] hover:bg-muted/70"
        >
          <Copy className="size-4 text-muted-foreground" aria-hidden />
          <span className="flex-1">複製連結（Outlook 等其他行事曆）</span>
        </button>
      </Group>
      <p className="px-1 text-[12px] text-muted-foreground">
        {lastReadAt
          ? `外部行事曆最近一次來抓取：${new Date(lastReadAt).toLocaleString("zh-TW")}`
          : "還沒有外部行事曆來抓取過"}
      </p>
    </div>
  );
}
