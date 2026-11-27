import { useNavigate } from "@tanstack/react-router";
import { Page, PageHeader } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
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
import { TrafficSection } from "@/features/analytics/components/traffic-section";

const ranges = rangeOptions.map((days) => ({ value: String(days), label: `${days} 天` }));
const tabs: { value: AnalyticsTab; label: string }[] = [
  { value: "traffic", label: "流量" },
  { value: "search", label: "搜尋" },
];

/**
 * 網站分析: the range's key numbers first, then one tab per source — Umami traffic and
 * Search Console search — each with its own detail views. The range applies to both.
 */
export function AnalyticsPage({
  days,
  tab,
  traffic,
  search,
}: {
  days: RangeDays;
  tab: AnalyticsTab;
  traffic: ReportResult<TrafficReport>;
  search: ReportResult<SearchReport>;
}) {
  const navigate = useNavigate({ from: "/workspace/analytics" });
  const go = (next: { days?: RangeDays; tab?: AnalyticsTab }) =>
    void navigate({
      search: (current) => ({ ...current, ...next }),
      replace: true,
      resetScroll: false,
    });
  return (
    <Page>
      <PageHeader
        title="網站分析"
        description="公開網站的瀏覽與 Google 搜尋表現；工作區與登入頁不列入統計。"
        actions={
          <Segmented
            label="期間"
            value={String(days)}
            options={ranges}
            onChange={(value) => go({ days: Number(value) as RangeDays })}
          />
        }
      />
      <KeyNumbers days={days} traffic={traffic} search={search} />
      <Segmented
        label="資料來源"
        className="mt-10 mb-7 lg:mt-12"
        value={tab}
        options={tabs}
        onChange={(value) => go({ tab: value })}
      />
      {tab === "traffic" ? <TrafficSection result={traffic} /> : <SearchSection result={search} />}
    </Page>
  );
}
