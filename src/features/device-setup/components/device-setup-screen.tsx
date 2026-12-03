import { BellRing, Check } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  canSkipInstall,
  deniedGuide,
  installGuide,
  iosPushNote,
  type SetupStep,
} from "@/features/device-setup/lib/device-setup";
import type { DeviceSetup, EnableResult } from "@/features/device-setup/hooks/use-device-setup";
import { GuideSteps } from "./guide-steps";

const stepTitles: Record<SetupStep, string> = { install: "加入主畫面", notify: "開啟通知" };

/**
 * 設定這台裝置: a full-screen focus screen over the workspace (no shell navigation). It walks
 * the steps still open on this device, one at a time: 加入主畫面, then 開啟通知. The step list
 * is fixed when the screen opens, so a finished step shows its done state instead of
 * vanishing. 稍後 (or Esc) closes it; the home card brings it back. 略過 leaves 加入主畫面 for
 * 開啟通知 when this browser can receive push without it.
 */
export function DeviceSetupScreen({
  setup,
  open,
  initialStep,
  onClose,
}: {
  setup: DeviceSetup;
  open: boolean;
  initialStep?: SetupStep;
  onClose: () => void;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Portal forceMount>
            <Flow setup={setup} initialStep={initialStep} onClose={onClose} />
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}

function Flow({
  setup,
  initialStep,
  onClose,
}: {
  setup: DeviceSetup;
  initialStep?: SetupStep;
  onClose: () => void;
}) {
  const reduced = useReducedMotion();
  // The steps this visit covers, fixed at open.
  const [steps] = useState<SetupStep[]>(() =>
    setup.pending.length ? setup.pending : ["install", "notify"],
  );
  const [index, setIndex] = useState(() =>
    Math.max(0, initialStep ? steps.indexOf(initialStep) : 0),
  );
  const [direction, setDirection] = useState<1 | -1>(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const [returnTo] = useState(() =>
    typeof document === "undefined" ? null : document.activeElement,
  );
  const step = steps[index] ?? "install";

  const go = (next: number) => {
    setDirection(next > index ? 1 : -1);
    setIndex(next);
  };
  /** 完成 on a step: the next one, or close when it was the last (or the rest waits for the app). */
  const advance = () => {
    const rest = steps.slice(index + 1).filter((next) => {
      // iOS in Safari: notifications wait for the home-screen app.
      return !(next === "notify" && setup.notify === "install-first");
    });
    if (rest.length) go(steps.indexOf(rest[0]!));
    else onClose();
  };
  /** 略過: on to 開啟通知 without counting 加入主畫面 as done (the card still offers it). */
  const skip = canSkipInstall(steps, index, setup.notify ?? "unavailable")
    ? () => go(index + 1)
    : undefined;

  return (
    <DialogPrimitive.Content
      asChild
      aria-describedby={undefined}
      // Each step's heading takes focus as it appears (StepHead).
      onOpenAutoFocus={(event) => event.preventDefault()}
      // Back to what opened it (the home card's button); opened on its own, to the page.
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        const target =
          returnTo instanceof HTMLElement && returnTo !== document.body && returnTo.isConnected
            ? returnTo
            : document.getElementById("main-content");
        target?.focus({ preventScroll: true });
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: reduced ? 1 : 0.985 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, transition: { duration: reduced ? 0.1 : 0.16 } }}
        transition={{ duration: reduced ? 0.12 : 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="fixed inset-0 z-[70] flex flex-col overflow-y-auto overscroll-contain bg-background text-foreground outline-none"
      >
        <header className="mx-auto flex w-full max-w-[34rem] items-center justify-between gap-3 px-5 pt-[max(1rem,env(safe-area-inset-top))] sm:max-w-[22rem] sm:px-0 sm:pt-8">
          <DialogPrimitive.Title className="text-[13px] font-medium text-muted-foreground">
            設定這台裝置
          </DialogPrimitive.Title>
          {steps.length > 1 && (
            <nav aria-label="步驟" className="flex items-center gap-1">
              {steps.map((entry, at) => (
                <button
                  key={entry}
                  type="button"
                  aria-current={at === index ? "step" : undefined}
                  aria-label={`第 ${at + 1} 步：${stepTitles[entry]}`}
                  onClick={() => go(at)}
                  className="group grid h-11 place-items-center px-1.5 outline-none"
                >
                  <span
                    className={cn(
                      "h-1.5 rounded-full transition-[width,background-color] duration-300 group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2 motion-reduce:transition-none",
                      at === index ? "w-6 bg-primary" : "w-1.5 bg-foreground/20",
                    )}
                  />
                </button>
              ))}
            </nav>
          )}
        </header>

        <div className="relative mx-auto flex w-full max-w-[34rem] flex-1 flex-col px-5 sm:px-6">
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.section
              key={step}
              aria-labelledby="device-setup-step"
              initial={reduced ? { opacity: 0 } : { opacity: 0, x: 24 * direction }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, x: -16 * direction }}
              transition={{ duration: reduced ? 0.1 : 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-1 flex-col sm:my-auto sm:flex-none sm:py-12"
            >
              {step === "install" ? (
                <InstallStep
                  setup={setup}
                  headingRef={heading}
                  onDone={advance}
                  onLater={onClose}
                  onSkip={skip}
                />
              ) : (
                <NotifyStep setup={setup} headingRef={heading} onDone={advance} onLater={onClose} />
              )}
            </motion.section>
          </AnimatePresence>
        </div>
      </motion.div>
    </DialogPrimitive.Content>
  );
}

/** The centred hero, the step's title and at most one footnote line. */
function StepHead({
  hero,
  title,
  note,
  headingRef,
}: {
  hero: ReactNode;
  title: string;
  note?: ReactNode;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  // Each step announces itself: focus moves to its heading.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [headingRef]);
  return (
    <div className="flex flex-col items-center pt-10 text-center sm:pt-0">
      {hero}
      <h2
        id="device-setup-step"
        ref={headingRef}
        tabIndex={-1}
        className="mt-6 text-[28px] leading-tight font-semibold tracking-tight outline-none sm:text-[32px]"
      >
        {title}
      </h2>
      {note && (
        <p
          aria-live="polite"
          className="mt-2 max-w-[24rem] text-[15px] leading-relaxed text-pretty text-muted-foreground"
        >
          {note}
        </p>
      )}
    </div>
  );
}

/**
 * The step's buttons, pinned to the bottom on phones; 稍後 is always there until done. 略過,
 * when offered, sits beside it as the same quiet text.
 */
function Actions({
  children,
  onLater,
  onSkip,
  disabled,
}: {
  children: ReactNode;
  onLater?: () => void;
  onSkip?: () => void;
  disabled?: boolean;
}) {
  const quiet = "h-11 rounded-full text-[15px] text-muted-foreground";
  return (
    <div className="sticky bottom-0 mt-auto grid gap-1.5 bg-background pt-8 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:static sm:mx-auto sm:mt-10 sm:w-full sm:max-w-[22rem] sm:pb-0">
      {children}
      {onSkip ? (
        <div className="flex items-center justify-center gap-1">
          {onLater && (
            <Button variant="ghost" className={cn(quiet, "px-4")} onClick={onLater}>
              稍後
            </Button>
          )}
          <Button
            variant="ghost"
            className={cn(quiet, "px-4")}
            disabled={disabled}
            onClick={onSkip}
          >
            略過
          </Button>
        </div>
      ) : (
        onLater && (
          <Button variant="ghost" className={cn(quiet, "w-full")} onClick={onLater}>
            稍後
          </Button>
        )
      )}
    </div>
  );
}

const primary = "h-12 w-full rounded-full text-[16px] font-semibold";

function AppHero({ done }: { done?: boolean }) {
  return (
    <span className="relative">
      <img
        src="/app/icon-192.png"
        alt=""
        className="size-20 rounded-[22px] shadow-float sm:size-24 sm:rounded-[26px]"
      />
      {done && <DoneBadge />}
    </span>
  );
}

function DoneBadge() {
  const reduced = useReducedMotion();
  return (
    <motion.span
      initial={reduced ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={reduced ? { duration: 0.1 } : { type: "spring", stiffness: 520, damping: 26 }}
      className="absolute -right-2 -bottom-2 grid size-8 place-items-center rounded-full bg-success text-white ring-4 ring-background"
    >
      <Check className="size-4.5" strokeWidth={3} aria-hidden />
    </motion.span>
  );
}

function InstallStep({
  setup,
  headingRef,
  onDone,
  onLater,
  onSkip,
}: {
  setup: DeviceSetup;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onDone: () => void;
  onLater?: () => void;
  onSkip?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const context = setup.context;
  const method = setup.install ?? "unavailable";
  const ios = context?.platform === "ios";
  const done = method === "done";
  const guide = context ? installGuide(method, context) : [];

  const install = async () => {
    setBusy(true);
    await setup.promptInstall().catch(() => false);
    setBusy(false);
  };
  const confirm = () => {
    if (method !== "done" && method !== "prompt") setup.remember({ installConfirmed: true });
    onDone();
  };

  return (
    <>
      <StepHead
        headingRef={headingRef}
        hero={<AppHero done={done} />}
        title="加入主畫面"
        note={done ? "已加入。" : ios ? iosPushNote : "安裝後像 App 一樣開啟。"}
      />
      {!done && guide.length > 0 && (
        <GuideSteps steps={guide} className="mx-auto mt-9 w-full max-w-[22rem]" />
      )}
      <Actions onLater={onLater} onSkip={done ? undefined : onSkip} disabled={busy}>
        {method === "prompt" ? (
          <Button className={primary} disabled={busy} onClick={() => void install()}>
            安裝
          </Button>
        ) : (
          <Button className={primary} onClick={confirm}>
            完成
          </Button>
        )}
      </Actions>
    </>
  );
}

const results: Partial<Record<EnableResult, string>> = {
  sent: "已傳送一則測試通知。",
  saved: "已開啟，測試通知暫時無法傳送。",
  dismissed: "沒有取得通知權限。",
  failed: "無法開啟，請稍後再試。",
};

function NotifyStep({
  setup,
  headingRef,
  onDone,
  onLater,
}: {
  setup: DeviceSetup;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onDone: () => void;
  onLater?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<EnableResult | null>(null);
  const state = setup.notify ?? "unavailable";
  const done = state === "done";
  const context = setup.context;

  const enable = async () => {
    setBusy(true);
    setResult(await setup.enableNotifications());
    setBusy(false);
  };

  const note =
    state === "denied"
      ? "通知已被封鎖，照下列步驟允許。"
      : state === "install-first"
        ? "從主畫面打開「網站管理」，再開啟通知。"
        : state === "unavailable"
          ? "這個瀏覽器無法收到推播。"
          : done
            ? (results[result ?? "sent"] ?? "已開啟。")
            : result
              ? results[result]
              : "預約邀請與變更會即時通知這台裝置。";

  return (
    <>
      <StepHead
        headingRef={headingRef}
        hero={
          <span className="relative grid size-20 place-items-center rounded-[22px] bg-primary text-primary-foreground shadow-float sm:size-24 sm:rounded-[26px]">
            <BellRing className="size-9 sm:size-10" aria-hidden />
            {done && <DoneBadge />}
          </span>
        }
        title="開啟通知"
        note={done && !result ? "已開啟。" : note}
      />
      {state === "denied" && context && (
        <GuideSteps
          steps={deniedGuide(context, setup.standalone)}
          className="mx-auto mt-9 w-full max-w-[22rem]"
        />
      )}
      <Actions onLater={done ? undefined : onLater}>
        {state === "ask" ? (
          <Button className={primary} disabled={busy} onClick={() => void enable()}>
            {busy ? "開啟中…" : "開啟通知"}
          </Button>
        ) : done ? (
          <Button className={primary} onClick={onDone}>
            完成
          </Button>
        ) : null}
      </Actions>
    </>
  );
}
