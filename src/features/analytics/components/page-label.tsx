import type { PageRef } from "@/features/analytics/lib/page-ref";
import { cn } from "@/lib/utils";

/** The page's language as a small tag, beside its name rather than in it. */
export function LangTag({ lang }: { lang: PageRef["lang"] }) {
  if (!lang) return null;
  return (
    <span
      className="inline-flex h-[18px] shrink-0 items-center rounded-full bg-muted px-1.5 text-[10.5px] leading-none font-medium tracking-wide text-muted-foreground"
      lang={lang === "zh" ? "zh-Hant" : "en"}
    >
      <span aria-hidden>{lang === "zh" ? "zh" : "EN"}</span>
      <span className="sr-only">{lang === "zh" ? "中文頁面" : "英文頁面"}</span>
    </span>
  );
}

/**
 * A counted page by what it is — a member's name, a title, 「成果」 — with its language tag;
 * the path follows quietly (and in the tooltip). Unknown pages show the path itself.
 * `stack` puts the path on its own line, for tables and detail headers.
 */
export function PageLabel({
  page,
  layout = "inline",
  className,
}: {
  page: PageRef;
  layout?: "inline" | "stack";
  className?: string;
}) {
  const title = page.label ? `${page.label}\n${page.path}` : page.path;
  const name = page.label ?? <span className="font-mono text-[12.5px]">{page.path}</span>;
  if (layout === "stack")
    return (
      <span className={cn("grid min-w-0", className)} title={title}>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate">{name}</span>
          <LangTag lang={page.lang} />
        </span>
        {page.label && (
          <span className="truncate font-mono text-[11.5px] text-muted-foreground">
            {page.path}
          </span>
        )}
      </span>
    );
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", className)} title={title}>
      <span className="min-w-0 shrink truncate">{name}</span>
      <LangTag lang={page.lang} />
      {page.label && (
        <span className="hidden min-w-0 flex-1 truncate font-mono text-[11.5px] text-muted-foreground sm:block">
          {page.path}
        </span>
      )}
    </span>
  );
}
