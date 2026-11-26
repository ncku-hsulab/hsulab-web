import { ChevronRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { workspaceLinkProps, type NavItem } from "@/features/workspace/lib/nav";
import { cn } from "@/lib/utils";

export type DrillRow = { item: NavItem; summary?: ReactNode; highlight?: boolean };

/** Sections one level down, one row each; the row's page holds the detail. */
export function DrillList({ rows, label }: { rows: DrillRow[]; label: string }) {
  const reduced = useReducedMotion();
  return (
    <ul
      aria-label={label}
      className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-soft"
    >
      {rows.map(({ item, summary, highlight }, index) => {
        const Icon = item.icon;
        return (
          <motion.li
            key={item.key}
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, delay: index * 0.035, ease: [0.22, 1, 0.36, 1] }}
          >
            <Link
              {...workspaceLinkProps(item.href)}
              data-tour={`drill-${item.key}`}
              className="group flex min-h-16 items-center gap-3.5 px-4 py-3 transition-colors hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:outline-none"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-foreground/80">
                <Icon className="size-[18px]" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium">{item.label}</span>
                {summary !== undefined && (
                  <span
                    className={cn(
                      "mt-0.5 block truncate text-[13px]",
                      highlight ? "text-primary" : "text-muted-foreground",
                    )}
                  >
                    {summary}
                  </span>
                )}
              </span>
              <ChevronRight
                className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </Link>
          </motion.li>
        );
      })}
    </ul>
  );
}
