import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { progress as progressOf, type ItemGroup } from "@/features/getting-started/lib/plan";
import type { SetupState } from "@/features/getting-started/hooks/use-setup-state";
import type { TourId } from "@/features/tour/lib/model";
import { SetupRows, TourRows } from "./setup-rows";

export const SCREEN_ATTRIBUTE = "data-getting-started";

const groupCaptions: Record<ItemGroup, string> = { profile: "我的公開頁", device: "這台裝置" };

/**
 * 開始使用: a full-screen overview with no shell navigation. Items are grouped, each done in
 * place, in any order; 稍後 (or Esc) leaves for the page underneath at any time.
 */
export function GettingStartedScreen({
  setup,
  memberId,
  open,
  onClose,
  onTour,
  onTouched,
}: {
  setup: SetupState;
  memberId: string;
  open: boolean;
  onClose: () => void;
  onTour: (id: TourId) => void;
  onTouched: () => void;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Portal forceMount>
            <Screen
              setup={setup}
              memberId={memberId}
              onClose={onClose}
              onTour={onTour}
              onTouched={onTouched}
            />
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}

function Screen({
  setup,
  memberId,
  onClose,
  onTour,
  onTouched,
}: {
  setup: SetupState;
  memberId: string;
  onClose: () => void;
  onTour: (id: TourId) => void;
  onTouched: () => void;
}) {
  const reduced = useReducedMotion();
  const navigate = useNavigate();
  const heading = useRef<HTMLHeadingElement>(null);
  const [returnTo] = useState(() =>
    typeof document === "undefined" ? null : document.activeElement,
  );
  const { done, total, left } = progressOf(setup.items);
  const groups = (["profile", "device"] as const)
    .map((group) => ({ group, items: setup.items.filter((item) => item.group === group) }))
    .filter((entry) => entry.items.length > 0);

  /** Leaves 開始使用 for another page (the profile editor). */
  const go = (to: string) => {
    onClose();
    void navigate({ href: to });
  };

  return (
    <DialogPrimitive.Content
      asChild
      aria-describedby="getting-started-lead"
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        heading.current?.focus({ preventScroll: true });
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        const target =
          returnTo instanceof HTMLElement && returnTo !== document.body && returnTo.isConnected
            ? returnTo
            : document.getElementById("main-content");
        target?.focus({ preventScroll: true });
      }}
      onPointerDownCapture={onTouched}
      onKeyDownCapture={onTouched}
    >
      <motion.div
        {...{ [SCREEN_ATTRIBUTE]: "" }}
        initial={{ opacity: 0, scale: reduced ? 1 : 0.985 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, transition: { duration: reduced ? 0.05 : 0.16 } }}
        transition={{ duration: reduced ? 0.05 : 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="fixed inset-0 z-[70] overflow-y-auto overscroll-contain bg-background text-foreground outline-none"
      >
        <div className="sticky top-0 z-10 flex justify-end bg-background/90 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1 backdrop-blur-md sm:px-6 sm:pt-4">
          <DialogPrimitive.Close asChild>
            <Button
              variant="ghost"
              className="h-11 rounded-full px-4 text-[15px] text-muted-foreground"
            >
              稍後
            </Button>
          </DialogPrimitive.Close>
        </div>

        <div className="mx-auto w-full max-w-[40rem] pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6">
          <header className="px-5 pt-2 sm:px-1">
            <DialogPrimitive.Title asChild>
              <h1
                ref={heading}
                tabIndex={-1}
                className="text-[32px] leading-tight font-bold tracking-tight outline-none sm:text-[36px]"
              >
                開始使用
              </h1>
            </DialogPrimitive.Title>
            <p id="getting-started-lead" className="mt-1 text-[15px] text-muted-foreground">
              幾件事，讓這裡更好用。
            </p>
            <Progress done={done} total={total} />
            {left === 0 && (
              <Button className="mt-4 h-11 rounded-full px-6 font-semibold" onClick={onClose}>
                完成
              </Button>
            )}
          </header>

          <div className="mt-8 grid gap-8">
            {groups.map(({ group, items }) => (
              <InsetGroup key={group} caption={groupCaptions[group]}>
                <SetupRows items={items} setup={setup} memberId={memberId} onLeave={go} />
              </InsetGroup>
            ))}
            <InsetGroup>
              <TourRows onTour={onTour} />
            </InsetGroup>
          </div>
        </div>
      </motion.div>
    </DialogPrimitive.Content>
  );
}

/** A thin bar and 已完成 n／N; 都設定好了 once nothing is left. Only transform moves. */
function Progress({ done, total }: { done: number; total: number }) {
  const all = total > 0 && done === total;
  return (
    <div className="mt-5" aria-live="polite">
      <progress className="sr-only" aria-label="設定進度" value={done} max={total || 1} />
      <div aria-hidden className="h-1 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full origin-left rounded-full bg-primary transition-transform duration-500 ease-(--ease-out) motion-reduce:transition-none"
          style={{ transform: `scaleX(${total ? done / total : 0})` }}
        />
      </div>
      <p className="mt-2 text-[13px] text-muted-foreground tabular-nums">
        {all ? "都設定好了" : `已完成 ${done}／${total}`}
      </p>
    </div>
  );
}

/** iOS Settings' inset group: edge to edge on phones, rounded from sm; hairlines between rows. */
function InsetGroup({ caption, children }: { caption?: string; children: ReactNode }) {
  return (
    <section className="grid gap-1.5" aria-label={caption}>
      {caption && (
        <h2 className="px-5 text-[13px] font-medium text-muted-foreground sm:px-4">{caption}</h2>
      )}
      <ul className="divide-y divide-border/60 bg-card sm:rounded-2xl">{children}</ul>
    </section>
  );
}
