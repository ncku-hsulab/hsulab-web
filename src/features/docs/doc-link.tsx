import { Link } from "@tanstack/react-router";
import { BookOpen, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { DocTarget } from "./model";

/**
 * The one way feature pages point into 說明: `<DocLink topic="booking" section="ics">`.
 * `docs.test.mjs` reads every use in src/ and fails when a topic or section does not exist.
 *
 * - `inline` (default): a text link in a sentence or a footnote, 「了解更多」 by default.
 * - `info`: inside an ⓘ tip (light text on dark).
 * - `row`: a list row with the book icon; put rows in `<DocRows>`.
 */
export function DocLink({
  topic,
  section,
  variant = "inline",
  children = "了解更多",
  className,
}: DocTarget & {
  variant?: "inline" | "info" | "row";
  children?: ReactNode;
  className?: string;
}) {
  const target = { to: "/workspace/docs/$topic", params: { topic }, hash: section } as const;
  if (variant === "row")
    return (
      <Link
        {...target}
        className={cn(
          "group flex min-h-12 items-center gap-3 px-4 py-2.5 text-[15px] transition-colors hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:outline-none",
          className,
        )}
      >
        <BookOpen className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1">{children}</span>
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
          aria-hidden
        />
      </Link>
    );
  return (
    <Link
      {...target}
      className={cn(
        "font-medium underline underline-offset-[3px]",
        variant === "info"
          ? "text-inherit decoration-current/40 hover:decoration-current"
          : "text-(--link) decoration-(--link)/40 hover:decoration-current",
        className,
      )}
    >
      {children}
    </Link>
  );
}

/** A captioned group of `row` DocLinks. */
export function DocRows({ caption = "說明", children }: { caption?: string; children: ReactNode }) {
  return (
    <section className="grid gap-1.5">
      <h2 className="px-1 text-[12px] font-medium text-muted-foreground">{caption}</h2>
      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {children}
      </div>
    </section>
  );
}
