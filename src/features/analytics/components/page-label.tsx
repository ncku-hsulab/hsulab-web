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

/** 「成員 · 徐禕佑」, 「成果」, or the path when the page is unknown: one line of text. */
export function pageText(page: PageRef) {
  const name = page.label ?? page.path;
  return page.kind ? `${page.kind} · ${name}` : name;
}

/** The kind (muted) and the name, or the path in mono when nothing names it. */
function PageName({ page }: { page: PageRef }) {
  return (
    <>
      {page.kind && <span className="text-muted-foreground">{page.kind} · </span>}
      {page.label ?? <span className="font-mono text-[12.5px]">{page.path}</span>}
    </>
  );
}

/**
 * A counted page by what it is — 「成員 · 徐禕佑」, 「研究成果 · …」, 「首頁」 — with its
 * language tag; the path follows quietly. `stack` puts the path on its own line, for
 * tables and detail headers.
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
  const showPath = page.label !== null;
  if (layout === "stack")
    return (
      <span className={cn("grid min-w-0", className)}>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate">
            <PageName page={page} />
          </span>
          <LangTag lang={page.lang} />
        </span>
        {showPath && (
          <span className="truncate font-mono text-[11.5px] text-muted-foreground">
            {page.path}
          </span>
        )}
      </span>
    );
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", className)}>
      <span className="min-w-0 shrink truncate">
        <PageName page={page} />
      </span>
      <LangTag lang={page.lang} />
      {showPath && (
        <span className="hidden min-w-0 flex-1 truncate font-mono text-[11.5px] text-muted-foreground/80 sm:block">
          {page.path}
        </span>
      )}
    </span>
  );
}
