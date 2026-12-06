import {
  BellRing,
  CalendarClock,
  CalendarSync,
  Camera,
  Check,
  Compass,
  Copy,
  Link2,
  PenLine,
  Signpost,
  Smartphone,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useId, useState, type ReactNode } from "react";
import { Button } from "@ncku-hsulab/ui/button";
import { cn } from "@/lib/utils";
import {
  deniedGuide,
  inAppGuide,
  inAppName,
  inAppTitle,
  installGuide,
  type DeviceContext,
} from "@/features/device-setup/lib/device-setup";
import { GuideSteps } from "@/features/device-setup/components/guide-steps";
import type { EnableResult } from "@/features/device-setup/hooks/use-device-setup";
import { PhotoEditor } from "@/features/members/components/photo-editor";
import {
  getCalendarFeedFn,
  rotateCalendarFeedFn,
} from "@/features/booking/server/notification.functions";
import { useAvailableTours } from "@/features/tour/components/tour-provider";
import type { TourId } from "@/features/tour/lib/model";
import type { SetupItem } from "@/features/getting-started/lib/plan";
import type { SetupState } from "@/features/getting-started/hooks/use-setup-state";
import { useFlash } from "@/features/getting-started/hooks/use-flash";

const ease = [0.22, 1, 0.36, 1] as const;
const actionClass = "h-9 shrink-0 rounded-full px-4 text-[14px] font-semibold";

/**
 * One row: icon · title · one line of why · one action, or a check once done. The action
 * either runs (a permission prompt, the browser's install sheet) or opens the row into a few
 * steps underneath. Done: the action fades out, the check scales in and the line becomes the
 * done line; only transform and opacity move, and reduced motion swaps straight to the end.
 */
function Row({
  icon: Icon,
  title,
  reason,
  doneText,
  done,
  action,
  children,
}: {
  icon: LucideIcon;
  title: string;
  reason: ReactNode;
  doneText?: string;
  done: boolean;
  action?: ReactNode;
  /** The steps the action opened, under the row. */
  children?: ReactNode;
}) {
  const reduced = useReducedMotion();
  const line = done && doneText ? doneText : reason;
  const fade = reduced ? { duration: 0 } : { duration: 0.2, ease };
  return (
    <li className="pl-4">
      <div className="flex min-h-16 items-center gap-3 py-3 pr-4 [li+li_&]:border-t [li+li_&]:border-border/80">
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-muted text-foreground"
        >
          <Icon className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-medium">{title}</p>
          <AnimatePresence mode="wait" initial={false}>
            <m.p
              key={done ? "done" : "todo"}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={fade}
              className={cn(
                "text-[13px] text-pretty",
                done ? "text-success" : "text-muted-foreground",
              )}
            >
              {line}
            </m.p>
          </AnimatePresence>
        </div>
        <AnimatePresence mode="popLayout" initial={false}>
          {done ? (
            <m.span
              key="done"
              initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={
                reduced ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 28 }
              }
              className="grid size-7 shrink-0 place-items-center rounded-full bg-success text-white"
            >
              <Check className="size-4" strokeWidth={3} aria-hidden />
              <span className="sr-only">已完成</span>
            </m.span>
          ) : action ? (
            <m.span
              key="action"
              initial={false}
              exit={{ opacity: 0 }}
              transition={fade}
              className="shrink-0"
            >
              {action}
            </m.span>
          ) : null}
        </AnimatePresence>
      </div>
      {!done && children && (
        <m.div
          initial={reduced ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={fade}
          className="pr-4 pb-5 sm:pl-12"
        >
          {children}
        </m.div>
      )}
    </li>
  );
}

/** A quiet button that opens a row's steps; says 收合 while they are open. */
function Toggle({
  open,
  label,
  controls,
  onToggle,
}: {
  open: boolean;
  label: string;
  controls: string;
  onToggle: () => void;
}) {
  return (
    <Button
      variant="secondary"
      className={actionClass}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
    >
      {open ? "收合" : label}
    </Button>
  );
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Older in-app browsers: copy through a selected field.
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    document.execCommand("copy");
    field.remove();
  }
}

const browserFor = (context: DeviceContext) => (context.platform === "ios" ? "Safari" : "Chrome");

