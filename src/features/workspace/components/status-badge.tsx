import { cn } from "@/lib/utils";

export function StatusBadge({
  status,
  changes = false,
  className,
}: {
  status: "DRAFT" | "PUBLISHED" | (string & {});
  /** Published with changes that are not public yet. */
  changes?: boolean;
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
        className={cn(
          "size-1.5 rounded-full",
          published ? (changes ? "bg-warning" : "bg-success") : "bg-muted-foreground/60",
        )}
        aria-hidden
      />
      {published ? (changes ? "已發布 · 有變更" : "已發布") : "草稿"}
    </span>
  );
}
