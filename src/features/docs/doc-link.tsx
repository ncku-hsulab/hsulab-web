import { Link } from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import { NavigationRow, Section } from "@ncku-hsulab/ui/list";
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
      <NavigationRow
        icon={BookOpen}
        title={children}
        href={`/workspace/docs/${encodeURIComponent(topic)}${section ? `#${section}` : ""}`}
      />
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
  return <Section caption={caption}>{children}</Section>;
}
