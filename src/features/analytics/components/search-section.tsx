import { useState } from "react";
import type { SearchReport, SearchRow } from "@/features/analytics/lib/report";
import type { ReportResult } from "@/features/analytics/server/analytics.functions";
import { Segmented } from "@/features/workspace/components/segmented";
import { formatTaipei } from "@/features/workspace/lib/format-date";
import {
  Code,
  formatCount,
  formatPercent,
  MetricRow,
  SectionNotice,
  SourceNote,
} from "./report-parts";
import { TrendChart } from "./trend-chart";
import { PageLabel } from "./page-label";
import { Term } from "./charts/hint";
import { InlineBar } from "./charts/ranked-bars";

/** The 搜尋 tab: Google Search Console performance for the range, plus sitemap status. */
export function SearchSection({ result }: { result: ReportResult<SearchReport> }) {
  return (
    <section aria-label="搜尋">
      {result.state === "ready" ? (
        <SearchReportView report={result.report} />
      ) : result.state === "unconfigured" ? (
        <SectionNotice
          title="尚未連接 Search Console"
          summary="網站還沒有讀取 Google 搜尋成效的權限。"
          setup={
            <>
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
            </>
          }
        />
      ) : result.state === "unavailable" ? (
        <SectionNotice
          title="暫時讀不到 Search Console 資料"
          summary={
            <>
              請確認服務帳號已加入 Search Console 資源、Search Console API 已啟用，且{" "}
              <Code>GSC_SITE_URL</Code> 與資源名稱完全一致；稍後重新整理即可。
            </>
          }
        />
      ) : (
        <SectionNotice title="需要網站管理權限" summary={<>請以網站管理員帳號登入後再查看。</>} />
      )}
    </section>
  );
}

type SearchView = "queries" | "pages" | "sitemaps";

function SearchReportView({ report }: { report: SearchReport }) {
  const { totals } = report;
  const [view, setView] = useState<SearchView>("queries");
  const views: { value: SearchView; label: string }[] = [
    { value: "queries", label: "搜尋字詞" },
    { value: "pages", label: "頁面" },
    ...(report.sitemaps.length ? [{ value: "sitemaps" as const, label: "Sitemap" }] : []),
  ];
  return (
    <>
      <MetricRow
        metrics={[
          {
            label: "點閱率",
            value: totals.ctr,
            format: formatPercent,
            explain: "點閱率：搜尋結果出現本站時，被點進來的比例（點擊 ÷ 曝光）。",
          },
          {
            label: "平均排名",
            value: totals.position,
            format: (value) => (value ? value.toFixed(1) : "—"),
            explain: "平均排名：本站在 Google 搜尋結果中的平均名次，1 是第一個結果；越小越好。",
          },
        ]}
      />
      <TrendChart
        label={`近 ${report.days} 天每日搜尋曝光與點擊`}
        primary="曝光"
        secondary="點擊"
        points={report.daily.map((day) => ({
          day: day.day,
          value: day.impressions,
          secondary: day.clicks,
        }))}
      />
      <Segmented
        label="搜尋明細"
        variant="plain"
        className="mt-10 mb-5"
        value={view}
        options={views}
        onChange={setView}
      />
      {view === "queries" ? (
        <SearchTable title="熱門搜尋字詞" rows={report.queries} keyLabel="字詞" />
      ) : view === "pages" ? (
        <SearchTable title="搜尋結果中的頁面" rows={report.pages} keyLabel="頁面" page />
      ) : (
        <Sitemaps sitemaps={report.sitemaps} />
      )}
      <SourceNote source="Google Search Console">
        資料通常延遲 2–3 天，最近幾天的數字仍會變動。
      </SourceNote>
    </>
  );
}

function Sitemaps({ sitemaps }: { sitemaps: SearchReport["sitemaps"] }) {
  return (
    <section className="min-w-0">
      <h3 className="sr-only">Sitemap</h3>
      <ul className="grid gap-3 text-sm">
        {sitemaps.map((sitemap) => (
          <li key={sitemap.path} className="grid min-w-0 gap-0.5">
            <span className="truncate font-mono text-[13px]" title={sitemap.path}>
              {sitemap.path}
            </span>
            <span className="text-[13px] text-muted-foreground tabular-nums">
              {sitemap.isPending
                ? "等待 Google 讀取"
                : sitemap.lastDownloaded
                  ? `${formatTaipei(new Date(sitemap.lastDownloaded), "short")} 讀取`
                  : "尚未讀取"}
              {` · ${sitemap.submitted.toLocaleString("zh-TW")} 個網址`}
              {sitemap.errors ? (
                <span className="text-destructive">{` · ${sitemap.errors} 個錯誤`}</span>
              ) : null}
              {sitemap.warnings ? (
                <span className="text-warning">{` · ${sitemap.warnings} 個警告`}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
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
  const maxClicks = Math.max(1, ...rows.map((row) => row.clicks));
  const maxImpressions = Math.max(1, ...rows.map((row) => row.impressions));
  return (
    <section className="min-w-0">
      <h3 className="sr-only">{title}</h3>
      {rows.length ? (
        <table className="w-full table-fixed text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="pb-2 font-normal">
                {keyLabel}
                <span className="tabular-nums"> · 前 {rows.length} 名</span>
              </th>
              <th scope="col" className="w-16 pb-2 text-right font-normal">
                <Term label="點擊" explain="在 Google 搜尋結果中點進本站的次數。" />
              </th>
              <th scope="col" className="w-16 pb-2 text-right font-normal">
                <Term label="曝光" explain="出現在 Google 搜尋結果中的次數，不論有沒有被點。" />
              </th>
              <th scope="col" className="w-16 pb-2 text-right font-normal max-sm:hidden">
                <Term label="點閱率" explain="點擊 ÷ 曝光。" />
              </th>
              <th scope="col" className="w-14 pb-2 text-right font-normal">
                <Term label="排名" explain="平均名次，1 是第一個結果；越小越好。" />
              </th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((row, index) => (
              <tr key={row.key}>
                <td className="py-2 pr-3" title={page ? pagePath(row.key) : row.key}>
                  {row.page ? (
                    <PageLabel page={row.page} layout="stack" />
                  ) : (
                    <span className="block truncate">{page ? pagePath(row.key) : row.key}</span>
                  )}
                </td>
                <td className="relative py-2 text-right">
                  <InlineBar
                    share={row.clicks / maxClicks}
                    index={index}
                    align="right"
                    className="inset-y-1.5 bg-[#2b7a52]/[0.16]"
                  />
                  <span className="relative pr-1">{formatCount(row.clicks)}</span>
                </td>
                <td className="relative py-2 text-right">
                  <InlineBar
                    share={row.impressions / maxImpressions}
                    index={index}
                    align="right"
                    className="inset-y-1.5 bg-[#2b7a52]/[0.16]"
                  />
                  <span className="relative pr-1">{formatCount(row.impressions)}</span>
                </td>
                <td className="py-2 text-right max-sm:hidden">{formatPercent(row.ctr)}</td>
                <td className="py-2 text-right">{row.position.toFixed(1)}</td>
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
