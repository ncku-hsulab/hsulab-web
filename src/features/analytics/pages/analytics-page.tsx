import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useNavigate as useAppNavigate } from "@ncku-hsulab/ui/navigation/link";
import { useDelayedPending } from "@ncku-hsulab/ui/loading";
import { PageHeader } from "@ncku-hsulab/ui/page-layout";
import { Segmented, segmentedPanelId } from "@ncku-hsulab/ui/segmented";
import { ViewTransition } from "@ncku-hsulab/ui/view-transition";
import {
  rangeOptions,
  type AnalyticsTab,
  type RangeDays,
  type SearchReport,
  type TrafficReport,
} from "@/features/analytics/lib/report";
import type { ReportResult } from "@/features/analytics/server/analytics.functions";
import { KeyNumbers } from "@/features/analytics/components/key-numbers";
import { SearchSection } from "@/features/analytics/components/search-section";
import {
  TrafficSection,
  type TrafficDetail,
} from "@/features/analytics/components/traffic-section";
import type { TrafficView } from "@/features/analytics/lib/insights";

const ranges = rangeOptions.map((days) => ({ value: String(days), label: `${days} 天` }));
const tabs: { value: AnalyticsTab; label: string }[] = [
  { value: "traffic", label: "流量" },
  { value: "search", label: "搜尋" },
];

/**
 * 網站分析: the range's key numbers first, then one tab per source — Umami traffic and
 * Search Console search — each with its own detail views. The range applies to both.
 * Traffic views and an opened page live in the URL, so a view can be linked and reloaded.
 */
export function AnalyticsPage({
  days,
  tab,
  view,
  traffic,
  search,
  detail,
}: {
  days: RangeDays;
  tab: AnalyticsTab;
  view: TrafficView;
  traffic: ReportResult<TrafficReport>;
  search: ReportResult<SearchReport>;
  detail: TrafficDetail;
}) {
  const router = useRouter();
  const navigate = useNavigate({ from: "/workspace/analytics" });
  const appNavigate = useAppNavigate();
  // Reflect the latest intent in the controls immediately. The chart, labels and
  // transition key always describe the last complete response until navigation commits.
  const next = useRouterState({
    select: (state) =>
      state.isLoading && state.location.pathname === "/workspace/analytics"
        ? state.location.search
        : undefined,
  });
  const range = next?.days ?? days;
  const requestedView = next ? (next.view ?? "pages") : view;
  const updatingRange = useDelayedPending(range !== days, { minimum: 0 });
  const go = (next: {
    days?: RangeDays;
    tab?: AnalyticsTab;
    view?: TrafficView;
    page?: string | undefined;
  }) =>
    void navigate({
      search: (current) => ({ ...current, ...next }),
      replace: true,
      resetScroll: false,
    });
  // Opening a page is a step forward (its own history entry, from the top); 「所有頁面」 is the
  // app's back to the list it came from (a new entry only when the page was opened directly).
  const openPage = (path: string | null) => {
    if (path !== null)
      return void navigate({
        search: (current) => ({ ...current, page: path }),
        resetScroll: true,
      });
    const list = router.buildLocation({
      from: "/workspace/analytics",
      to: ".",
      search: (current) => ({ ...current, page: undefined }),
    }).href;
    appNavigate(list, { back: true });
  };
  return (
    <>
      <PageHeader
        title="網站分析"
        phoneTitle="large"
        info="公開網站的瀏覽與 Google 搜尋表現；工作區與登入頁不列入統計。期間同時套用到流量與搜尋。"
      />
      {/* The range applies to everything below, so it leads the page (one row, never sideways). */}
      <div className="relative mb-5">
        <Segmented
          label="期間"
          value={String(range)}
          options={ranges}
          onChange={(value) => go({ days: Number(value) as RangeDays })}
        />
        {updatingRange && (
          <output className="absolute left-0 top-full text-xs text-muted-foreground">
            正在更新，仍顯示近 {days} 天資料
          </output>
        )}
      </div>
      <KeyNumbers days={days} traffic={traffic} search={search} />
      <Segmented
        label="資料來源"
        kind="tabs"
        id="analytics-source"
        className="mt-10 mb-7 lg:mt-12"
        value={tab}
        options={tabs}
        onChange={(value) => go({ tab: value })}
      />
      {/* Each source is a sibling: one rises in place of the other. */}
      <ViewTransition viewKey={tab} depth={0}>
        <div role="tabpanel" id={segmentedPanelId("analytics-source", tab)}>
          {tab === "traffic" ? (
            <TrafficSection
              result={traffic}
              detail={detail}
              view={view}
              requestedView={requestedView}
              onView={(next) => go({ view: next, page: undefined })}
              onPage={openPage}
            />
          ) : (
            <SearchSection result={search} />
          )}
        </div>
      </ViewTransition>
    </>
  );
}
