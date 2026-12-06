import { createFileRoute, getRouteApi, useNavigate } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { MemberCalendarPage } from "@/features/booking/pages/member-calendar-page";
import { memberCalendarPending } from "@/features/workspace/components/route-pending";

const layout = getRouteApi("/workspace");

// Not nested under /workspace/calendar: a page of its own beside it, with its own data.
export const Route = createFileRoute("/workspace/calendar_/members")({
  beforeLoad: ({ location }) => requireWorkspaceAccess(location.href, "member"),
  // ?member=<slug or id> opens that person's calendar (the server decides who can be seen).
  validateSearch: (search: Record<string, unknown>): { member?: string } =>
    typeof search.member === "string" && /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/.test(search.member)
      ? { member: search.member }
      : {},
  headers: () => ({ "Cache-Control": "private, no-store" }),
  staticData: { pageWidth: "wide" },
  head: () => ({ meta: [{ title: "成員行事曆 — HsuLab 網站管理" }] }),
  pendingComponent: memberCalendarPending,
  component: MemberCalendarRoute,
});

function MemberCalendarRoute() {
  const { identity, configured } = layout.useLoaderData();
  const { member } = Route.useSearch();
  const navigate = useNavigate();
  return (
    <MemberCalendarPage
      identity={identity}
      configured={configured}
      member={member ?? null}
      onPick={(next) =>
        void navigate({
          to: "/workspace/calendar/members",
          search: next ? { member: next } : {},
          resetScroll: false,
        })
      }
    />
  );
}
