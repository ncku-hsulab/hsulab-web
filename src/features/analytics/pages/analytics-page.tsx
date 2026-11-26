import { useNavigate } from "@tanstack/react-router";
import { Page, PageHeader } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
import {
  rangeOptions,
  type RangeDays,
  type SearchReport,
  type TrafficReport,
} from "@/features/analytics/lib/report";
import type { ReportResult } from "@/features/analytics/server/analytics.functions";
import { SearchSection } from "@/features/analytics/components/search-section";
import { TrafficSection } from "@/features/analytics/components/traffic-section";

const ranges = rangeOptions.map((days) => ({ value: String(days), label: `${days} 天` }));

/** Traffic (Umami) and search performance (Search Console) for one selectable range. */
export function AnalyticsPage({
  days,
  traffic,
  search,
}: {
  days: RangeDays;
  traffic: ReportResult<TrafficReport>;
  search: ReportResult<SearchReport>;
}) {
  const navigate = useNavigate();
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
            onChange={(value) =>
              void navigate({
                to: "/workspace/analytics",
                search: { days: Number(value) as RangeDays },
                replace: true,
              })
            }
          />
        }
      />
      <div className="grid gap-14 max-lg:mt-4">
        <TrafficSection result={traffic} />
        <SearchSection result={search} />
      </div>
    </Page>
  );
}
