import type { ReadFunnel } from "@/features/analytics/lib/insights";
import { InfoTip } from "@/features/booking/components/info-tip";
import { formatCount } from "./report-parts";

/**
 * How far article and publication pages were read: their views, then how many views
 * reached 25, 50, 75 and 100 % of the body. One hue, one bar per step, shares of views.
 */
export function ReadFunnelChart({
  funnel,
  title = "閱讀完成度",
}: {
  funnel: ReadFunnel;
  title?: string;
}) {
  const base = Math.max(1, funnel.views, ...funnel.steps.map((step) => step.count));
  const steps = [
    { key: "views", label: "瀏覽", count: funnel.views },
    ...funnel.steps.map((step) => ({
      key: String(step.depth),
      label: step.depth === 100 ? "讀完" : `讀到 ${step.depth}%`,
      count: step.count,
    })),
  ];
  const empty = !funnel.views && funnel.steps.every((step) => !step.count);
  return (
    <section className="min-w-0">
      <div className="mb-3 flex min-h-7 items-center gap-1">
        <h3 className="text-[13px] font-medium text-muted-foreground">{title}</h3>
        <InfoTip label={title}>
          <p>
            文章（消息、部落格）與成果頁的瀏覽中，捲到正文 25%、50%、75%
            與結尾的次數；每次瀏覽每個位置只算一次。短文章一打開就可能整篇可見，會直接算讀完。
          </p>
        </InfoTip>
      </div>
      {empty ? (
        <p className="text-sm text-muted-foreground">這段期間還沒有閱讀紀錄</p>
      ) : (
        <ol className="grid gap-2.5">
          {steps.map((step) => {
            const share = funnel.views ? step.count / funnel.views : null;
            return (
              <li
                key={step.key}
                className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-3 text-sm"
              >
                <span className="text-muted-foreground">{step.label}</span>
                <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span
                    className="block h-full rounded-full bg-primary/75"
                    style={{ width: `${(step.count / base) * 100}%` }}
                  />
                </span>
                <span className="min-w-[5.5rem] text-right tabular-nums">
                  {formatCount(step.count)}
                  {step.key !== "views" && share !== null && (
                    <span className="ml-1.5 text-xs text-muted-foreground">
                      {Math.round(Math.min(1, share) * 100)}%
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
