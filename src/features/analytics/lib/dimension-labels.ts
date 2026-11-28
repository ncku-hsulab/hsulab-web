/** Chinese names for Umami's dimension values (devices, browsers, channels, regions…). */

const devices: Record<string, string> = {
  desktop: "桌上型電腦",
  laptop: "筆記型電腦",
  mobile: "手機",
  tablet: "平板",
};

const browsers: Record<string, string> = {
  chrome: "Chrome",
  crios: "Chrome（iOS）",
  safari: "Safari",
  ios: "Safari（iOS）",
  "ios-webview": "iOS 內嵌瀏覽器",
  "edge-chromium": "Edge",
  edge: "Edge",
  "edge-ios": "Edge（iOS）",
  firefox: "Firefox",
  fxios: "Firefox（iOS）",
  opera: "Opera",
  samsung: "Samsung Internet",
  facebook: "Facebook 內建瀏覽器",
  instagram: "Instagram 內建瀏覽器",
  line: "LINE 內建瀏覽器",
  "chromium-webview": "Android 內嵌瀏覽器",
};

const channels: Record<string, string> = {
  direct: "直接造訪",
  organicSearch: "自然搜尋",
  paidSearch: "付費搜尋",
  organicSocial: "社群",
  paidSocial: "付費社群",
  email: "電子郵件",
  sms: "簡訊",
  referral: "其他網站連結",
  organicShopping: "購物",
  paidShopping: "付費購物",
  organicVideo: "影音",
  paidVideo: "付費影音",
  display: "展示廣告",
  paidOther: "其他付費",
};

export const deviceName = (value: string) => devices[value] ?? (value || "未知");
export const browserName = (value: string) => browsers[value] ?? (value || "未知");
export const channelName = (value: string) => channels[value] ?? (value || "未知");

function displayName(type: "region" | "language", code: string) {
  try {
    return new Intl.DisplayNames(["zh-TW"], { type }).of(code) ?? code;
  } catch {
    return code;
  }
}

export const countryName = (code: string) =>
  code ? displayName("region", code.toUpperCase()) : "未知";
export const languageName = (code: string) => (code ? displayName("language", code) : "未知");

/** A flag from a two-letter region code (regional indicator symbols); empty otherwise. */
export function flag(code: string) {
  if (!/^[a-z]{2}$/i.test(code)) return "";
  return String.fromCodePoint(
    ...[...code.toUpperCase()].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65),
  );
}

/** Umami's "1512x982" as 1512 × 982. */
export const screenName = (value: string) => (value ? value.replace("x", " × ") : "未知");