/** The rows of one group, in the plan's order. */
export function SetupRows({
  items,
  setup,
  memberId,
  onLeave,
}: {
  items: SetupItem[];
  setup: SetupState;
  memberId: string;
  onLeave: (to: string) => void;
}) {
  const context = setup.device.context;
  if (!context) return null;
  return items.map((item) => {
    const blockedReason =
      item.blocked === "in-app"
        ? `先用 ${browserFor(context)} 開啟`
        : item.blocked === "install-first"
          ? "從主畫面的 App 開啟後才能開啟。"
          : null;
    switch (item.id) {
      case "photo":
        return <PhotoRow key={item.id} done={item.done} setup={setup} memberId={memberId} />;
      case "bio":
        return (
          <Row
            key={item.id}
            icon={PenLine}
            title="介紹"
            reason="寫幾句研究方向，放在你的公開頁。"
            doneText="已寫好介紹"
            done={item.done}
            action={
              <Button
                variant="secondary"
                className={actionClass}
                onClick={() => onLeave("/workspace/profile?section=bio")}
              >
                撰寫
              </Button>
            }
          />
        );
      case "in-app":
        return <InAppRow key={item.id} context={context} />;
      case "install":
        return (
          <InstallRow key={item.id} done={item.done} setup={setup} blockedReason={blockedReason} />
        );
      case "notify":
        return (
          <NotifyRow key={item.id} done={item.done} setup={setup} blockedReason={blockedReason} />
        );
      case "calendar":
        return <CalendarRow key={item.id} done={item.done} setup={setup} />;
    }
  });
}

function PhotoRow({
  done,
  setup,
  memberId,
}: {
  done: boolean;
  setup: SetupState;
  memberId: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <Row
      icon={Camera}
      title="大頭貼"
      reason="成員名錄與作者欄會顯示這張照片。"
      doneText="已上傳大頭貼"
      done={done}
      action={<Toggle open={open} label="上傳" controls={id} onToggle={() => setOpen(!open)} />}
    >
      {open && (
        <div id={id}>
          <PhotoEditor
            compact
            only="avatar"
            memberId={memberId}
            avatarUpdatedAt={null}
            portraitUpdatedAt={null}
            onUploaded={() => void setup.refreshFacts()}
          />
        </div>
      )}
    </Row>
  );
}

function InAppRow({ context }: { context: DeviceContext }) {
  const [copied, flash] = useFlash();
  const [open, setOpen] = useState(false);
  return (
    <Row
      icon={Compass}
      title={inAppTitle(context)}
      reason={`${context.inApp ? inAppName(context.inApp) : "這個 App"} 內建的瀏覽器無法安裝或收通知。`}
      done={false}
      action={
        <Button
          variant="secondary"
          className={actionClass}
          onClick={() => {
            void copyText(window.location.href).then(flash);
            setOpen(true);
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? "已複製" : "複製連結"}
        </Button>
      }
    >
      {open && <GuideSteps steps={inAppGuide(context)} />}
      <p aria-live="polite" className="sr-only">
        {copied ? "已複製連結" : ""}
      </p>
    </Row>
  );
}

const installReasons = {
  ios: "通知只能從主畫面的 App 收到。",
  android: "之後從主畫面開啟。",
  desktop: "之後可從 Dock 或工作列開啟。",
} as const;

function InstallRow({
  done,
  setup,
  blockedReason,
}: {
  done: boolean;
  setup: SetupState;
  blockedReason: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const { device, remember } = setup;
  const context = device.context!;
  const method = device.install ?? "unavailable";
  const guide = installGuide(method, context);

  const action = blockedReason ? undefined : method === "prompt" ? (
    <Button
      className={actionClass}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await device.promptInstall().catch(() => false);
        setBusy(false);
      }}
    >
      安裝
    </Button>
  ) : guide.length ? (
    <Toggle open={open} label="怎麼加入" controls={id} onToggle={() => setOpen(!open)} />
  ) : undefined;

  return (
    <Row
      icon={Smartphone}
      title="加入主畫面"
      reason={blockedReason ?? installReasons[context.platform]}
      doneText="已加入主畫面"
      done={done}
      action={action}
    >
      {open && (
        <div id={id} className="grid gap-5">
          <GuideSteps steps={guide} />
          <Button
            variant="secondary"
            className="h-10 justify-self-start rounded-full px-5"
            onClick={() => remember({ installed: true })}
          >
            已加入
          </Button>
        </div>
      )}
    </Row>
  );
}

const enableLines: Partial<Record<EnableResult, string>> = {
  dismissed: "沒有取得通知權限。",
  failed: "無法開啟，請稍後再試。",
};

