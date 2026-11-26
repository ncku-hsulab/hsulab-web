import { Check, ChevronRight, Compass, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Fragment } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { WebsiteLevel } from "@/features/auth/lib/website-level";
import { topicsForLevel } from "@/features/tour/hooks/use-workspace-tour";
import type { TourMemory } from "@/features/tour/lib/tour-plan";
import type { TopicId } from "@/features/tour/lib/tour-topics";
import { cn } from "@/lib/utils";

/** The fixed way back into the tour: in the sidebar footer and the phone's top bar. */
export function TourButton({ onOpen, className }: { onOpen: () => void; className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onOpen}
          data-tour="tour-entry"
          aria-label="使用導覽"
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground pointer-coarse:size-10",
            className,
          )}
        >
          <Compass className="size-4" aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">使用導覽</TooltipContent>
    </Tooltip>
  );
}

/** "預約、我的行事曆和同步與通知等": the first few, each kept on one line. */
function coverage(labels: string[]) {
  const named = labels.slice(0, 3);
  return named.map((label, index) => (
    <Fragment key={label}>
      {index === 0 ? "" : index === named.length - 1 ? "和" : "、"}
      <span className="whitespace-nowrap">{label}</span>
      {index === named.length - 1 && labels.length > named.length ? "等" : ""}
    </Fragment>
  ));
}

/**
 * First visit: an offer, never a wall. In the corner the install card would use (that card
 * waits for another visit), above the tab bar and any floating button on phones; it steps
 * aside while a menu or panel is open.
 */
export function TourOffer({
  level,
  onStart,
  onPick,
  onDismiss,
}: {
  level: WebsiteLevel | null;
  onStart: () => void;
  onPick: () => void;
  onDismiss: () => void;
}) {
  const reduced = useReducedMotion();
  const labels = topicsForLevel(level).map((topic) => topic.label);
  return (
    <motion.section
      aria-labelledby="tour-offer-title"
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, transition: { duration: 0.16 } }}
      transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1], delay: reduced ? 0 : 0.6 }}
      className={cn(
        "fixed z-40 rounded-3xl bg-card px-5 pt-4 pb-4 shadow-float",
        "inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:inset-x-auto",
        "[body:has([data-floating-dock])_&]:bottom-[calc(9rem+env(safe-area-inset-bottom))] lg:[body:has([data-floating-dock])_&]:bottom-6",
        "lg:right-6 lg:bottom-6 lg:w-[22rem]",
        "[body:has([role=dialog][data-state=open])_&]:hidden [body:has([role=menu][data-state=open])_&]:hidden",
      )}
    >
      <button
        type="button"
        onClick={onDismiss}
        aria-label="之後再說"
        className="absolute top-2.5 right-2.5 grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" aria-hidden />
      </button>
      <p className="flex items-center gap-2 text-[12px] font-medium text-muted-foreground">
        <span className="size-1.5 rounded-full bg-marker ring-1 ring-foreground/10" aria-hidden />
        使用導覽
      </p>
      <h2 id="tour-offer-title" className="mt-1 pr-8 text-[16px] font-semibold text-balance">
        第一次用網站管理？
      </h2>
      {/* Phrases stay whole, so lines break between them rather than inside a word. */}
      <p className="mt-1.5 text-[14px] leading-[1.65] text-pretty text-muted-foreground">
        在實際畫面上帶你看一遍{coverage(labels)}。
        <span className="whitespace-nowrap">隨時可以關掉，</span>
        <span className="whitespace-nowrap">之後按指南針再開。</span>
      </p>
      <div className="mt-4 flex items-center gap-1.5">
        <Button className="h-10 rounded-full px-5 pointer-coarse:h-11" onClick={onStart}>
          開始導覽
        </Button>
        <Button
          variant="ghost"
          className="h-10 rounded-full px-4 pointer-coarse:h-11"
          onClick={onPick}
        >
          選擇單元
        </Button>
      </div>
    </motion.section>
  );
}

/** The whole tour (or where it stopped) and single units; only what this level can open. */
export function TourCenter({
  level,
  open,
  memory,
  onClose,
  onStart,
  onResume,
}: {
  level: WebsiteLevel | null;
  open: boolean;
  memory: TourMemory;
  onClose: () => void;
  onStart: (only?: TopicId[]) => void;
  onResume: () => void;
}) {
  const topics = topicsForLevel(level);
  const resumeAt = memory.resume && topics.find((topic) => topic.id === memory.resume?.topic);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-[28px] border-0 bg-background p-0 shadow-float max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[92dvh] max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)] sm:max-w-[26rem]"
      >
        <div className="relative px-6 pt-6">
          <DialogClose
            aria-label="關閉"
            className="absolute top-3.5 right-3.5 grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </DialogClose>
          <DialogTitle className="text-[20px] font-semibold">使用導覽</DialogTitle>
          <DialogDescription className="mt-1.5 pr-6 text-[14px] leading-[1.65] text-balance">
            在實際畫面上一步步指給你看，只介紹你的權限用得到的功能。
          </DialogDescription>
        </div>

        <section aria-labelledby="tour-whole" className="px-6 pt-6">
          <h3 id="tour-whole" className="text-[13px] font-medium text-muted-foreground">
            完整導覽
          </h3>
          {resumeAt ? (
            <>
              <p className="mt-1 text-[14px] leading-6 text-pretty">
                上次停在「{resumeAt.label}」的第 {memory.resume?.position} 步。
              </p>
              <div className="mt-3 flex gap-2">
                <Button className="h-11 flex-1 rounded-full" onClick={onResume}>
                  接著看
                </Button>
                <Button
                  variant="secondary"
                  className="h-11 rounded-full px-5"
                  onClick={() => onStart()}
                >
                  從頭開始
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="mt-1 text-[14px] leading-6 text-pretty">
                {topics.length} 個單元依序走一遍。中途離開的話，下次可以接著看。
              </p>
              <Button className="mt-3 h-11 w-full rounded-full" onClick={() => onStart()}>
                從頭開始
              </Button>
            </>
          )}
        </section>

        <section aria-labelledby="tour-topics" className="px-3 pt-6 pb-5">
          <h3 id="tour-topics" className="px-3 pb-1 text-[13px] font-medium text-muted-foreground">
            單元
          </h3>
          <ul className="grid">
            {topics.map((topic) => {
              const seen = memory.seen.includes(topic.id);
              return (
                <li key={topic.id}>
                  <button
                    type="button"
                    onClick={() => onStart([topic.id])}
                    className="group flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium">{topic.label}</span>
                      <span className="block text-[13px] leading-5 text-pretty text-muted-foreground">
                        {topic.summary}
                      </span>
                    </span>
                    {seen && (
                      <span className="flex shrink-0 items-center gap-1 text-[12px] text-success">
                        <Check className="size-3.5" aria-hidden />
                        看過
                      </span>
                    )}
                    <ChevronRight
                      className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </DialogContent>
    </Dialog>
  );
}
