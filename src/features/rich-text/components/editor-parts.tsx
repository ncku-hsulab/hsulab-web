import { type LucideIcon } from "lucide-react";
import { type ReactNode } from "react";

/** Tag and attribute names present in the source but dropped by the sanitizer. */
export function removedMarkup(original: string, cleaned: string): string[] {
  const names = (markup: string) => {
    const doc = new DOMParser().parseFromString(`<body>${markup}</body>`, "text/html");
    const found = new Set<string>();
    for (const element of doc.body.querySelectorAll("*")) {
      found.add(`<${element.tagName.toLowerCase()}>`);
      for (const attribute of element.attributes) found.add(attribute.name.toLowerCase());
    }
    return found;
  };
  const kept = names(cleaned);
  return [...names(original)].filter((name) => !kept.has(name)).slice(0, 12);
}

export function ToolButton({
  label,
  icon: Icon,
  active,
  disabled,
  run,
}: {
  label: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  run: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={run}
      className="grid size-9 shrink-0 place-items-center rounded-lg text-foreground/70 transition-colors hover:bg-muted hover:text-foreground disabled:opacity-35 aria-pressed:bg-accent aria-pressed:text-accent-foreground pointer-coarse:size-10"
    >
      <Icon className="size-4" aria-hidden />
      <span className="sr-only">{label}</span>
    </button>
  );
}

export function EditorSkeleton(): ReactNode {
  return (
    <output className="grid gap-3" aria-label="編輯器載入中">
      <span className="h-4 w-3/4 rounded bg-muted" />
      <span className="h-4 w-2/3 rounded bg-muted" />
      <span className="h-4 w-1/2 rounded bg-muted" />
      <span className="sr-only">編輯器載入中…</span>
    </output>
  );
}