function NotifyRow({
  done,
  setup,
  blockedReason,
}: {
  done: boolean;
  setup: SetupState;
  blockedReason: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<EnableResult | null>(null);
  const id = useId();
  const { device } = setup;
  const denied = device.notify === "denied";

  const reason =
    blockedReason ??
    (denied
      ? "通知已被封鎖"
      : (result && enableLines[result]) || "預約邀請與變更會即時通知這台裝置。");
  const action = blockedReason ? undefined : denied ? (
    <Toggle open={open} label="怎麼重新允許" controls={id} onToggle={() => setOpen(!open)} />
  ) : (
    <Button
      className={actionClass}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        setResult(await device.enableNotifications());
        setBusy(false);
      }}
    >
      {busy ? "開啟中…" : "開啟"}
    </Button>
  );

  return (
    <Row
      icon={BellRing}
      title="開啟通知"
      reason={reason}
      doneText={result === "sent" ? "已開啟，送出一則測試通知" : "已開啟"}
      done={done}
      action={action}
    >
      {denied && open && (
        <div id={id}>
          <GuideSteps steps={deniedGuide(device.context!, device.standalone)} />
        </div>
      )}
    </Row>
  );
}

type Feed = { path: string } | "loading" | "failed";

const linkRow =
  "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[14px] transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

function CalendarRow({ done, setup }: { done: boolean; setup: SetupState }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [copied, flash] = useFlash();
  const id = useId();
  const added = () => setup.remember({ calendarAdded: true });

  /** The link: the existing one when it can be shown, else a new one (none was in use). */
  const load = async () => {
    setFeed("loading");
    try {
      const current = await getCalendarFeedFn();
      if (current?.path) return setFeed({ path: current.path });
      const created = await rotateCalendarFeedFn();
      setFeed(created.ok ? { path: created.path } : "failed");
    } catch {
      setFeed("failed");
    }
  };

  const https = typeof feed === "object" && feed ? `${window.location.origin}${feed.path}` : "";
  const webcal = https.replace(/^https?:/, "webcal:");
  return (
    <Row
      icon={CalendarSync}
      title="訂閱行事曆"
      reason={
        feed === "failed" ? "暫時無法建立連結，請稍後再試。" : "已確認的行程同步到你的行事曆 App。"
      }
      doneText="已訂閱行事曆"
      done={done}
      action={
        feed === null || feed === "failed" ? (
          <Button
            variant="secondary"
            className={actionClass}
            aria-controls={id}
            onClick={() => void load()}
          >
            訂閱
          </Button>
        ) : (
          <Button
            variant="secondary"
            className={actionClass}
            aria-expanded
            aria-controls={id}
            onClick={() => setFeed(null)}
          >
            收合
          </Button>
        )
      }
    >
      {feed === "loading" ? (
        <div id={id} className="h-36 animate-pulse rounded-2xl bg-muted/60" aria-hidden />
      ) : typeof feed === "object" && feed ? (
        <div id={id} className="-mx-3 grid">
          <a href={webcal} className={linkRow} onClick={added}>
            <Smartphone className="size-4 text-muted-foreground" aria-hidden />
            iPhone／Mac 行事曆
          </a>
          <a
            href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={linkRow}
            onClick={added}
          >
            <CalendarClock className="size-4 text-muted-foreground" aria-hidden />
            Google 日曆
          </a>
          <button
            type="button"
            className={linkRow}
            onClick={() => {
              void copyText(https).then(() => {
                flash();
                added();
              });
            }}
          >
            <Link2 className="size-4 text-muted-foreground" aria-hidden />
            <span className="flex-1">{copied ? "已複製" : "複製連結（Outlook 等）"}</span>
          </button>
          <p aria-live="polite" className="sr-only">
            {copied ? "已複製訂閱連結" : ""}
          </p>
        </div>
      ) : null}
    </Row>
  );
}

/** The last group: 看看怎麼用 opens into the tours this person can take. */
export function TourRows({ onTour }: { onTour: (id: TourId) => void }) {
  const tours = useAvailableTours();
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!tours.length) return null;
  return (
    <Row
      icon={Signpost}
      title="看看怎麼用"
      reason="一步步帶你做一次"
      done={false}
      action={<Toggle open={open} label="展開" controls={id} onToggle={() => setOpen(!open)} />}
    >
      {open && (
        <ul id={id} className="-mx-3 grid">
          {tours.map((tour) => (
            <li key={tour.id} className="flex min-h-12 items-center gap-3 px-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[14px]">{tour.title}</span>
                {tour.minutes && (
                  <span className="block text-[12px] text-muted-foreground">
                    約 {tour.minutes} 分鐘
                  </span>
                )}
              </span>
              <Button
                variant="ghost"
                className="h-9 shrink-0 rounded-full px-3 text-[14px] text-primary"
                onClick={() => onTour(tour.id)}
              >
                帶我做一次
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Row>
  );
}
