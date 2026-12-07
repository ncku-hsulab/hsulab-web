import { ArrowUpRight, BookOpen } from "lucide-react";
import { NavigationRow, Section } from "@ncku-hsulab/ui/list";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { docUrl, type DocTarget } from "./links";

/**
 * The one way feature pages point into 說明 on the docs site: `<DocLink topic="booking"
 * section="ics">`. It always opens a new tab, so a form or sheet in progress stays put.
 * `docs.test.mjs` reads every use in src/ and fails when a topic or section is not known.
 *
 * - `inline` (default): a text link in a sentence or a footnote, 「了解更多」 by default.
 * - `info`: inside an ⓘ tip (light text on dark), after its one line.
 * - `row`: a list row with the book icon; put rows in `<DocRows>`.
 */
export function DocLink({
  variant = "inline",
  children = "了解更多",
  className,
  ...target
}: DocTarget & {
  variant?: "inline" | "info" | "row";
  children?: ReactNode;
  className?: string;
}) {
  const href = docUrl(target);
  if (variant === "row")
    return <NavigationRow icon={BookOpen} title={children} href={href} external />;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex items-center gap-0.5 font-medium underline underline-offset-[3px]",
        variant === "info"
          ? "text-inherit decoration-current/40 hover:decoration-current"
          : "text-(--link) decoration-(--link)/40 hover:decoration-current",
        className,
      )}
    >
      {children}
      <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">（新分頁）</span>
    </a>
  );
}

/** A captioned group of `row` DocLinks. */
export function DocRows({ caption = "說明", children }: { caption?: string; children: ReactNode }) {
  return <Section caption={caption}>{children}</Section>;
}
