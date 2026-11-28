import type { AudienceReport } from "@/features/analytics/lib/insights";
import type { Ranked } from "@/features/analytics/lib/report";
import {
  browserName,
  channelName,
  countryName,
  deviceName,
  flag,
  languageName,
  screenName,
} from "@/features/analytics/lib/dimension-labels";
import { RankedList, ViewGroup } from "./report-parts";

const rows = (list: Ranked[], name: (value: string) => string = (value) => value || "未知") =>
  list.map((row) => ({
    key: row.label,
    label: name(row.label),
    title: row.label,
    value: row.value,
  }));

/**
 * 訪客: where visitors are, which language their browser asks for, what they use, and how
 * they arrived. Lists with no data at all (no city database, no UTM links yet) are left out
 * rather than shown empty.
 */
export function AudienceView({ report }: { report: AudienceReport }) {
  const utm = [
    ...report.utmSources.map((row) => ({ ...row, label: `來源 ${row.label}` })),
    ...report.utmMediums.map((row) => ({ ...row, label: `媒介 ${row.label}` })),
    ...report.utmCampaigns.map((row) => ({ ...row, label: `活動 ${row.label}` })),
  ];
  return (
    <div className="grid grid-cols-1 gap-y-12">
      <ViewGroup title="地區與語言">
        <RankedList
          title="國家／地區"
          unit="位訪客"
          rows={report.countries.map((row) => ({
            key: row.label,
            // Region names come from each runtime's ICU data, which may word them differently.
            label: (
              <span suppressHydrationWarning>
                <span aria-hidden className="mr-1.5">
                  {flag(row.label)}
                </span>
                {countryName(row.label)}
              </span>
            ),
            value: row.value,
          }))}
        />
        {report.cities.length > 0 && (
          <RankedList title="城市" unit="位訪客" rows={rows(report.cities)} />
        )}
        <RankedList
          title="瀏覽器語言"
          info="瀏覽器要求的語言，不一定是訪客選看的網站語言。"
          unit="位訪客"
          rows={report.languages.map((row) => ({
            key: row.label,
            label: <span suppressHydrationWarning>{languageName(row.label)}</span>,
            title: row.label,
            value: row.value,
          }))}
        />
      </ViewGroup>
      <ViewGroup title="裝置">
        <RankedList title="裝置類型" unit="位訪客" rows={rows(report.devices, deviceName)} />
        <RankedList title="瀏覽器" unit="位訪客" rows={rows(report.browsers, browserName)} />
        <RankedList title="作業系統" unit="位訪客" rows={rows(report.os)} />
        <RankedList
          title="螢幕尺寸"
          info="瀏覽器回報的螢幕寬 × 高（CSS 像素）。"
          unit="位訪客"
          rows={rows(report.screens, screenName)}
        />
      </ViewGroup>
      <ViewGroup title="來源">
        <RankedList
          title="管道"
          info="Umami 依來源網站與 UTM 參數歸類的管道；直接造訪包含書籤、直接輸入網址與不帶來源的 App。"
          unit="位訪客"
          rows={rows(report.channels, channelName)}
        />
        <RankedList
          title="來源網站"
          unit="位訪客"
          rows={report.referrers.map((row) => ({
            key: row.label,
            label: row.label || "直接造訪",
            title: row.label || undefined,
            value: row.value,
          }))}
        />
        {utm.length > 0 && (
          <RankedList
            title="UTM 標記"
            info="帶 utm_source、utm_medium、utm_campaign 參數的連結（例如電子報或海報 QR code）。"
            rows={rows(utm)}
          />
        )}
      </ViewGroup>
    </div>
  );
}
