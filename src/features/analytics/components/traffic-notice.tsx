import type { ReportResult } from "@/features/analytics/server/analytics.functions";
import { Code, SectionNotice, SourceNote } from "./report-parts";

export const trafficSource = "Umami（自架）";

/** The privacy note under every traffic view; it must match what the tracker does. */
export function TrafficPrivacyNote() {
  return (
    <SourceNote source={trafficSource}>
      Umami 不保存完整 IP。訪客同意 cookie 後，瀏覽器保存一組隨機識別碼（hl_vid，13
      個月）以辨識回訪；未同意或拒絕時不使用
      cookie，只做匿名計數。開啟「不要追蹤」的瀏覽器也列入統計；網站管理工作區與登入頁不列入。
    </SourceNote>
  );
}

/** Why a traffic report has nothing to show: not connected, not answering or not allowed. */
export function TrafficNotice({
  result,
}: {
  result: Exclude<ReportResult<unknown>, { state: "ready" }>;
}) {
  return result.state === "unconfigured" ? (
    <SectionNotice
      title="尚未連接 Umami"
      summary="網站還沒有連上流量統計服務。"
      setup={
        <>
          <p>
            Umami 服務啟用後，在網站執行環境設定 <Code>UMAMI_API_URL</Code>、
            <Code>UMAMI_API_USERNAME</Code>、<Code>UMAMI_API_PASSWORD</Code> 與{" "}
            <Code>UMAMI_WEBSITE_ID</Code>，再重新啟動網站。缺少：
            {result.missing.map((name, index) => (
              <span key={name}>
                {index ? "、" : ""}
                <Code>{name}</Code>
              </span>
            ))}
            。
          </p>
          <p>
            公開頁面的追蹤另需 <Code>UMAMI_SCRIPT_URL</Code>。步驟見網站 repo 的{" "}
            <Code>docs/ANALYTICS.md</Code>。
          </p>
        </>
      }
    />
  ) : result.state === "unavailable" ? (
    <SectionNotice
      title="暫時讀不到 Umami 資料"
      summary={
        <>公開網站不受影響。請確認 Umami 服務正常運作，且唯讀帳號仍能登入；稍後重新整理即可。</>
      }
    />
  ) : (
    <SectionNotice title="需要網站管理權限" summary={<>請以網站管理員帳號登入後再查看。</>} />
  );
}
