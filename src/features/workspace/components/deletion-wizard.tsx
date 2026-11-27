import { useRef, useState, type ReactElement, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertCircle, Check, Loader2, MoreHorizontal, Trash2 } from "lucide-react";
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
import { deletionFriction } from "@/features/workspace/lib/deletion-friction";
import { cn } from "@/lib/utils";
import { HoldButton } from "./hold-button";

/** What a deletion takes with it, phrased for the operator; built by each feature. */
export type DeletionPlan = {
  title: string;
  version: number;
  impactKey?: string;
  removed: string[];
  changed: string[];
  kept: string[];
  note?: string;
  /** Overrides the friction the lists imply; see lib/deletion-friction.ts. */
  level?: "confirm" | "hold";
  /** A softer action offered beside deletion, e.g. hiding a member. */
  alternative?: { label: string; summary: string };
};

type Action = "hide" | "delete";
type View = "loading" | "review" | "confirm" | "failed";
type Phase = "idle" | "working" | "done";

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
 * Deleting with what goes along. A record alone gets one confirmation; a cascade shows the
 * list first, then asks to press and hold. Deletion is always possible; the server re-reads
 * the impact and refuses only if it changed since the review, which shows the new list.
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
  const [view, setView] = useState<View>("loading");
  const [phase, setPhase] = useState<Phase>("idle");
  const [plan, setPlan] = useState<DeletionPlan | null>(null);
  const [action, setAction] = useState<Action>("delete");
  const [notice, setNotice] = useState("");
  const [early, setEarly] = useState(false);
  const request = useRef(0);
  const reduced = Boolean(useReducedMotion());

  async function review(message = "") {
    const current = ++request.current;
    setView("loading");
    setPhase("idle");
    setNotice(message);
    setEarly(false);
    try {
      const result = await load();
      if (current !== request.current) return;
      if (result.ok) {
        setPlan(result.plan);
        setView("review");
      } else {
        setView("failed");
        setNotice("讀不到會受影響的內容，請確認管理權限後再試一次。");
      }
    } catch {
      if (current !== request.current) return;
      setView("failed");
      setNotice("讀不到會受影響的內容，請稍後再試一次。");
    }
  }

  async function commit(chosen: Action) {
    if (!plan) return;
    setAction(chosen);
    setPhase("working");
    try {
      const result = await execute(chosen, plan);
      if (!result.ok) {
        await review("資料剛被其他操作變更，下面是最新的影響，請再確認一次。");
        return;
      }
    } catch {
      setPhase("idle");
      setView("failed");
      setNotice("無法確認操作結果，請重新整理頁面後檢查。");
      return;
    }
    setPhase("done");
    await new Promise((resolve) => setTimeout(resolve, reduced ? 300 : 700));
    setOpen(false);
    await onComplete();
  }

  const friction = plan ? deletionFriction(plan) : "hold";
  const busy = phase !== "idle";
  const name = plan ? `「${plan.title}」` : "";
  const title =
    view === "confirm"
      ? action === "hide"
        ? `把${name}改為不公開？`
        : `永久刪除${name}`
      : view === "review" && plan
        ? `刪除${name}？`
        : "刪除";
  const description =
    view === "loading"
      ? "正在檢查會受影響的內容。"
      : view === "failed"
        ? "這次沒有刪除任何東西。"
        : view === "confirm"
          ? action === "hide"
            ? plan?.alternative?.summary
            : "按住按鈕約\u00a01\u00a0秒刪除，放開就取消。鍵盤可按住空白鍵或\u00a0Enter。"
          : friction === "hold"
            ? "下面這些會一起處理，刪除後無法復原。"
            : "刪除後無法復原。";

  const motionProps = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, x: 16, filter: "blur(4px)" },
        animate: { opacity: 1, x: 0, filter: "blur(0px)" },
        exit: { opacity: 0, x: -16, filter: "blur(4px)" },
      };
  const transition = { duration: reduced ? 0.12 : 0.22, ease: [0.22, 1, 0.36, 1] as const };

  const openTrigger = () => {
    setPlan(null);
    setAction("delete");
    void review();
  };

  const deleteLabel = phase === "done" ? "已刪除" : phase === "working" ? "刪除中…" : "刪除";
  const hideLabel = phase === "done" ? "已隱藏" : phase === "working" ? "處理中…" : "改為不公開";

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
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
      <AlertDialogContent className="overflow-x-hidden sm:max-w-[28rem]">
        <motion.div layout={!reduced} transition={transition} className="grid gap-5">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={`${view}-${action}`}
              {...motionProps}
              transition={transition}
              className="grid gap-5"
            >
              <AlertDialogHeader>
                <AlertDialogTitle className="break-words">{title}</AlertDialogTitle>
                <AlertDialogDescription id="deletion-description">
                  {description}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {notice && view !== "failed" && (
                <output className="block text-sm leading-relaxed text-warning">{notice}</output>
              )}
              {view === "loading" && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  檢查中…
                </p>
              )}
              {view === "failed" && (
                <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {notice}
                </p>
              )}
              {view === "review" && plan && <Consequences plan={plan} reduced={reduced} />}
              {view === "confirm" && plan && action === "delete" && (
                <Summary plan={plan} early={early} />
              )}
            </motion.div>
          </AnimatePresence>
        </motion.div>

        <AlertDialogFooter>
          {view === "review" && plan && (
            <>
              <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
              {plan.alternative && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    setAction("hide");
                    setView("confirm");
                  }}
                >
                  {plan.alternative.label}
                </Button>
              )}
              {friction === "hold" ? (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    setAction("delete");
                    setEarly(false);
                    setView("confirm");
                  }}
                >
                  繼續刪除
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy}
                  aria-busy={busy || undefined}
                  onClick={() => void commit("delete")}
                >
                  <StatusIcon phase={phase} />
                  {deleteLabel}
                </Button>
              )}
            </>
          )}
          {view === "confirm" && plan && (
            <>
              <Button
                type="button"
                variant="ghost"
                className="text-muted-foreground hover:text-foreground"
                disabled={busy}
                onClick={() => setView("review")}
              >
                返回
              </Button>
              {action === "hide" ? (
                <Button
                  type="button"
                  disabled={busy}
                  aria-busy={busy || undefined}
                  onClick={() => void commit("hide")}
                >
                  <StatusIcon phase={phase} />
                  {hideLabel}
                </Button>
              ) : (
                <HoldButton
                  status={phase}
                  describedBy="deletion-description"
                  reduced={reduced}
                  onEarlyRelease={() => setEarly(true)}
                  onConfirm={() => void commit("delete")}
                />
              )}
            </>
          )}
          {(view === "loading" || view === "failed") && (
            <>
              <AlertDialogCancel>關閉</AlertDialogCancel>
              {view === "failed" && (
                <Button type="button" onClick={() => void review()}>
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

function StatusIcon({ phase }: { phase: Phase }) {
  if (phase === "working") return <Loader2 className="animate-spin" aria-hidden />;
  if (phase === "done") return <Check aria-hidden />;
  return null;
}

const groups = [
  { key: "removed", heading: "一起刪除", dot: "bg-destructive" },
  { key: "changed", heading: "跟著變更", dot: "bg-warning" },
  { key: "kept", heading: "保留", dot: "bg-muted-foreground/40" },
] as const;

/** The cascade as three calm groups: what goes, what changes, what stays. */
function Consequences({ plan, reduced }: { plan: DeletionPlan; reduced: boolean }) {
  let order = 0;
  return (
    <div className="grid gap-4">
      {groups.map(({ key, heading, dot }) =>
        plan[key].length ? (
          <section key={key} className="grid gap-1.5" aria-label={heading}>
            <h3 className="text-xs font-medium text-muted-foreground">{heading}</h3>
            <ul className="grid gap-1.5 text-[15px] leading-relaxed">
              {plan[key].map((line) => (
                <motion.li
                  key={line}
                  initial={reduced ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: reduced ? 0 : 0.03 * order++, duration: 0.18 }}
                  className={cn("flex gap-2.5", key === "kept" && "text-muted-foreground")}
                >
                  <span
                    aria-hidden
                    className={cn("mt-[0.6em] size-1.5 shrink-0 rounded-full", dot)}
                  />
                  <span className="min-w-0">{line}</span>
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

/** The hold step restates the cost in one line instead of repeating the list. */
function Summary({ plan, early }: { plan: DeletionPlan; early: boolean }) {
  const changed = plan.changed.length;
  return (
    <div className="grid gap-2 text-[15px] leading-relaxed">
      <p>
        {plan.removed.length > 1
          ? `${plan.removed.join("、")}會一起刪除`
          : `「${plan.title}」會刪除`}
        {changed > 0 ? `，另有\u00a0${changed}\u00a0項跟著變更。` : "。"}
      </p>
      {early && (
        <output className="block text-sm text-destructive">放開了，沒有刪除。要按住到填滿。</output>
      )}
    </div>
  );
}
