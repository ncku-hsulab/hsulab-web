/** In one line, for places that mention the subscription in passing. */
export const syncDelayNote =
  "外部行事曆不會即時更新：Google 通常數小時、最長約一天，Apple 依裝置設定。";

const timings = [
  { where: "本站行事曆、站內通知、Email", when: "立即更新" },
  {
    where: "Google 日曆",
    when: "由 Google 自行排程，通常數小時一次，最長約一天；無法手動強制更新。",
  },
  {
    where: "Mac 行事曆",
    when: "可自選頻率：對訂閱按右鍵 →「取得資訊」→「自動重新整理」，例如每 5 分鐘、15 分鐘、每小時或每天。",
  },
  {
    where: "iPhone／iPad",
    when: "系統定期抓取，頻率受「設定 → 行事曆 → 帳號 → 取得新資料」影響。",
  },
];

/** How soon a change shows up where (inside an ⓘ), so nobody waits on the wrong screen. */
export function SyncTiming() {
  return (
    <div>
      <p className="font-medium">變更多久會出現</p>
      <dl className="mt-1 grid gap-1.5">
        {timings.map((item) => (
          <div key={item.where}>
            <dt>{item.where}</dt>
            <dd className="text-muted-foreground">{item.when}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
