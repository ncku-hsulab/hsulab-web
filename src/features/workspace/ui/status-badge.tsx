import { cn } from "@/shared/lib/utils";

export function StatusBadge({
  status,
  className,
}: {
  status: "DRAFT" | "PUBLISHED" | (string & {});
  className?: string;
}) {
  const published = status === "PUBLISHED";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        published ? "bg-success-soft text-success" : "bg-muted text-muted-foreground",
        className,
      )}
    >
      <span
        className={cn("size-1.5 rounded-full", published ? "bg-success" : "bg-muted-foreground/60")}
        aria-hidden
      />
      {published ? "已發布" : "草稿"}
    </span>
  );
}
