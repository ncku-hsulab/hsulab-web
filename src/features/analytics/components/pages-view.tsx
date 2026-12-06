import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import type { PageRow, PagesReport } from "@/features/analytics/lib/insights";
import { glossary } from "@/features/analytics/lib/glossary";
import { Segmented } from "@ncku-hsulab/ui/segmented";
import { cn } from "@/lib/utils";
import { formatCount, formatDuration, formatPercent } from "./report-parts";
import { PageLabel, pageText } from "./page-label";
import { Hint } from "./charts/hint";
import { InlineBar } from "./charts/ranked-bars";
import { JourneyFlow } from "./charts/journey-flow";

type SortKey = "views" | "visitors" | "averageVisit" | "bounceRate" | "entries" | "exits";

const columns: {
  key: SortKey;
  label: string;
  explain: string;
  format: (row: PageRow) => string;
  /** Counts get a bar behind them; rates and times read as numbers. */
  bar?: boolean;
  /** Hidden on narrow screens. */
  hide?: string;
}[] = [
  {
    key: "views",
    label: "瀏覽",
    explain: glossary.views,
    format: (row) => formatCount(row.views),
    bar: true,
  },
  {
    key: "visitors",
    label: "訪客",
    explain: glossary.visitors,
    format: (row) => formatCount(row.visitors),
    hide: "max-md:hidden",
  },
  {
    key: "averageVisit",
    label: "停留",
    explain: glossary.time,
    format: (row) => (row.averageVisit === null ? "—" : formatDuration(row.averageVisit)),
    hide: "max-sm:hidden",
  },
  {
    key: "bounceRate",
    label: "跳出",
    explain: glossary.bounce,
    format: (row) => (row.bounceRate === null ? "—" : formatPercent(row.bounceRate)),
    // The last column on phones keeps the row's inner padding.
    hide: "max-md:pr-2.5",
  },
  {
    key: "entries",
    label: "入口",
    explain: glossary.entries,
    format: (row) => formatCount(row.entries),
    bar: true,
    hide: "max-md:hidden",
  },
  {
    key: "exits",
    label: "離開",
    explain: glossary.exits,
    format: (row) => formatCount(row.exits),
    bar: true,
    hide: "max-md:hidden",
  },
];

type Panel = "table" | "flow";
const panels: { value: Panel; label: string }[] = [
  { value: "table", label: "所有頁面" },
  { value: "flow", label: "瀏覽路徑" },
];

/**
 * 頁面: every counted page with how visits arrive and leave (入口, 離開 columns), and the
 * common journeys between pages as a flow. A row opens that page's own report.
 */
export function PagesView({
  report,
  onPage,
}: {
  report: PagesReport;
  onPage: (path: string) => void;
}) {
  const [panel, setPanel] = useState<Panel>("table");
  return (
    <div className="grid grid-cols-1 gap-6">
      <Segmented label="頁面明細" value={panel} options={panels} onChange={setPanel} />
      {panel === "table" ? (
        <PagesTable rows={report.pages} onPage={onPage} />
      ) : report.journeys.length ? (
        <section className="min-w-0">
          <p className="mb-4 max-w-xl text-[13px] text-pretty text-muted-foreground">
            同一次造訪依序看過的前三頁。帶狀越粗，走這條路的造訪越多；只看一頁就離開的造訪算在跳出率。
          </p>
          <JourneyFlow journeys={report.journeys} />
        </section>
      ) : (
        <p className="max-w-md text-sm text-pretty text-muted-foreground">
          這段期間還沒有看兩頁以上的造訪。有訪客從一頁點到下一頁後，這裡會畫出他們最常走的路徑。
        </p>
      )}
    </div>
  );
}

function PagesTable({ rows: input, onPage }: { rows: PageRow[]; onPage: (path: string) => void }) {
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({
    key: "views",
    descending: true,
  });
  const rows = [...input].sort((a, b) => {
    const left = a[sort.key] ?? -1;
    const right = b[sort.key] ?? -1;
    return sort.descending ? right - left : left - right;
  });
  if (!rows.length) return <p className="text-sm text-muted-foreground">這段期間沒有瀏覽紀錄</p>;
  const max = Object.fromEntries(
    columns.map((column) => [column.key, Math.max(1, ...rows.map((row) => row[column.key] ?? 0))]),
  ) as Record<SortKey, number>;
  return (
    <div className="min-w-0">
      <table className="w-full table-fixed border-separate border-spacing-y-0.5 text-sm">
        <caption className="sr-only">
          各頁面的瀏覽、訪客、停留、跳出、入口與離開；按欄名排序
        </caption>
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="pb-2 pl-2.5 font-normal">
              頁面 <span className="tabular-nums">· {rows.length}</span>
            </th>
            {columns.map((column) => {
              const active = sort.key === column.key;
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={active ? (sort.descending ? "descending" : "ascending") : "none"}
                  aria-label={column.label}
                  className={cn(
                    "pb-2 text-right font-normal last:pr-2.5",
                    column.key === "averageVisit"
                      ? "w-[5.25rem]"
                      : column.bar
                        ? "w-[4.5rem]"
                        : "w-14",
                    column.hide,
                  )}
                >
                  <Hint content={`${column.explain}（點一下排序）`}>
                    <button
                      type="button"
                      onClick={() =>
                        setSort({ key: column.key, descending: active ? !sort.descending : true })
                      }
                      className={cn(
                        "-mr-1 inline-flex h-7 cursor-help items-center gap-0.5 rounded-md px-1 underline decoration-current/30 decoration-dotted underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                        active && "text-foreground",
                      )}
                    >
                      {column.label}
                      {active &&
                        (sort.descending ? (
                          <ArrowDown className="size-3" aria-hidden />
                        ) : (
                          <ArrowUp className="size-3" aria-hidden />
                        ))}
                    </button>
                  </Hint>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map((row, index) => (
            <tr key={row.page.path} className="group">
              <td className="rounded-l-xl py-1 pr-2 pl-0.5 group-hover:bg-muted/55">
                <button
                  type="button"
                  onClick={() => onPage(row.page.path)}
                  aria-label={`${pageText(row.page)}，查看這頁的報表`}
                  className="flex w-full min-w-0 items-center gap-1 rounded-lg px-2 py-1 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  <PageLabel page={row.page} layout="stack" className="flex-1" />
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                    aria-hidden
                  />
                </button>
              </td>
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(
                    "relative py-1 pl-2 text-right group-hover:bg-muted/55 last:rounded-r-xl last:pr-2.5",
                    column.hide,
                    sort.key === column.key && "font-medium",
                  )}
                >
                  {column.bar && (
                    <InlineBar
                      share={(row[column.key] ?? 0) / max[column.key]}
                      index={index}
                      align="right"
                      className="inset-y-1.5 bg-[#2b7a52]/[0.16] group-hover:bg-[#2b7a52]/[0.28]"
                    />
                  )}
                  <span className="relative pr-1">{column.format(row)}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
