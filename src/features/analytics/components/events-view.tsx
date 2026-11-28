import type { EventsReport } from "@/features/analytics/lib/insights";
import type { Ranked } from "@/features/analytics/lib/report";
import { RankedList, ViewGroup } from "./report-parts";
import { ReadFunnelChart } from "./read-funnel";
import { pageRows } from "./paths-view";

const eventNames: Record<string, string> = {
  outbound: "外部連結",
  download: "下載檔案",
  open: "開啟成果、成員或文章",
  share: "複製連結或引用",
  search: "站內搜尋",
  language: "切換語言",
  contact: "點選 email／電話",
  booking: "點選預約",
  read: "閱讀進度",
};

const valueNames: Record<string, string> = {
  publication: "成果",
  member: "成員",
  news: "消息",
  blog: "部落格文章",
  series: "部落格系列",
  page: "自訂頁",
  link: "文章連結",
  apa: "APA 引用",
  bibtex: "BibTeX",
  email: "Email",
  phone: "電話",
  zh: "切到中文",
  en: "切到英文",
  "0": "沒有結果",
  "1-9": "1–9 筆結果",
  "10+": "10 筆以上",
};

const named = (list: Ranked[], names = valueNames) =>
  list.map((row) => ({
    key: row.label,
    label: names[row.label] ?? (row.label || "未知"),
    title: row.label,
    value: row.value,
  }));

/**
 * 互動: what visitors did besides reading — outbound links and downloads, the key actions,
 * and how far articles were read. Event names and values come from the public site's
 * tracker (features/analytics/lib/events.ts).
 */
export function EventsView({
  report,
  onPage,
}: {
  report: EventsReport;
  onPage: (path: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-y-12">
      <ViewGroup title="閱讀">
        <ReadFunnelChart funnel={report.read} />
        <RankedList
          title="開啟的內容"
          info="從列表、卡片或文中連結點開的成果、成員與文章（成果卡片開在對話框裡，只有這裡看得到）。"
          rows={pageRows(report.opens, onPage)}
        />
      </ViewGroup>
      <ViewGroup title="外部連結與下載">
        <RankedList
          title="外部連結"
          info="點往其他網站的連結（DOI、GitHub、出版社等），只記錄網址的主機與路徑，不含查詢參數。"
          rows={report.outbound.map((row) => ({
            key: row.label,
            label: <span className="font-mono text-[12.5px]">{row.label}</span>,
            title: row.label,
            value: row.value,
          }))}
        />
        <RankedList title="從哪些頁面點出" rows={pageRows(report.outboundSources, onPage)} />
        <RankedList
          title="下載"
          info="PDF、簡報、引用檔、品牌素材等檔案連結。"
          rows={report.downloads.map((row) => ({
            key: row.label,
            label: <span className="font-mono text-[12.5px]">{row.label}</span>,
            title: row.label,
            value: row.value,
          }))}
        />
      </ViewGroup>
      <ViewGroup title="重要動作">
        <RankedList title="所有互動" rows={named(report.totals, eventNames)} />
        <RankedList title="開啟的類型" rows={named(report.openTypes)} />
        <RankedList title="複製連結與引用" rows={named(report.shares)} />
        <RankedList
          title="站內搜尋"
          info="只記錄搜尋結果的多寡，不記錄搜尋的字詞。"
          rows={named(report.searches)}
        />
        <RankedList title="切換語言" rows={named(report.languages)} />
        <RankedList
          title="聯絡"
          info="點選 email 或電話連結；不記錄是哪個地址。"
          rows={named(report.contacts)}
        />
        {report.bookings.length > 0 && (
          <RankedList title="預約入口" rows={pageRows(report.bookings, onPage)} />
        )}
      </ViewGroup>
    </div>
  );
}
