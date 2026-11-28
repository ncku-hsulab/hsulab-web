import { Fragment } from "react";
import { ArrowRight } from "lucide-react";
import type { PathsReport, RankedPage } from "@/features/analytics/lib/insights";
import { InfoTip } from "@/features/booking/components/info-tip";
import { RankedList } from "./report-parts";
import { LangTag, PageLabel } from "./page-label";

/** Ranked pages as RankedList rows that open the page's own report. */
export function pageRows(rows: RankedPage[], onPage?: (path: string) => void) {
  return rows.map((row) => ({
    key: row.page.path,
    label: <PageLabel page={row.page} />,
    value: row.value,
    onSelect: onPage ? () => onPage(row.page.path) : undefined,
    selectLabel: `${row.page.label ?? row.page.path}，查看這頁的報表`,
  }));
}

/** 路徑: where visits start and end, and the most common two- and three-page journeys. */
export function PathsView({
  report,
  onPage,
}: {
  report: PathsReport;
  onPage: (path: string) => void;
}) {
  const max = Math.max(1, ...report.journeys.map((journey) => journey.count));
  return (
    <div className="grid grid-cols-1 gap-y-10">
      <div className="grid gap-x-12 gap-y-9 md:grid-cols-2">
        <RankedList
          title="入口頁面"
          info="造訪的第一頁：訪客從這裡進站。"
          unit="次造訪"
          rows={pageRows(report.entries, onPage)}
        />
        <RankedList
          title="離開頁面"
          info="造訪的最後一頁：訪客在這裡離開網站。"
          unit="次造訪"
          rows={pageRows(report.exits, onPage)}
        />
      </div>
      <section className="min-w-0">
        <div className="mb-3 flex min-h-7 items-center gap-1">
          <h3 className="text-[13px] font-medium text-muted-foreground">常見路徑</h3>
          <InfoTip label="常見路徑">
            <p>
              同一次造訪依序看過的前三頁（Umami 的 Journeys
              報表），只列出看了兩頁以上的造訪；只看一頁就離開的造訪算在跳出率。
            </p>
          </InfoTip>
        </div>
        {report.journeys.length ? (
          <ol className="grid grid-cols-1 gap-4">
            {report.journeys.map((journey) => (
              <li
                key={journey.steps.map((step) => step.path).join(">")}
                className="grid min-w-0 grid-cols-1 gap-1.5"
              >
                <div className="flex items-start justify-between gap-3 text-sm">
                  <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                    {journey.steps.map((step, index) => (
                      <Fragment key={`${index}-${step.path}`}>
                        {index > 0 && (
                          <ArrowRight
                            className="size-3.5 shrink-0 text-muted-foreground"
                            aria-label="然後"
                          />
                        )}
                        <span
                          className="inline-flex max-w-[16rem] min-w-0 items-center gap-1"
                          title={step.label ? `${step.label}\n${step.path}` : step.path}
                        >
                          <span className="truncate">
                            {step.label ?? (
                              <span className="font-mono text-[12.5px]">{step.path}</span>
                            )}
                          </span>
                          <LangTag lang={step.lang} />
                        </span>
                      </Fragment>
                    ))}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums">
                    {journey.count.toLocaleString("zh-TW")}
                    <span className="sr-only"> 次造訪</span>
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div
                    className="h-full rounded-full bg-primary/75"
                    style={{ width: `${(journey.count / max) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">這段期間還沒有看兩頁以上的造訪</p>
        )}
      </section>
    </div>
  );
}
