import type { AudienceReport } from "@/features/analytics/lib/insights";
import type { Ranked } from "@/features/analytics/lib/report";
import { foldOther } from "@/features/analytics/lib/chart-colors";
import {
  browserName,
  channelName,
  countryName,
  deviceName,
  flag,
  languageName,
} from "@/features/analytics/lib/dimension-labels";
import { ViewGroup } from "./report-parts";
import { Donut, ProportionBar } from "./charts/proportion";
import { RankedBars } from "./charts/ranked-bars";
import { ColumnChart } from "./charts/small-charts";
import { HostBadge } from "./charts/small-charts";

const slices = (rows: Ranked[], name: (value: string) => string = (value) => value || "未知") =>
  foldOther(
    rows.map((row) => ({ key: row.label || "unknown", label: name(row.label), value: row.value })),
  );

/** Screen widths in four classes; the tooltip lists the common sizes in each. */
const screenClasses = [
  { key: "phone", label: "手機", max: 600 },
  { key: "tablet", label: "平板", max: 1024 },
  { key: "laptop", label: "筆電", max: 1600 },
  { key: "large", label: "大螢幕", max: Infinity },
] as const;

function screenColumns(rows: Ranked[]) {
  return screenClasses.map((group, index) => {
    const min = index ? screenClasses[index - 1]!.max : 0;
    const members = rows.filter((row) => {
      const width = Number(row.label.split("x")[0]);
      return Number.isFinite(width) && width >= min && width < group.max;
    });
    return {
      key: group.key,
      label: group.label,
      value: members.reduce((sum, row) => sum + row.value, 0),
      detail: members
        .slice(0, 3)
        .map((row) => `${row.label.replace("x", "×")} ${row.value}`)
        .join("、"),
    };
  });
}

/**
 * 訪客: where visitors are and what they use. Parts of a whole are donuts (devices,
 * browsers, systems) or a split bar (languages, channels); ranked places and sites are
 * lists with the bar behind each row. Lists with no data at all are left out.
 */
export function AudienceView({ report }: { report: AudienceReport }) {
  const utm = [
    ...report.utmSources.map((row) => ({ ...row, label: `來源 ${row.label}` })),
    ...report.utmMediums.map((row) => ({ ...row, label: `媒介 ${row.label}` })),
    ...report.utmCampaigns.map((row) => ({ ...row, label: `活動 ${row.label}` })),
  ];
  return (
    <div className="grid grid-cols-1 gap-y-14">
      <ViewGroup title="裝置與瀏覽器">
        <Donut title="裝置" slices={slices(report.devices, deviceName)} />
        <Donut title="瀏覽器" slices={slices(report.browsers, browserName)} />
        <Donut title="作業系統" slices={slices(report.os)} />
      </ViewGroup>
      <ViewGroup title="地區與語言">
        <RankedBars
          title="國家／地區"
          unit="位訪客"
          rows={report.countries.map((row) => ({
            key: row.label,
            text: countryName(row.label),
            // Region names come from each runtime's ICU data, which may word them differently.
            label: <span suppressHydrationWarning>{countryName(row.label)}</span>,
            lead: (
              <span aria-hidden className="w-5 text-center text-base leading-none">
                {flag(row.label)}
              </span>
            ),
            value: row.value,
          }))}
        />
        {report.cities.length > 0 && (
          <RankedBars
            title="城市"
            unit="位訪客"
            rows={report.cities.map((row) => ({
              key: row.label,
              text: row.label,
              label: row.label,
              value: row.value,
            }))}
          />
        )}
        <div className="grid min-w-0 content-start gap-10">
          <ProportionBar
            title="瀏覽器語言"
            info="瀏覽器要求的語言，不一定是訪客選看的網站語言。"
            slices={slices(report.languages, languageName)}
          />
          <ColumnChart
            title="螢幕寬度"
            info="瀏覽器回報的螢幕寬度（CSS 像素）分成四類；滑過欄位可看常見的尺寸。"
            unit="位訪客"
            columns={screenColumns(report.screens)}
          />
        </div>
      </ViewGroup>
      <ViewGroup title="從哪裡來">
        <ProportionBar
          title="管道"
          info="Umami 依來源網站與 UTM 參數歸類。直接造訪包含書籤、直接輸入網址與不帶來源的 App。"
          slices={slices(report.channels, channelName)}
        />
        <RankedBars
          title="來源網站"
          unit="位訪客"
          empty="這段期間沒有從其他網站連過來的造訪。"
          rows={report.referrers.map((row) => ({
            key: row.label,
            text: row.label || "直接造訪",
            label: row.label || "直接造訪",
            lead: <HostBadge host={row.label} />,
            value: row.value,
          }))}
        />
        {utm.length > 0 && (
          <RankedBars
            title="UTM 標記"
            info="帶 utm_source、utm_medium、utm_campaign 參數的連結，例如電子報或海報 QR code。"
            rows={utm.map((row) => ({
              key: row.label,
              text: row.label,
              label: row.label,
              value: row.value,
            }))}
          />
        )}
      </ViewGroup>
    </div>
  );
}
