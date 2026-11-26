import { ChevronRight, Compass, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { WebsiteLevel } from "@/features/auth/lib/website-level";
import { topicsForLevel } from "@/features/tour/hooks/use-workspace-tour";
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

/** First visit: an offer, never a wall. Same corner as the install card, which waits. */
export function TourOffer({
  onStart,
  onPick,
  onDismiss,
}: {
  onStart: () => void;
  onPick: () => void;
  onDismiss: () => void;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.section
      aria-label="使用導覽"
      initial={reduced ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1], delay: reduced ? 0 : 0.6 }}
      className={cn(
        "fixed z-40 rounded-2xl bg-card p-4 shadow-float",
        "inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:inset-x-auto",
        "[body:has([data-floating-dock])_&]:bottom-[calc(9rem+env(safe-area-inset-bottom))] lg:[body:has([data-floating-dock])_&]:bottom-6",
        "lg:right-6 lg:bottom-6 lg:w-[22rem]",
      )}
    >
      <button
        type="button"
        onClick={onDismiss}
        aria-label="之後再說"
        className="absolute top-2 right-2 grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" aria-hidden />
      </button>
      <h2 className="pr-8 text-[15px] font-semibold text-balance">第一次使用網站管理？</h2>
      <p className="mt-1 text-[13.5px] leading-6 text-balance text-muted-foreground">
        跟著畫面走一遍：怎麼約人開會、把行程同步到手機，以及維護你的公開頁。
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Button size="sm" className="rounded-full px-4" onClick={onStart}>
          開始導覽
        </Button>
        <Button size="sm" variant="ghost" className="rounded-full" onClick={onPick}>
          挑主題
        </Button>
      </div>
    </motion.section>
  );
}

/** The whole tour or one topic; only what this member's level can open. */
export function TourCenter({
  level,
  open,
  onClose,
  onStart,
}: {
  level: WebsiteLevel | null;
  open: boolean;
  onClose: () => void;
  onStart: (only?: TopicId[]) => void;
}) {
  const topics = topicsForLevel(level);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-[28px] border-0 bg-card p-0 shadow-float max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)] sm:max-w-md">
        <div className="px-6 pt-6 pb-2">
          <DialogTitle className="text-[20px] font-semibold tracking-tight">使用導覽</DialogTitle>
          <DialogDescription className="mt-1.5 text-[14px] leading-6 text-balance">
            畫面會帶你走過實際的操作，只介紹你的權限用得到的功能。
          </DialogDescription>
          <Button className="mt-4 h-11 w-full rounded-full" onClick={() => onStart()}>
            從頭走一遍
          </Button>
        </div>
        <section aria-labelledby="tour-topics" className="px-3 pt-4 pb-5">
          <h3
            id="tour-topics"
            className="px-3 pb-1.5 text-[13px] font-medium text-muted-foreground"
          >
            只看一個主題
          </h3>
          <ul className="grid">
            {topics.map((topic) => (
              <li key={topic.id}>
                <button
                  type="button"
                  onClick={() => onStart([topic.id])}
                  className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium">{topic.label}</span>
                    <span className="block text-[13px] text-pretty text-muted-foreground">
                      {topic.summary}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      </DialogContent>
    </Dialog>
  );
}
