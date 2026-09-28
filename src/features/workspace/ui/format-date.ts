/**
 * Taiwan-time date strings built from numeric parts, so server (Node ICU) and browser
 * (Chrome ICU) render identical text and hydration never mismatches on whitespace or
 * day-period wording.
 */
const parts = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
  weekday: "short",
  hourCycle: "h23",
});
const weekdays: Record<string, string> = {
  Sun: "日",
  Mon: "一",
  Tue: "二",
  Wed: "三",
  Thu: "四",
  Fri: "五",
  Sat: "六",
};

function taipei(value: string | Date) {
  const map = Object.fromEntries(
    parts.formatToParts(new Date(value)).map((part) => [part.type, part.value]),
  );
  const pad = (text: string | undefined) => (text ?? "0").padStart(2, "0");
  return {
    year: map.year ?? "",
    month: map.month ?? "",
    day: map.day ?? "",
    hour: Number(map.hour ?? 0),
    time: `${pad(map.hour === "24" ? "0" : map.hour)}:${pad(map.minute)}`,
    weekday: weekdays[map.weekday ?? ""] ?? "",
  };
}

export type DateStyle = "date" | "datetime" | "short" | "weekdayTime" | "monthDay" | "time";

export function formatTaipei(value: string | Date, style: DateStyle = "datetime"): string {
  const d = taipei(value);
  switch (style) {
    case "date":
      return `${d.year}/${d.month}/${d.day}`;
    case "short":
      return `${d.month}/${d.day} ${d.time}`;
    case "weekdayTime":
      return `週${d.weekday} ${d.time}`;
    case "monthDay":
      return `${d.month}月${d.day}日 星期${d.weekday}`;
    case "time":
      return d.time;
    default:
      return `${d.year}/${d.month}/${d.day} ${d.time}`;
  }
}

export function taipeiParts(value: string | Date) {
  return taipei(value);
}
