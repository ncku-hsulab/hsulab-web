import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { CalendarPage } from "@/features/booking/pages/calendar-page";
import { preloadCalendar } from "@/features/booking/hooks/use-calendar";
import { calendarPending } from "@/features/workspace/components/route-pending";

const layout = getRouteApi("/workspace");

export const Route = createFileRoute("/workspace/calendar")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/calendar", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  staticData: { pageWidth: "wide" },
  head: () => ({ meta: [{ title: "行事曆與預約 — HsuLab 網站管理" }] }),
  // The opening week/day arrives with the navigation (and hover preloading); server renders
  // leave it to the page because the window depends on the viewer's time zone.
  loader: () => preloadCalendar(),
  // Clearing a deep link (?booking=…) stays on the page: its data is already on screen.
  shouldReload: ({ cause }) => cause !== "stay",
  pendingComponent: calendarPending,
  component: CalendarRoute,
});

function CalendarRoute() {
  const { identity, configured } = layout.useLoaderData();
  return (
    <CalendarPage identity={identity} configured={configured} preloaded={Route.useLoaderData()} />
  );
}
