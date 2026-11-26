import type { SearchReport, SearchRow } from "@/features/analytics/lib/report";
import type { ReportResult } from "@/features/analytics/server/analytics.functions";
import { formatTaipei } from "@/features/workspace/lib/format-date";
import {
  formatCount,
  formatPercent,
  MetricRow,
  SectionHeading,
  SectionNotice,
} from "./report-parts";
import { Code } from "./traffic-section";
import { TrendChart } from "./trend-chart";

/** Google Search Console performance for the selected range, plus sitemap status. */
export function SearchSection({ result }: { result: ReportResult<SearchReport> }) {
  return (
    <section aria-labelledby="analytics-search">
      <SectionHeading id="analytics-search" title="搜尋表現" source="Google Search Console" />
      {result.state === "ready" ? (
        <SearchReportView report={result.report} />
      ) : result.state === "unconfigured" ? (
        <SectionNotice title="尚未連接 Search Console">
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              在 Search Console 以 DNS TXT 記錄（Cloudflare）驗證「網域」資源{" "}
              <Code>hsulab.net</Code>。
            </li>
            <li>在 Google Cloud 建立服務帳號並啟用 Search Console API，下載 JSON 金鑰。</li>
            <li>
              在 Search Console 的「設定 → 使用者和權限」把服務帳號 email 加為「受限」使用者。
            </li>
            <li>
              把金鑰放進網站 Secret 的 <Code>GSC_SERVICE_ACCOUNT_JSON</Code>，並設定{" "}
              <Code>GSC_SITE_URL=sc-domain:hsulab.net</Code>，重新啟動網站。
            </li>
          </ol>
          <p>
            缺少：
            {result.missing.map((name, index) => (
              <span key={name}>
                {index ? "、" : ""}
                <Code>{name}</Code>
              </span>
            ))}
            。詳細步驟見 <Code>docs/ANALYTICS.md</Code>。
          </p>
        </SectionNotice>
      ) : result.state === "unavailable" ? (
        <SectionNotice title="暫時讀不到 Search Console 資料">
          <p>
            請確認服務帳號已加入 Search Console 資源、Search Console API 已啟用，且{" "}
            <Code>GSC_SITE_URL</Code> 與資源名稱完全一致；稍後重新整理即可。
          </p>
        </SectionNotice>
      ) : (
        <SectionNotice title="需要網站管理權限">
          <p>請以網站管理員帳號登入後再查看。</p>
        </SectionNotice>
      )}
    </section>
  );
}

function SearchReportView({ report }: { report: SearchReport }) {
  const { totals } = report;
  return (
    <>
      <MetricRow
        metrics={[
          { label: "點擊", value: formatCount(totals.clicks) },
          { label: "曝光", value: formatCount(totals.impressions) },
          { label: "點閱率", value: formatPercent(totals.ctr) },
          { label: "平均排名", value: totals.position ? totals.position.toFixed(1) : "—" },
        ]}
      />
      <TrendChart
        label={`近 ${report.days} 天每日搜尋曝光長條圖`}
        unit="次曝光"
        points={report.daily.map((day) => ({
          day: day.day,
          value: day.impressions,
          detail: `${day.clicks.toLocaleString("zh-TW")} 次點擊`,
        }))}
      />
      <div className="mt-8 grid gap-x-10 gap-y-8 xl:grid-cols-2">
        <SearchTable title="熱門搜尋字詞" rows={report.queries} keyLabel="字詞" />
        <SearchTable title="搜尋結果中的頁面" rows={report.pages} keyLabel="頁面" page />
      </div>
      {report.sitemaps.length > 0 && (
        <section className="mt-8">
          <h3 className="mb-3 text-[13px] font-medium text-muted-foreground">Sitemap</h3>
          <ul className="grid gap-2 text-sm">
            {report.sitemaps.map((sitemap) => (
              <li
                key={sitemap.path}
                className="flex flex-wrap items-baseline justify-between gap-x-4"
              >
                <span className="min-w-0 truncate">{sitemap.path}</span>
                <span className="text-muted-foreground tabular-nums">
                  {sitemap.isPending
                    ? "等待 Google 讀取"
                    : sitemap.lastDownloaded
                      ? `${formatTaipei(new Date(sitemap.lastDownloaded), "short")} 讀取`
                      : "尚未讀取"}
                  {` · ${sitemap.submitted.toLocaleString("zh-TW")} 個網址`}
                  {sitemap.errors ? ` · ${sitemap.errors} 個錯誤` : ""}
                  {sitemap.warnings ? ` · ${sitemap.warnings} 個警告` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="mt-6 text-xs text-muted-foreground">
        Search Console 的資料通常延遲 2–3 天，最近幾天的數字仍會變動。
      </p>
    </>
  );
}

function pagePath(url: string) {
  try {
    const parsed = new URL(url);
    return decodeURI(parsed.pathname + parsed.search) || "/";
  } catch {
    return url;
  }
}

function SearchTable({
  title,
  rows,
  keyLabel,
  page = false,
}: {
  title: string;
  rows: SearchRow[];
  keyLabel: string;
  page?: boolean;
}) {
  return (
    <section className="min-w-0">
      <h3 className="mb-3 text-[13px] font-medium text-muted-foreground">{title}</h3>
      {rows.length ? (
        <table className="w-full table-fixed text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="pb-2 font-normal">
                {keyLabel}
              </th>
              <th scope="col" className="w-14 pb-2 text-right font-normal">
                點擊
              </th>
              <th scope="col" className="w-16 pb-2 text-right font-normal">
                曝光
              </th>
              <th scope="col" className="w-16 pb-2 text-right font-normal max-sm:hidden">
                點閱率
              </th>
              <th scope="col" className="w-14 pb-2 text-right font-normal">
                排名
              </th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((row) => (
              <tr key={row.key}>
                <td className="truncate py-1.5 pr-3" title={row.key}>
                  {page ? pagePath(row.key) : row.key}
                </td>
                <td className="py-1.5 text-right">{formatCount(row.clicks)}</td>
                <td className="py-1.5 text-right">{formatCount(row.impressions)}</td>
                <td className="py-1.5 text-right max-sm:hidden">{formatPercent(row.ctr)}</td>
                <td className="py-1.5 text-right">{row.position.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-muted-foreground">這段期間沒有搜尋資料</p>
      )}
    </section>
  );
}
