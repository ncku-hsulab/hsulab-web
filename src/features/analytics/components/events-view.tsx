import type { EventsReport } from "@/features/analytics/lib/insights";
import type { Ranked } from "@/features/analytics/lib/report";
import { foldOther } from "@/features/analytics/lib/chart-colors";
import { formatCount, ViewGroup } from "./report-parts";
import { ReadFunnelChart } from "./read-funnel";
import { PageLabel, pageText } from "./page-label";
import { CountUp } from "./charts/count-up";
import { Hint } from "./charts/hint";
import { ProportionBar } from "./charts/proportion";
import { ChartTitle, InlineBar, RankedBars, type RankedRow } from "./charts/ranked-bars";
import { HostBadge, Sparkline } from "./charts/small-charts";

/** The key actions, in the order a visitor meets them, with what each one counts. */
const actions = [
  {
    name: "open",
    label: "開啟內容",
    explain: "點開成果、成員或文章（成果多半開在對話框，不會有新的頁面瀏覽）。",
  },
  { name: "outbound", label: "外部連結", explain: "點往其他網站：DOI、GitHub、出版社等。" },
  { name: "download", label: "下載", explain: "點選 PDF、簡報、引用檔或品牌素材等檔案。" },
  { name: "share", label: "複製引用", explain: "複製文章連結、APA 或 BibTeX 引用。" },
  { name: "search", label: "站內搜尋", explain: "使用站內搜尋（只記錄結果多寡，不記錄字詞）。" },
  { name: "language", label: "切換語言", explain: "在中文與英文之間切換。" },
  { name: "contact", label: "聯絡", explain: "點選 email 或電話（不記錄是哪個地址）。" },
  { name: "booking", label: "預約", explain: "點往預約頁的連結。" },
] as const;

const valueNames: Record<string, string> = {
  publication: "成果",
  member: "成員",
  news: "消息",
  blog: "文章",
  series: "系列",
  page: "頁面",
  link: "文章連結",
  apa: "APA",
  bibtex: "BibTeX",
  "0": "沒有結果",
  "1-9": "1–9 筆",
  "10+": "10 筆以上",
  zh: "切到中文",
  en: "切到英文",
  email: "Email",
  phone: "電話",
};

const split = (rows: Ranked[]) =>
  foldOther(
    rows.map((row) => ({
      key: row.label,
      label: valueNames[row.label] ?? row.label,
      value: row.value,
    })),
  );

const pageRows = (rows: EventsReport["opens"], onPage: (path: string) => void): RankedRow[] =>
  rows.map((row) => ({
    key: row.page.path,
    text: pageText(row.page),
    label: <PageLabel page={row.page} />,
    value: row.value,
    onSelect: () => onPage(row.page.path),
  }));

const hostOf = (link: string) => link.split("/")[0] ?? link;

/**
 * 互動: what visitors did besides reading pages. Key actions as cards with their daily
 * line; reading as a funnel and per item; where outbound clicks and downloads went and
 * from which pages; how each action splits.
 */
