import { CalendarClock, Copy, Link2, RefreshCw, Smartphone, Unlink } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@ncku-hsulab/ui/button";
import { cn } from "@/lib/utils";
import {
  getCalendarFeedFn,
  revokeCalendarFeedFn,
  rotateCalendarFeedFn,
} from "@/features/booking/server/notification.functions";
import { messages } from "@/features/booking/hooks/use-calendar";
import { useConfirm } from "@/features/workspace/components/confirm";
import { DocLink } from "@/features/docs/doc-link";
import { feedStatus } from "@/features/notifications/lib/sync-status";
import { Group, SettingsBlock } from "./form-rows";
import { SyncTiming } from "./sync-timing";

type Feed = Awaited<ReturnType<typeof getCalendarFeedFn>>;

const rowClass =
  "flex min-h-13 w-full items-center gap-3 px-3.5 py-2 text-left text-[14px] transition-colors hover:bg-muted/70 disabled:opacity-60";
const tileClass =
  "grid size-8 shrink-0 place-items-center rounded-lg bg-background text-foreground [&_svg]:size-4";

/**
 * The private ICS subscription link: create it, add it to a calendar app or copy it; then,
 * as secondary actions behind a confirmation, regenerate (the old link stops at once) or
 * revoke it.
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
  const regenerate = async () => {
    if (
      await confirm("舊的連結會立刻失效，已訂閱的裝置需要重新加入。", {
        title: "重新產生連結？",
        confirmLabel: "重新產生",
        destructive: true,
      })
    )
      await rotate("已產生新連結");
  };
  const revoke = async () => {
    if (
      !(await confirm("已訂閱的行事曆之後抓不到新變更；已顯示的行程要在那邊移除訂閱才會消失。", {
        title: "停止訂閱？",
        confirmLabel: "停止",
        destructive: true,
      }))
    )
      return;
    setBusy(true);
    const result = await revokeCalendarFeedFn().catch(() => ({
      ok: false as const,
      error: "UNAVAILABLE",
    }));
    setBusy(false);
    if (result.ok) {
      toast.success("已停止訂閱");
      await load();
    } else toast.error(messages[result.error] ?? messages.UNAVAILABLE);
  };
  const status = failed ? { text: "暫時讀不到，請稍後再試", on: false } : feedStatus(feed);
  const privacy = "訂閱連結等同密碼：拿到的人都能看到你已確認的行程，請勿公開分享。";

  return (
    <SettingsBlock
      title="行事曆訂閱（ICS）"
      summary={status?.text ?? "讀取中…"}
      summaryOn={status?.on}
      tour="settings-feed"
      info={
        <div className="grid gap-2">
          <p>外部行事曆會定期抓取你已確認的行程；待回覆的邀請不會出現。</p>
          <p>{privacy}</p>
          <p>為了安全，建立後的連結只顯示一次；之後要再加入行事曆，請重新產生。</p>
          <SyncTiming />
          <DocLink topic="booking" section="ics" variant="info" />
        </div>
      }
    >
      {feed === undefined ? (
        failed ? (
          <div className="px-1">
            <Button size="sm" variant="outline" onClick={() => void load()}>
              重試
            </Button>
          </div>
        ) : (
          <div className="h-28 animate-pulse rounded-2xl bg-muted/60" aria-hidden />
        )
      ) : feed === null ? (
        <Group>
          <div className="flex min-h-14 items-center gap-3 px-3.5 py-2 text-[14px]">
            <span className={tileClass}>
              <Link2 aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block">訂閱連結</span>
              <span className="block text-[12px] text-muted-foreground">
                同步到 iPhone、Mac、Google 或 Outlook 行事曆
              </span>
            </span>
            <Button size="sm" disabled={busy} onClick={() => void rotate("已建立訂閱連結")}>
              建立
            </Button>
          </div>
        </Group>
      ) : (
        <>
          {feed.path ? (
            <FeedLinks path={feed.path} lastReadAt={feed.lastReadAt} />
          ) : (
            <Group>
              <div className="flex min-h-14 items-center gap-3 px-3.5 py-2 text-[14px]">
                <span className={tileClass}>
                  <Link2 aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block">訂閱連結</span>
                  <span className="block text-[12px] text-warning">無法再次顯示</span>
                </span>
                <Button size="sm" disabled={busy} onClick={() => void rotate("已產生新連結")}>
                  重新產生
                </Button>
              </div>
            </Group>
          )}
          <Group title="管理連結">
            {feed.path && (
              <button
                type="button"
                className={rowClass}
                disabled={busy}
                onClick={() => void regenerate()}
              >
                <span className={tileClass}>
                  <RefreshCw aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block">重新產生連結</span>
                  <span className="block text-[12px] text-muted-foreground">
                    連結外流時使用；舊連結會立刻失效
                  </span>
                </span>
              </button>
            )}
            <button
              type="button"
              className={cn(rowClass, "text-destructive")}
              disabled={busy}
              onClick={() => void revoke()}
            >
              <span className={cn(tileClass, "text-destructive")}>
                <Unlink aria-hidden />
              </span>
              <span className="min-w-0 flex-1">停止訂閱</span>
            </button>
          </Group>
        </>
      )}
    </SettingsBlock>
  );
}

function FeedLinks({ path, lastReadAt }: { path: string; lastReadAt: string | null }) {
  const https = `${window.location.origin}${path}`;
  const webcal = https.replace(/^https?:/, "webcal:");
  return (
    <Group
      title="加入行事曆"
      footer={
        lastReadAt
          ? `外部行事曆最近一次來抓取：${new Date(lastReadAt).toLocaleString("zh-TW")}`
          : "還沒有外部行事曆來抓取過。"
      }
    >
      <a href={webcal} className={rowClass}>
        <span className={tileClass}>
          <Smartphone aria-hidden />
        </span>
        <span className="flex-1">iPhone／Mac 行事曆</span>
        <span aria-hidden className="text-muted-foreground">
          ›
        </span>
      </a>
      <a
        href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={rowClass}
      >
        <span className={tileClass}>
          <CalendarClock aria-hidden />
        </span>
        <span className="flex-1">Google 日曆</span>
        <span aria-hidden className="text-muted-foreground">
          ›
        </span>
      </a>
      <div className="flex min-h-13 items-center gap-3 px-3.5 py-2 text-[14px]">
        <span className={tileClass}>
          <Link2 aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block">其他行事曆（Outlook 等）</span>
          <span
            className="block truncate font-mono text-[11.5px] text-muted-foreground"
            title={https}
          >
            {https}
          </span>
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(https);
              toast.success("已複製訂閱連結");
            } catch {
              toast.error("無法複製，請長按連結手動複製");
            }
          }}
        >
          <Copy />
          複製
        </Button>
      </div>
    </Group>
  );
}
