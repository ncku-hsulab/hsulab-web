import {
  Camera,
  FilePen,
  FilePlus2,
  FileX2,
  Languages,
  Link2,
  Send,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { actionLabels, kindLabels } from "@/features/workspace/lib/audit-labels";
import { formatTaipei } from "@/features/workspace/lib/format-date";

export type ActivityEvent = {
  id: string;
  kind: string;
  action: string;
  createdAt: string;
  target: string | null;
  actor: string | null;
};

function iconFor(action: string): { icon: LucideIcon; tone: string } {
  if (action === "publish") return { icon: Send, tone: "bg-success-soft text-success" };
  if (action === "unpublish") return { icon: FileX2, tone: "bg-warning-soft text-warning" };
  if (action === "create") return { icon: FilePlus2, tone: "bg-accent text-accent-foreground" };
  if (action === "translate") return { icon: Languages, tone: "bg-accent text-accent-foreground" };
  if (action === "verify-doi") return { icon: ShieldCheck, tone: "bg-success-soft text-success" };
  if (action === "link" || action === "unlink")
    return { icon: Link2, tone: "bg-muted text-muted-foreground" };
  if (action.includes("avatar") || action.includes("portrait"))
    return { icon: Camera, tone: "bg-muted text-muted-foreground" };
  return { icon: FilePen, tone: "bg-muted text-muted-foreground" };
}

/** Who did what to which item, newest first, as a light timeline. */
export function ActivityList({ events, limit }: { events: ActivityEvent[]; limit?: number }) {
  const reduced = useReducedMotion();
  const shown = limit ? events.slice(0, limit) : events;
  return (
    <ol className="relative grid">
      {shown.map((event, index) => {
        const { icon: Icon, tone } = iconFor(event.action);
        return (
          <motion.li
            key={event.id}
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(index, 8) * 0.03, duration: 0.25 }}
            className="relative grid grid-cols-[2rem_minmax(0,1fr)_auto] items-start gap-3 py-2.5"
          >
            {index < shown.length - 1 && (
              <span className="absolute top-10 bottom-[-6px] left-4 w-px bg-border" aria-hidden />
            )}
            <span className={cn("grid size-8 place-items-center rounded-full", tone)}>
              <Icon className="size-3.5" aria-hidden />
            </span>
            <span className="min-w-0 pt-0.5 text-sm">
              <span className="block truncate">
                <span className="font-medium">{actionLabels[event.action] ?? event.action}</span>
                <span className="text-muted-foreground">
                  {" · "}
                  {kindLabels[event.kind] ?? event.kind}
                </span>
              </span>
              <span className="block truncate text-[13px] text-muted-foreground">
                {event.target ?? "已刪除的項目"}
                {event.actor && event.actor !== event.target && (
                  <span className="text-muted-foreground/70"> · {event.actor}</span>
                )}
              </span>
            </span>
            <time
              dateTime={event.createdAt}
              className="pt-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums"
            >
              {formatTaipei(event.createdAt, "short")}
            </time>
          </motion.li>
        );
      })}
    </ol>
  );
}
