import { useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useRememberedCount } from "@ncku-hsulab/ui/loading";
import { PageHeader } from "@ncku-hsulab/ui/page-header";
import { ListSkeleton, Skeleton } from "@ncku-hsulab/ui/skeleton";
import { activeNavKey, crumbsFor, navItem } from "@/features/workspace/lib/nav";

/**
 * A workspace page that takes longer than 300 ms to load (the router's `pendingMs`): its real
 * header (title and crumbs from the page being opened) and, below it, a placeholder shaped like
 * that page's body. The router holds it at least 300 ms (`pendingMinMs`); a page that loads
 * sooner, or is cached, never shows it. Routes without one (static pages, sign-in) keep the
 * previous page on screen until the next is ready.
 */
function RoutePending({
  phoneTitle = "bar",
  children,
}: {
  phoneTitle?: "bar" | "large";
  children: ReactNode;
}) {
  const key = useRouterState({
    select: (state) => activeNavKey(state.location.pathname, state.location.searchStr),
  });
  return (
    <>
      <PageHeader title={navItem(key).label} phoneTitle={phoneTitle} breadcrumbs={crumbsFor(key)} />
      <div aria-busy="true" aria-label="正在載入">
        {children}
      </div>
    </>
  );
}

/** A route's `pendingComponent`: the shared frame around this page's own placeholder. */
const pending = (body: () => ReactNode, phoneTitle?: "bar" | "large") =>
  function Pending() {
    return <RoutePending phoneTitle={phoneTitle}>{body()}</RoutePending>;
  };

function RememberedList({
  countKey,
  fallback,
  variant,
}: {
  countKey: string;
  fallback: number;
  variant: "two-line" | "profile";
}) {
  return (
    <ListSkeleton variant={variant} rows={useRememberedCount(countKey, undefined, fallback)} />
  );
}

function ContentListPending() {
  const kind = useRouterState({
    select: (state) => (state.location.search as { kind?: string }).kind ?? "blog",
  });
  return <RememberedList countKey={`content:${kind}`} fallback={8} variant="two-line" />;
}

export const dashboardPending = pending(
  () => <ListSkeleton variant="navigation" caption groups={4} rows={3} />,
  "large",
);
export const activityPending = pending(() => <ListSkeleton variant="two-line" rows={8} />);
/** The week grid's frame as one block: the calendar fills it once its events arrive. */
export const calendarPending = pending(() => <Skeleton className="h-[60vh] rounded-2xl" />);
export const memberCalendarPending = pending(() => (
  <ListSkeleton variant="profile" caption groups={2} rows={5} />
));
export const contentPending = pending(() => <ContentListPending />);
export const membersPending = pending(() => (
  <RememberedList countKey="members" fallback={8} variant="profile" />
));
export const profilePending = pending(
  () => (
    <>
      <ListSkeleton variant="profile" rows={1} />
      <ListSkeleton variant="value" caption rows={3} />
    </>
  ),
  "large",
);
export const publicationsPending = pending(() => (
  <RememberedList countKey="publications" fallback={8} variant="two-line" />
));
export const publishPending = pending(
  () => <ListSkeleton variant="navigation" caption groups={2} rows={2} />,
  "large",
);
export const AnalyticsPending = pending(
  () => (
    <>
      <Skeleton className="mb-6 h-10 rounded-xl" />
      <ListSkeleton variant="value" caption rows={4} />
      <Skeleton className="mt-6 h-52 rounded-2xl" />
    </>
  ),
  "large",
);
export const seoPending = pending(() => <ListSkeleton variant="value" caption rows={4} />);
export const systemPending = pending(() => <ListSkeleton variant="navigation" rows={3} />, "large");
