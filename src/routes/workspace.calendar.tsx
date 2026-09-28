import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { CalendarPage } from "@/features/booking/pages/calendar-page";

const layout = getRouteApi("/workspace");

export const Route = createFileRoute("/workspace/calendar")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/calendar", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "行事曆與預約 — HsuLab 網站管理" }] }),
  component: CalendarRoute,
});

function CalendarRoute() {
  const { identity, configured } = layout.useLoaderData();
  return <CalendarPage identity={identity} configured={configured} />;
}
