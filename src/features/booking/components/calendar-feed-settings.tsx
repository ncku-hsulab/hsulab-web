import { CalendarClock, Link2, RefreshCw, Smartphone, Unlink } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ActionRow, CopyRow, NavigationRow, Row, RowButton } from "@ncku-hsulab/ui/list";
import { PageState } from "@ncku-hsulab/ui/loading";
import { ListSkeleton } from "@ncku-hsulab/ui/skeleton";
import { StatusText } from "@ncku-hsulab/ui/status-text";
import {
  getCalendarFeedFn,
  revokeCalendarFeedFn,
  rotateCalendarFeedFn,
} from "@/features/booking/server/notification.functions";
import { messages } from "@/features/booking/hooks/use-calendar";
import { useConfirm } from "@/features/workspace/components/confirm";
import { DocLink } from "@/features/docs/doc-link";
import { Group } from "./form-rows";
import { SyncTiming } from "./sync-timing";

type Feed = Awaited<ReturnType<typeof getCalendarFeedFn>>;

const privacy = "訂閱連結等同密碼：拿到的人都能看到你已確認的行程，請勿公開分享。";

/**
 * The private ICS subscription link: create it, add it to a calendar app or copy it; then,
 * as secondary actions behind a confirmation, regenerate (the old link stops at once) or
 * revoke it.
 */
export function CalendarFeedSettings() {
  const confirm = useConfirm();
  const [feed, setFeed] = useState<Feed | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [acting, setActing] = useState<"rotate" | "revoke" | null>(null);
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
    if (acting) return;
    setActing("rotate");
    const result = await rotateCalendarFeedFn().catch(() => ({ ok: false as const }));
    setActing(null);
    if (result.ok) {
      toast.success(success);
      await load();
    } else toast.error(messages.UNAVAILABLE);
  };
  const regenerate = async () => {
    if (acting) return;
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
    if (acting) return;
    if (
      !(await confirm("已訂閱的行事曆之後抓不到新變更；已顯示的行程要在那邊移除訂閱才會消失。", {
        title: "停止訂閱？",
        confirmLabel: "停止",
        destructive: true,
      }))
    )
      return;
    setActing("revoke");
    const result = await revokeCalendarFeedFn().catch(() => ({
      ok: false as const,
      error: "UNAVAILABLE",
    }));
    setActing(null);
    if (result.ok) {
      toast.success("已停止訂閱");
      await load();
    } else toast.error(messages[result.error] ?? messages.UNAVAILABLE);
  };

  const info = (
    <span className="grid gap-2">
      <span>外部行事曆會定期抓取你已確認的行程；待回覆的邀請不會出現。</span>
      <span>{privacy}</span>
      <span>為了安全，建立後的連結只顯示一次；之後要再加入行事曆，請重新產生。</span>
      <SyncTiming />
      <DocLink topic="booking" section="ics" variant="info" />
    </span>
  );

  const skeleton = (
    <div data-tour="settings-feed">
      <ListSkeleton variant="navigation" caption="行事曆訂閱" rows={2} />
    </div>
  );
  if (feed === undefined)
    return (
      <PageState
        status={failed ? "error" : "loading"}
        skeleton={skeleton}
        message="暫時讀不到訂閱連結。"
        onRetry={() => void load()}
      />
    );

  // The same PageState as while loading: a placeholder that did show stays its minimum.
  return (
    <PageState status="ready" skeleton={skeleton}>
      <Group
        title="行事曆訂閱"
        hint={info}
        tour="settings-feed"
        footer={
          feed?.path
            ? feed.lastReadAt
              ? `最近一次抓取：${new Date(feed.lastReadAt).toLocaleString("zh-TW")}`
              : "還沒有外部行事曆來抓取過。"
            : undefined
        }
      >
        {feed === null ? (
          <Row
            icon={Link2}
            label="訂閱連結"
            detail="同步到 iPhone、Mac、Google 或 Outlook 行事曆"
            trailing={
              <RowButton busy={acting === "rotate"} onClick={() => void rotate("已建立訂閱連結")}>
                建立
              </RowButton>
            }
          />
        ) : feed.path ? (
          <FeedLinks path={feed.path} />
        ) : (
          <Row
            icon={Link2}
            label="訂閱連結"
            detail={<StatusText label="無法再次顯示" tone="warn" />}
            trailing={
              <RowButton busy={acting === "rotate"} onClick={() => void rotate("已產生新連結")}>
                重新產生
              </RowButton>
            }
          />
        )}
      </Group>
      {feed && (
        <Group title="管理連結">
          {feed.path && (
            <ActionRow
              icon={RefreshCw}
              label="重新產生連結"
              detail="連結外流時使用；舊連結會立刻失效"
              busy={acting === "rotate"}
              onClick={() => void regenerate()}
            />
          )}
          <ActionRow
            icon={Unlink}
            label="停止訂閱"
            destructive
            busy={acting === "revoke"}
            onClick={() => void revoke()}
          />
        </Group>
      )}
    </PageState>
  );
}

/** The link, three ways: the Apple calendar (webcal), Google, or copied for any other app. */
function FeedLinks({ path }: { path: string }) {
  const https = `${window.location.origin}${path}`;
  const webcal = https.replace(/^https?:/, "webcal:");
  return (
    <>
      <NavigationRow icon={Smartphone} title="iPhone／Mac 行事曆" href={webcal} external />
      <NavigationRow
        icon={CalendarClock}
        title="Google 日曆"
        href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`}
        external
      />
      <CopyRow icon={Link2} label="其他行事曆" value={https} mono detail="Outlook 等" />
    </>
  );
}
