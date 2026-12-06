import { useRef, useState, type ReactElement } from "react";
import { Slot } from "radix-ui";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@ncku-hsulab/ui/button";
import { ConfirmDialog } from "@ncku-hsulab/ui/confirm-dialog";
import { DeletionReview } from "@ncku-hsulab/ui/deletion-review";
import { DropdownMenuItem } from "@ncku-hsulab/ui/dropdown-menu";
import { NavMoreMenu } from "@ncku-hsulab/ui/nav-actions";
import { deletionFriction } from "@/features/workspace/lib/deletion-friction";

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

/**
 * Deleting with what goes along (DESIGN.md §7: deletion is never blocked). The feature reads the
 * impact (`load`), the shared `DeletionReview` shows what goes, what changes and what stays — one
 * confirmation for a record alone, press and hold for a cascade — and `execute` deletes. The
 * server re-reads the impact and refuses only if it changed since the review, which then shows
 * the new lists.
 *
 * The trigger: `menu` puts 刪除… in a ⋯ menu (`NavMoreMenu`), `trigger` is the caller's own
 * element, and the default is a quiet button.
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
  const [plan, setPlan] = useState<DeletionPlan | null>(null);
  const [open, setOpen] = useState<"review" | "hide" | null>(null);
  const [notice, setNotice] = useState("");
  const [hiding, setHiding] = useState(false);
  const request = useRef(0);

  /** Reads the impact; true when the review can show it. */
  async function review(message = "") {
    const current = ++request.current;
    // Usually instant; a slow read gets a quiet note after a second (DESIGN.md §8).
    const slow = window.setTimeout(
      () => toast.loading("正在檢查會受影響的內容…", { id: "deletion" }),
      1000,
    );
    try {
      const result = await load();
      if (current !== request.current) return false;
      if (!result.ok) {
        toast.error("讀不到會受影響的內容，請確認管理權限後再試一次。", { id: "deletion" });
        return false;
      }
      toast.dismiss("deletion");
      setPlan(result.plan);
      setNotice(message);
      return true;
    } catch {
      if (current === request.current)
        toast.error("讀不到會受影響的內容，請稍後再試一次。", { id: "deletion" });
      return false;
    } finally {
      window.clearTimeout(slow);
    }
  }

  async function start() {
    if (await review()) setOpen("review");
  }

  /** True when it worked (the dialog then closes); a changed impact shows the new lists. */
  async function commit(action: Action): Promise<boolean> {
    if (!plan) return false;
    try {
      const result = await execute(action, plan);
      if (!result.ok) {
        await review("資料剛被其他操作變更，下面是最新的影響，請再確認一次。");
        return false;
      }
    } catch {
      toast.error("無法確認操作結果，請重新整理頁面後檢查。");
      return false;
    }
    window.setTimeout(() => void onComplete(), 0);
    return true;
  }

  const name = plan ? `「${plan.title}」` : "";
  const changed = plan?.changed.length ?? 0;
  const summary = plan
    ? `${plan.removed.length > 1 ? `${plan.removed.join("、")}會一起刪除` : `${name}會刪除`}${
        changed > 0 ? `，另有 ${changed} 項跟著變更。` : "。"
      }`
    : undefined;

  return (
    <>
      {menu ? (
        <NavMoreMenu label={label ? `${label}的選項` : "更多選項"}>
          <DropdownMenuItem
            variant="destructive"
            className="min-h-11"
            onSelect={() => void start()}
          >
            <Trash2 aria-hidden />
            {triggerLabel}
          </DropdownMenuItem>
        </NavMoreMenu>
      ) : trigger ? (
        <Slot.Root onClick={() => void start()}>{trigger}</Slot.Root>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="rounded-full max-sm:size-11 max-sm:p-0"
          onClick={() => void start()}
        >
          <Trash2 aria-hidden />
          <span className="max-sm:sr-only">{triggerLabel}</span>
        </Button>
      )}
      {plan && (
        <DeletionReview
          open={open === "review"}
          onOpenChange={(next) => {
            if (!next) request.current++;
            setOpen(next ? "review" : null);
          }}
          title={`刪除${name}？`}
          removed={plan.removed}
          changed={plan.changed}
          kept={plan.kept}
          notice={notice || undefined}
          hold={deletionFriction(plan) === "hold"}
          summary={summary}
          confirmLabel="刪除"
          onDelete={() => commit("delete")}
        >
          {plan.note && <p className="text-sm text-muted-foreground">{plan.note}</p>}
          {plan.alternative && (
            <Button
              type="button"
              variant="secondary"
              className="justify-self-start"
              onClick={() => setOpen("hide")}
            >
              {plan.alternative.label}
            </Button>
          )}
        </DeletionReview>
      )}
      {plan?.alternative && (
        <ConfirmDialog
          open={open === "hide"}
          onOpenChange={(next) => setOpen(next ? "hide" : "review")}
          title={`把${name}改為不公開？`}
          description={plan.alternative.summary}
          confirmLabel={plan.alternative.label}
          busy={hiding}
          onConfirm={() =>
            void (async () => {
              setHiding(true);
              const done = await commit("hide");
              setHiding(false);
              if (done) setOpen(null);
            })()
          }
        />
      )}
    </>
  );
}
