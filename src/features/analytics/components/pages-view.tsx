import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import type { PageRow, PagesReport } from "@/features/analytics/lib/insights";
import { InfoTip } from "@/features/booking/components/info-tip";
import { cn } from "@/lib/utils";
import { formatCount, formatDuration, formatPercent } from "./report-parts";
import { PageLabel } from "./page-label";

type SortKey = "views" | "visitors" | "averageVisit" | "bounceRate" | "entries" | "exits";

const columns: {
  key: SortKey;
  label: string;
  format: (row: PageRow) => string;
  /** Hidden on narrow screens: "md" below tablets, "sm" on phones too. */
  hide?: string;
}[] = [
  { key: "views", label: "瀏覽", format: (row) => formatCount(row.views) },
  {
    key: "visitors",
    label: "訪客",
    format: (row) => formatCount(row.visitors),
    hide: "max-md:hidden",
  },
  {
    key: "averageVisit",
    label: "停留",
    format: (row) => (row.averageVisit === null ? "—" : formatDuration(row.averageVisit)),
    // Phones keep the page name readable; the page's own report shows its time.
    hide: "max-sm:hidden",
  },
  {
    key: "bounceRate",
    label: "跳出",
    format: (row) => (row.bounceRate === null ? "—" : formatPercent(row.bounceRate)),
  },
  {
    key: "entries",
    label: "入口",
    format: (row) => formatCount(row.entries),
    hide: "max-md:hidden",
  },
  { key: "exits", label: "離開", format: (row) => formatCount(row.exits), hide: "max-md:hidden" },
];

/** 頁面: every counted page by name, sortable; a row opens that page's own report. */
export function PagesView({
  report,
  onPage,
}: {
  report: PagesReport;
  onPage: (path: string) => void;
}) {
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({
    key: "views",
    descending: true,
  });
  const rows = [...report.pages].sort((a, b) => {
    const left = a[sort.key] ?? -1;
    const right = b[sort.key] ?? -1;
    return sort.descending ? right - left : left - right;
  });
  if (!rows.length) return <p className="text-sm text-muted-foreground">這段期間沒有瀏覽紀錄</p>;
  return (
    <section className="min-w-0">
      <div className="mb-2 flex items-center gap-1">
        <h3 className="text-[13px] font-medium text-muted-foreground">
          頁面 <span className="tabular-nums">· 前 {rows.length} 名</span>
        </h3>
        <InfoTip label="頁面數字怎麼算">
          <p>瀏覽是這頁被看了幾次；訪客是看過這頁的不重複訪客。</p>
          <p className="mt-2">
            停留與跳出以「包含這頁的造訪」計算：Umami
            不分開記錄每一頁的停留時間，所以停留是這些造訪的平均長度，跳出是其中只看一頁就離開的比例。
          </p>
          <p className="mt-2">
            入口是從這頁進站的造訪；離開是在這頁結束的造訪。點一頁可看它的每日趨勢、閱讀完成度與載入速度。
          </p>
        </InfoTip>
      </div>
      <table className="w-full table-fixed text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="pb-2 font-normal">
              <span className="sr-only">頁面</span>
            </th>
            {columns.map((column) => {
              const active = sort.key === column.key;
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={active ? (sort.descending ? "descending" : "ascending") : "none"}
                  className={cn(
                    "pb-2 text-right font-normal",
                    column.key === "averageVisit" ? "w-[4.75rem]" : "w-14",
                    column.hide,
                  )}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSort({ key: column.key, descending: active ? !sort.descending : true })
                    }
                    className={cn(
                      "-mr-1 inline-flex h-7 items-center gap-0.5 rounded-md px-1 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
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
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map((row) => (
            <tr key={row.page.path} className="group">
              <td className="py-1.5 pr-3">
                <button
                  type="button"
                  onClick={() => onPage(row.page.path)}
                  className="-mx-2 flex w-[calc(100%+1rem)] min-w-0 items-center gap-1 rounded-lg px-2 py-1 text-left group-hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <PageLabel page={row.page} layout="stack" className="flex-1" />
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                    aria-hidden
                  />
                  <span className="sr-only">，查看這頁的報表</span>
                </button>
              </td>
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(
                    "py-1.5 text-right",
                    column.hide,
                    sort.key === column.key && "font-medium",
                  )}
                >
                  {column.format(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