export function EventsView({
  report,
  onPage,
}: {
  report: EventsReport;
  onPage: (path: string) => void;
}) {
  const total = (name: string) => report.totals.find((row) => row.label === name)?.value ?? 0;
  const series = (name: string) =>
    report.series.find((row) => row.name === name)?.days.map((day) => day.value) ?? [];
  const nothing = report.totals.length === 0;
  return (
    <div className="grid grid-cols-1 gap-y-14">
      {nothing && (
        <p className="max-w-xl rounded-2xl bg-muted/45 px-5 py-4 text-sm text-pretty text-muted-foreground">
          這段期間還沒有互動紀錄。公開網站上的點擊會出現在這裡：開啟成果或成員、外部連結與下載、複製引用、搜尋、切換語言，以及文章讀到哪裡。
        </p>
      )}
      <section aria-label="重要動作" className="min-w-0">
        <ul className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-4">
          {actions.map((action, index) => {
            const count = total(action.name);
            const values = series(action.name);
            const peak = Math.max(0, ...values);
            return (
              <li key={action.name} className="min-w-0">
                <Hint
                  content={`${action.explain} 這段期間 ${count.toLocaleString("zh-TW")} 次${peak ? `，單日最多 ${peak} 次` : ""}。`}
                >
                  <button
                    type="button"
                    className="grid w-full cursor-default gap-1 rounded-xl text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:outline-none"
                  >
                    <span className="text-[12.5px] text-muted-foreground underline decoration-current/30 decoration-dotted underline-offset-4">
                      {action.label}
                    </span>
                    <span className="text-2xl font-semibold tracking-tight">
                      <CountUp value={count} format={formatCount} />
                    </span>
                    <Sparkline
                      key={`${action.name}-${index}`}
                      values={values}
                      className={count ? "h-8 w-full" : "h-8 w-full opacity-30"}
                    />
                  </button>
                </Hint>
              </li>
            );
          })}
        </ul>
      </section>
      <ViewGroup title="閱讀">
        <ReadFunnelChart funnel={report.read} />
        <ReadingList report={report} onPage={onPage} />
      </ViewGroup>
      <ViewGroup title="外部連結與下載">
        <RankedBars
          title="點出去的連結"
          info="點往其他網站的連結，只記錄主機與路徑，不含查詢參數。"
          unit="次"
          empty="這段期間沒有人點外部連結。點 DOI、GitHub 或出版社連結後會出現在這裡。"
          rows={report.outbound.map((row) => ({
            key: row.label,
            text: row.label,
            label: <span className="font-mono text-[12.5px]">{row.label}</span>,
            lead: <HostBadge host={hostOf(row.label)} />,
            value: row.value,
          }))}
        />
        <RankedBars
          title="從哪些頁面點出去"
          unit="次"
          empty="有外部連結點擊後，這裡列出它們所在的頁面。"
          rows={pageRows(report.outboundSources, onPage)}
        />
        <RankedBars
          title="下載"
          info="PDF、簡報、引用檔、品牌素材等檔案。"
          unit="次"
          empty="這段期間沒有下載。"
          rows={report.downloads.map((row) => ({
            key: row.label,
            text: row.label,
            label: <span className="font-mono text-[12.5px]">{row.label}</span>,
            lead: <HostBadge host={row.label.startsWith("/") ? "hsulab" : hostOf(row.label)} />,
            value: row.value,
          }))}
        />
      </ViewGroup>
      <ViewGroup title="動作細節">
        <RankedBars
          title="開啟的內容"
          info="從列表、卡片或文中連結點開的成果、成員與文章。"
          unit="次"
          empty="這段期間沒有人點開成果、成員或文章。"
          rows={pageRows(report.opens, onPage)}
        />
        <div className="grid min-w-0 content-start gap-10">
          <ProportionBar title="開啟的類型" unit="次" slices={split(report.openTypes)} empty="—" />
          <ProportionBar
            title="複製的格式"
            unit="次"
            slices={split(report.shares)}
            empty="這段期間沒有人複製連結或引用。"
          />
        </div>
        <div className="grid min-w-0 content-start gap-10">
          <ProportionBar
            title="站內搜尋的結果"
            info="只記錄搜尋結果的多寡，不記錄搜尋的字詞。「沒有結果」多，代表訪客找的東西網站上沒有。"
            unit="次"
            slices={split(report.searches)}
            empty="這段期間沒有人使用站內搜尋。"
          />
          <ProportionBar
            title="切換語言"
            unit="次"
            slices={split(report.languages)}
            empty="這段期間沒有人切換語言。"
          />
          {report.contacts.length > 0 && (
            <ProportionBar title="聯絡方式" unit="次" slices={split(report.contacts)} />
          )}
        </div>
      </ViewGroup>
    </div>
  );
}

/** Items readers started, with how many finished: the bar behind shows the finish rate. */
function ReadingList({ report, onPage }: { report: EventsReport; onPage: (path: string) => void }) {
  return (
    <section className="min-w-0">
      <ChartTitle
        title="讀得最多的內容"
        info="開始閱讀（讀到 1/4）與讀完的次數；底色是讀完的比例。"
      />
      {report.reading.length ? (
        <ul className="grid grid-cols-1 gap-0.5">
          {report.reading.map((row, index) => {
            const rate = row.started ? Math.min(1, row.finished / row.started) : 0;
            return (
              <li key={row.page.path} className="min-w-0">
                <Hint
                  content={`${pageText(row.page)}：${row.started} 次開始閱讀，${row.finished} 次讀完（${Math.round(rate * 100)}%）· 點選查看這頁`}
                >
                  <button
                    type="button"
                    onClick={() => onPage(row.page.path)}
                    className="group relative flex min-h-9 w-full min-w-0 items-center gap-3 rounded-lg px-2.5 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <InlineBar
                      share={rate}
                      index={index}
                      className="group-hover:bg-[#2b7a52]/[0.24]"
                    />
                    <span className="relative min-w-0 flex-1">
                      <PageLabel page={row.page} />
                    </span>
                    <span className="relative shrink-0 text-xs text-muted-foreground tabular-nums">
                      <span className="text-sm font-medium text-foreground">
                        {Math.round(rate * 100)}%
                      </span>{" "}
                      讀完 · {row.started}
                    </span>
                  </button>
                </Hint>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-pretty text-muted-foreground">
          有人開始閱讀後，這裡列出讀得最多的文章與成果，以及讀完的比例。
        </p>
      )}
    </section>
  );
}
