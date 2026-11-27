import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { getSearchReport, getTrafficReport } from "@/features/analytics/server/analytics.functions";
import { AnalyticsPage } from "@/features/analytics/pages/analytics-page";
import { analyticsTabs, type AnalyticsTab } from "@/features/analytics/lib/report";

const search = z.object({
  days: z
    .union([z.literal(7), z.literal(30), z.literal(90)])
    .catch(30)
    .default(30),
  tab: z.enum(analyticsTabs).optional().catch(undefined),
});

export const Route = createFileRoute("/workspace/analytics")({
  validateSearch: (input: Record<string, unknown>): { days: 7 | 30 | 90; tab?: AnalyticsTab } => {
    const parsed = search.parse({
      days: input.days === undefined ? undefined : Number(input.days),
      tab: input.tab,
    });
    // Traffic is the default tab; leaving it out of the URL keeps the plain link canonical.
    return parsed.tab && parsed.tab !== "traffic"
      ? { days: parsed.days, tab: parsed.tab }
      : { days: parsed.days };
  },
  beforeLoad: () => requireWorkspaceAccess("/workspace/analytics", "editor"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "網站分析 — HsuLab 網站管理" }] }),
  // Only the range refetches; switching tabs reuses what is loaded.
  loaderDeps: ({ search: { days } }) => ({ days }),
  loader: async ({ deps: { days } }) => {
    // Both reports feed the key numbers at the top, so both load with the range.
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
  const tab = Route.useSearch().tab ?? "traffic";
  return <AnalyticsPage days={days} tab={tab} traffic={traffic} search={searchResult} />;
}
