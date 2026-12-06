import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import {
  getPageDetail,
  getSearchReport,
  getTrafficInsight,
  getTrafficReport,
} from "@/features/analytics/server/analytics.functions";
import { AnalyticsPage } from "@/features/analytics/pages/analytics-page";
import { analyticsTabs, type AnalyticsTab } from "@/features/analytics/lib/report";
import { trafficViews, type TrafficView } from "@/features/analytics/lib/insights";
import { analyticsPending } from "@/features/workspace/components/route-pending";

const search = z.object({
  days: z
    .union([z.literal(7), z.literal(30), z.literal(90)])
    .catch(30)
    .default(30),
  tab: z.enum(analyticsTabs).optional().catch(undefined),
  view: z.enum(trafficViews).optional().catch(undefined),
  // One page's detail; a path on this site, never a full URL.
  page: z
    .string()
    .max(300)
    .regex(/^\/(?!\/)[^?#\s]*$/)
    .optional()
    .catch(undefined),
});

type Search = { days: 7 | 30 | 90; tab?: AnalyticsTab; view?: TrafficView; page?: string };

export const Route = createFileRoute("/workspace/analytics")({
  validateSearch: (input: Record<string, unknown>): Search => {
    const parsed = search.parse({
      days: input.days === undefined ? undefined : Number(input.days),
      tab: input.tab,
      view: input.view,
      page: input.page,
    });
    // Defaults (traffic, its pages view) stay out of the URL so the plain link is canonical.
    return {
      days: parsed.days,
      ...(parsed.tab && parsed.tab !== "traffic" ? { tab: parsed.tab } : {}),
      ...(parsed.view && parsed.view !== "pages" ? { view: parsed.view } : {}),
      ...(parsed.page ? { page: parsed.page } : {}),
    };
  },
  beforeLoad: () => requireWorkspaceAccess("/workspace/analytics", "member"),
  // Sub-tabs and an opened page change only search params: the summary stays mounted.
  staticData: { stableView: true },
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "網站分析 — HsuLab 網站管理" }] }),
  // The range, the traffic view and an opened page refetch; switching tabs reuses them.
  loaderDeps: ({ search: { days, view, page } }) => ({ days, view: view ?? "pages", page }),
  loader: async ({ deps: { days, view, page } }) => {
    // Both reports feed the key numbers at the top, so both load with the range.
    const [traffic, searchResult, detail] = await Promise.all([
      getTrafficReport({ data: { days } }),
      getSearchReport({ data: { days } }),
      page
        ? getPageDetail({ data: { days, path: page } }).then((result) => ({
            kind: "page" as const,
            result,
          }))
        : getTrafficInsight({ data: { days, view } }).then((result) => ({
            kind: "view" as const,
            result,
          })),
    ]);
    return { days, traffic, search: searchResult, detail };
  },
  pendingComponent: analyticsPending,
  component: Analytics,
});

function Analytics() {
  const { days, traffic, search: searchResult, detail } = Route.useLoaderData();
  const params = Route.useSearch();
  return (
    <AnalyticsPage
      days={days}
      tab={params.tab ?? "traffic"}
      view={params.view ?? "pages"}
      traffic={traffic}
      search={searchResult}
      detail={detail}
    />
  );
}
