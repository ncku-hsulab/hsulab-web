import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Check,
  EyeOff,
  Loader2,
  MoreHorizontal,
  PenLine,
  ShieldCheck,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** What a deletion takes with it, phrased for the operator; built by each feature. */
export type DeletionPlan = {
  title: string;
  version: number;
  impactKey?: string;
  removed: string[];
  changed: string[];
  kept: string[];
  note?: string;
  /** A softer action offered beside deletion, e.g. hiding a member. */
  alternative?: { label: string; summary: string };
};

type Action = "hide" | "delete";
type Step = "loading" | "review" | "confirm" | "working" | "done" | "failed";

export function DeletionActions({
  children,
  label = "更多選項",
}: {
  children: ReactNode;
  label?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 rounded-full text-muted-foreground"
          aria-label={label}
        >
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="motion-reduce:animate-none">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Review what goes with the record, then hold to confirm. Deletion is always possible;
 * the server re-reads the impact and refuses only if it changed since the review.
 */
export function DeletionWizard({
  load,
  execute,
  onComplete,
  menu = false,
  trigger,
  label,
  triggerLabel = "刪除…",
}: {
  load: () => Promise<{ ok: true; plan: DeletionPlan } | { ok: false }>;
  execute: (action: Action, plan: DeletionPlan) => Promise<{ ok: boolean }>;
  onComplete: () => void | Promise<void>;
  menu?: boolean;
  trigger?: ReactElement;
  label?: string;
  triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("loading");
  const [plan, setPlan] = useState<DeletionPlan | null>(null);
  const [action, setAction] = useState<Action>("delete");
  const [message, setMessage] = useState("");
  const request = useRef(0);
  const reduced = useReducedMotion();

  async function review(notice = "") {
    const current = ++request.current;
    setStep("loading");
    setMessage(notice);
    try {
      const result = await load();
      if (current !== request.current) return;
      if (result.ok) {
        setPlan(result.plan);
        setStep("review");
      } else {
        setStep("failed");
        setMessage("無法讀取影響，請確認管理權限後再試一次。");
      }
    } catch {
      if (current !== request.current) return;
      setStep("failed");
      setMessage("無法讀取影響，請稍後再試一次。");
    }
  }

  async function commit() {
    if (!plan) return;
    setStep("working");
    try {
      const result = await execute(action, plan);
      if (!result.ok) {
        await review("資料剛被其他操作變更，影響已重新整理，請再確認一次。");
        return;
      }
    } catch {
      setStep("failed");
      setMessage("無法確認操作結果，請重新整理頁面後檢查。");
      return;
    }
    setStep("done");
    await new Promise((resolve) => setTimeout(resolve, reduced ? 300 : 900));
    setOpen(false);
    await onComplete();
  }

  const title = plan
    ? step === "confirm" || step === "working" || step === "done"
      ? `${action === "hide" ? "隱藏" : "刪除"}「${plan.title}」`
      : `刪除「${plan.title}」`
    : "刪除";
  const slide = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, x: 24 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: -24 },
      };
  const transition = { duration: reduced ? 0.12 : 0.24, ease: [0.22, 1, 0.36, 1] as const };

  const openTrigger = () => {
    setPlan(null);
    setAction("delete");
    void review();
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (step === "working" || step === "done") return;
        if (!next) request.current++;
        setOpen(next);
      }}
    >
      {menu ? (
        <DeletionActions label={label ? `${label}的選項` : "更多選項"}>
          <AlertDialogTrigger asChild>
            <DropdownMenuItem
              variant="destructive"
              className="min-h-11"
              onSelect={(event) => event.preventDefault()}
              onClick={openTrigger}
            >
              <Trash2 aria-hidden />
              {triggerLabel}
            </DropdownMenuItem>
          </AlertDialogTrigger>
        </DeletionActions>
      ) : (
        <AlertDialogTrigger asChild onClick={openTrigger}>
          {trigger ?? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="rounded-full max-sm:size-11 max-sm:p-0"
            >
              <Trash2 aria-hidden />
              <span className="max-sm:sr-only">{triggerLabel}</span>
            </Button>
          )}
        </AlertDialogTrigger>
      )}
      <AlertDialogContent className="max-h-[85dvh] overflow-x-hidden overflow-y-auto sm:max-w-lg motion-reduce:animate-none">
        <AlertDialogHeader>
          <Steps current={step === "review" || step === "loading" || step === "failed" ? 0 : 1} />
          <AlertDialogTitle className="break-words">{title}</AlertDialogTitle>
          <AlertDialogDescription className="sr-only">
            先檢視會一起刪除與變更的內容，再按住按鈕確認。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <motion.div layout={!reduced} transition={transition}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={step} {...slide} transition={transition} className="grid gap-4">
              {message && step !== "failed" && (
                <output className="block rounded-xl bg-warning-soft/70 px-3 py-2 text-sm">
                  {message}
                </output>
              )}
              {step === "loading" && (
                <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  檢查會受影響的內容…
                </p>
              )}
              {step === "failed" && (
                <p role="alert" className="py-4 text-sm text-destructive">
                  {message}
                </p>
              )}
              {step === "review" && plan && <Review plan={plan} reduced={Boolean(reduced)} />}
              {step === "confirm" && plan && (
                <div className="grid gap-2 text-sm leading-relaxed">
                  {action === "hide" ? (
                    <p className="text-muted-foreground">{plan.alternative?.summary}</p>
                  ) : (
                    <>
                      <p>
                        {plan.removed.length > 1
                          ? `${plan.removed.join("、")}會一起永久刪除。`
                          : `「${plan.title}」會永久刪除。`}
                      </p>
                      <p className="text-muted-foreground">
                        刪除後無法復原。按住下方紅色按鈕 1 秒確認，放開即取消。
                      </p>
                    </>
                  )}
                </div>
              )}
              {step === "working" && (
                <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  {action === "hide" ? "隱藏中…" : "刪除中…"}
                </p>
              )}
              {step === "done" && (
                <output className="flex items-center gap-3 py-5 text-sm font-medium">
                  <motion.span
                    initial={reduced ? false : { scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 420, damping: 22 }}
                    className="grid size-10 place-items-center rounded-full bg-success-soft text-success"
                  >
                    <Check className="size-5" aria-hidden />
                  </motion.span>
                  {action === "hide" ? "已隱藏" : "已刪除"}
                </output>
              )}
            </motion.div>
          </AnimatePresence>
        </motion.div>
        <AlertDialogFooter className="gap-2">
          {step === "review" && plan && (
            <>
              <AlertDialogCancel className="min-h-11">取消</AlertDialogCancel>
              {plan.alternative && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => {
                    setAction("hide");
                    setStep("confirm");
                  }}
                >
                  <EyeOff aria-hidden />
                  {plan.alternative.label}
                </Button>
              )}
              <Button
                type="button"
                variant="destructive"
                className="min-h-11"
                onClick={() => {
                  setAction("delete");
                  setStep("confirm");
                }}
              >
                繼續刪除
              </Button>
            </>
          )}
          {step === "confirm" && plan && (
            <>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setStep("review")}
              >
                返回
              </Button>
              {action === "hide" ? (
                <Button type="button" className="min-h-11" onClick={() => void commit()}>
                  確認隱藏
                </Button>
              ) : (
                <HoldToConfirm onConfirm={() => void commit()} reduced={Boolean(reduced)} />
              )}
            </>
          )}
          {(step === "loading" || step === "failed") && (
            <>
              <AlertDialogCancel className="min-h-11">關閉</AlertDialogCancel>
              {step === "failed" && (
                <Button type="button" className="min-h-11" onClick={() => void review()}>
                  再試一次
                </Button>
              )}
            </>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Steps({ current }: { current: 0 | 1 }) {
  return (
    <ol className="mb-1 flex items-center gap-2 text-xs text-muted-foreground" aria-label="步驟">
      {["影響", "確認"].map((name, index) => (
        <li
          key={name}
          aria-current={index === current ? "step" : undefined}
          className={cn(
            "flex items-center gap-1.5 transition-colors",
            index === current && "font-medium text-foreground",
          )}
        >
          <span
            className={cn(
              "h-1.5 rounded-full transition-all duration-300",
              index === current ? "w-5 bg-destructive" : "w-1.5 bg-muted-foreground/40",
            )}
          />
          {name}
        </li>
      ))}
    </ol>
  );
}

const groups: {
  key: "removed" | "changed" | "kept";
  heading: string;
  icon: LucideIcon;
  tone: string;
}[] = [
  { key: "removed", heading: "會一起刪除", icon: Trash2, tone: "text-destructive" },
  { key: "changed", heading: "會跟著變更", icon: PenLine, tone: "text-warning" },
  { key: "kept", heading: "保留", icon: ShieldCheck, tone: "text-muted-foreground" },
];

const markers = {
  removed: "marker:text-destructive",
  changed: "marker:text-warning",
  kept: "text-muted-foreground marker:text-muted-foreground/60",
} as const;

function Review({ plan, reduced }: { plan: DeletionPlan; reduced: boolean }) {
  let order = 0;
  return (
    <div className="grid gap-4">
      {groups.map(({ key, heading, icon: Icon, tone }) =>
        plan[key].length ? (
          <section key={key} className="grid gap-1.5">
            <h3 className={cn("flex items-center gap-1.5 text-xs font-medium", tone)}>
              <Icon className="size-3.5" aria-hidden />
              {heading}
            </h3>
            <ul className="grid gap-1.5 pl-5 text-sm">
              {plan[key].map((line) => (
                <motion.li
                  key={line}
                  initial={reduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: reduced ? 0 : 0.04 * order++, duration: 0.2 }}
                  className={cn("list-disc leading-relaxed", markers[key])}
                >
                  {line}
                </motion.li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
      {plan.note && <p className="text-sm text-muted-foreground">{plan.note}</p>}
    </div>
  );
}

const holdMs = 1000;

/** A press-and-hold button: releasing early cancels; Space or Enter can be held too. */
function HoldToConfirm({ onConfirm, reduced }: { onConfirm: () => void; reduced: boolean }) {
  const [holding, setHolding] = useState(false);
  const [hint, setHint] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const started = useRef(0);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  function start() {
    if (timer.current) return;
    started.current = Date.now();
    setHolding(true);
    setHint(false);
    timer.current = setTimeout(() => {
      timer.current = null;
      setHolding(false);
      onConfirm();
    }, holdMs);
  }
  function stop() {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
    if (Date.now() - started.current < holdMs) setHint(true);
  }
  return (
    <div className="relative">
      <Button
        type="button"
        variant="destructive"
        className="relative min-h-11 touch-none overflow-hidden select-none"
        aria-describedby={hint ? "hold-hint" : undefined}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          start();
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onKeyDown={(event) => {
          if ((event.key === " " || event.key === "Enter") && !event.repeat) {
            event.preventDefault();
            start();
          }
        }}
        onKeyUp={(event) => {
          if (event.key === " " || event.key === "Enter") stop();
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        <motion.span
          aria-hidden
          className="absolute inset-0 origin-left bg-black/25"
          initial={false}
          animate={{ scaleX: holding ? 1 : 0 }}
          transition={{
            duration: holding ? holdMs / 1000 : reduced ? 0 : 0.2,
            ease: holding ? "linear" : "easeOut",
          }}
        />
        <Trash2 className="relative" aria-hidden />
        <span className="relative">按住以永久刪除</span>
      </Button>
      <AnimatePresence>
        {hint && (
          <motion.p
            key="hint"
            id="hold-hint"
            role="alert"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, x: [0, -5, 5, -3, 3, 0] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="absolute top-full right-0 mt-1 text-xs whitespace-nowrap text-destructive"
          >
            請按住按鈕直到填滿
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
