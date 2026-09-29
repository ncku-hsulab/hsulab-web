import type { ReactNode } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { ChevronLeft, CircleAlert, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { activeNavKey, navItem, parentOf } from "@/features/workspace/lib/nav";

/** Standard content column for workspace pages. */
export function Page({
  children,
  width = "default",
  className,
}: {
  children: ReactNode;
  width?: "default" | "wide" | "narrow" | "full";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full px-4 py-6 sm:px-6 lg:px-10 lg:py-9",
        width === "default" && "max-w-6xl",
        width === "wide" && "max-w-[1440px]",
        width === "narrow" && "max-w-3xl",
        width === "full" && "max-w-none",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  const location = useLocation();
  const parentKey = parentOf[activeNavKey(location.pathname, location.searchStr)];
  const parent = parentKey ? navItem(parentKey) : null;
  return (
    <header
      className={cn(
        "mb-3 flex flex-col gap-3 max-lg:gap-0 sm:flex-row sm:items-end sm:justify-between lg:mb-8",
        className,
      )}
    >
      <div className="min-w-0">
        {/* On phones the shell's top bar names the page and holds the way back. */}
        {parent ? (
          <Link
            to={parent.href}
            className="group mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground max-lg:hidden"
          >
            <ChevronLeft
              className="size-4 transition-transform group-hover:-translate-x-0.5"
              aria-hidden
            />
            {parent.label}
          </Link>
        ) : (
          eyebrow && (
            <p className="mb-1.5 text-xs font-medium text-muted-foreground max-lg:hidden">
              {eyebrow}
            </p>
          )
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-balance max-lg:sr-only lg:text-[28px]">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-sm text-pretty text-muted-foreground max-lg:hidden">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center rounded-xl border border-dashed border-border bg-card/60 px-6 py-12 text-center",
        className,
      )}
    >
      {icon && (
        <div className="mb-3 grid size-11 place-items-center rounded-full bg-muted text-muted-foreground [&_svg]:size-5">
          {icon}
        </div>
      )}
      <p className="font-medium">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm text-sm text-pretty text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "暫時無法讀取",
  description,
  onRetry,
  retrying,
  action,
}: {
  title?: ReactNode;
  description?: ReactNode;
  onRetry?: () => void;
  retrying?: boolean;
  action?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center rounded-xl border border-destructive/20 bg-destructive/[0.03] px-6 py-12 text-center"
    >
      <div className="mb-3 grid size-11 place-items-center rounded-full bg-destructive/10 text-destructive">
        <CircleAlert className="size-5" />
      </div>
      <p className="font-medium">{title}</p>
      {description && (
        <p className="mt-1 max-w-md text-sm text-pretty text-muted-foreground">{description}</p>
      )}
      {(onRetry || action) && (
        <div className="mt-5 flex gap-2">
          {onRetry && (
            <Button variant="outline" onClick={onRetry} disabled={retrying}>
              <RefreshCw className={cn(retrying && "animate-spin")} />
              {retrying ? "重新連線中…" : "重試"}
            </Button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}

/** Inline status line for form/operation results. */
export function Notice({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "success" | "error" | "warning";
  children: ReactNode;
  className?: string;
}) {
  return (
    <output
      aria-live="polite"
      className={cn(
        "block rounded-lg px-3.5 py-2.5 text-sm",
        tone === "info" && "bg-muted text-foreground",
        tone === "success" && "bg-success-soft text-success",
        tone === "warning" && "bg-warning-soft text-warning",
        tone === "error" && "bg-destructive/10 text-destructive",
        className,
      )}
    >
      {children}
    </output>
  );
}
