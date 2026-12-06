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
import { Row } from "@ncku-hsulab/ui/list";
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

function iconFor(action: string): LucideIcon {
  if (action === "publish" || action === "publish-update") return Send;
  if (action === "unpublish") return FileX2;
  if (action === "create") return FilePlus2;
  if (action === "translate") return Languages;
  if (action === "verify-doi") return ShieldCheck;
  if (action === "link" || action === "unlink") return Link2;
  if (action.includes("avatar") || action.includes("portrait")) return Camera;
  return FilePen;
}

/**
 * Who did what to which item, newest first: rows for a `Section` (icon · action and kind ·
 * the item and who · the time).
 */
export function ActivityList({ events, limit }: { events: ActivityEvent[]; limit?: number }) {
  const shown = limit ? events.slice(0, limit) : events;
  return (
    <>
      {shown.map((event, index) => (
        <Row
          key={event.id}
          appear
          index={index}
          icon={iconFor(event.action)}
          label={`${actionLabels[event.action] ?? event.action} · ${kindLabels[event.kind] ?? event.kind}`}
          detail={
            <>
              {event.target ?? "已刪除的項目"}
              {event.actor && event.actor !== event.target && ` · ${event.actor}`}
            </>
          }
          value={
            <time dateTime={event.createdAt} className="tabular-nums">
              {formatTaipei(event.createdAt, "short")}
            </time>
          }
        />
      ))}
    </>
  );
}
