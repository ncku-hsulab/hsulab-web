import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { getSearchReport, getTrafficReport } from "@/features/analytics/server/analytics.functions";
import { AnalyticsPage } from "@/features/analytics/pages/analytics-page";

const search = z.object({
  days: z
    .union([z.literal(7), z.literal(30), z.literal(90)])
    .catch(30)
    .default(30),
});

export const Route = createFileRoute("/workspace/analytics")({
  validateSearch: (input: Record<string, unknown>) =>
    search.parse({ days: input.days === undefined ? undefined : Number(input.days) }),
  beforeLoad: () => requireWorkspaceAccess("/workspace/analytics", "editor"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "網站分析 — HsuLab 網站管理" }] }),
  loaderDeps: ({ search: { days } }) => ({ days }),
  loader: async ({ deps: { days } }) => {
    const [traffic, searchResult] = await Promise.all([
      getTrafficReport({ data: { days } }),
      getSearchReport({ data: { days } }),
    ]);
    return { days, traffic, search: searchResult };
  },
  component: Analytics,
});

function Analytics() {
  const { days, traffic, search: searchResult } = Route.useLoaderData();
  return <AnalyticsPage days={days} traffic={traffic} search={searchResult} />;
}
