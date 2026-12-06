import { useNavigate } from "@tanstack/react-router";
import { PageHeader } from "@ncku-hsulab/ui/page-layout";
import { Segmented, segmentedPanelId } from "@ncku-hsulab/ui/segmented";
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
  const navigate = useNavigate({ from: "/workspace/analytics" });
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
  // Opening a page is a step forward (its own history entry, from the top); 「所有頁面」
  // replaces it, so Back then leaves the analytics page as usual.
  const openPage = (path: string | null) =>
    void navigate({
      search: (current) => ({ ...current, page: path ?? undefined }),
      replace: path === null,
      resetScroll: true,
    });
  return (
    <>
      <PageHeader
        title="網站分析"
        phoneTitle="large"
        info="公開網站的瀏覽與 Google 搜尋表現；工作區與登入頁不列入統計。期間同時套用到流量與搜尋。"
      />
      {/* The range applies to everything below, so it leads the page (one row, never sideways). */}
      <Segmented
        label="期間"
        className="mb-5"
        value={String(days)}
        options={ranges}
        onChange={(value) => go({ days: Number(value) as RangeDays })}
      />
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
      <div role="tabpanel" id={segmentedPanelId("analytics-source", tab)}>
        {tab === "traffic" ? (
          <TrafficSection
            result={traffic}
            detail={detail}
            view={view}
            onView={(next) => go({ view: next, page: undefined })}
            onPage={openPage}
          />
        ) : (
          <SearchSection result={search} />
        )}
      </div>
    </>
  );
}
