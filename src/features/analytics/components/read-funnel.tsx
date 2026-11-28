import { motion, useReducedMotion } from "motion/react";
import type { ReadFunnel } from "@/features/analytics/lib/insights";
import { Hint } from "./charts/hint";
import { ChartTitle } from "./charts/ranked-bars";

const stepNames: Record<number, string> = {
  25: "讀到 1/4",
  50: "讀到一半",
  75: "讀到 3/4",
  100: "讀完",
};

/**
 * How far readers got, as a funnel: one centred band per depth (25 → 50 → 75 → 100 %),
 * narrowing with the readers who stopped, and the drop between steps printed beside the
 * translucent connector. Shares are of those who started (reached 25 %).
 */
export function ReadFunnelChart({
  funnel,
  title = "閱讀完成度",
}: {
  funnel: ReadFunnel;
  title?: string;
}) {
  const reduced = useReducedMotion();
  const start = funnel.steps[0]?.count ?? 0;
  const info = (
    <>
      <p>
        文章、成果頁與成果對話框中，讀到正文 1/4、一半、3/4 與結尾的次數；每次閱讀每個位置只算一次。
      </p>
      <p className="mt-2">
        帶狀寬度是開始閱讀（讀到
        1/4）的比例，旁邊是相鄰兩步之間流失的讀者。短文章一打開就整篇可見，會直接算讀完。
      </p>
    </>
  );
  if (!start)
    return (
      <section className="min-w-0">
        <ChartTitle title={title} info={info} />
        <p className="max-w-md text-sm text-pretty text-muted-foreground">
          還沒有閱讀紀錄。訪客打開消息、部落格文章、成果頁或成果對話框並往下讀時，這裡會出現讀到
          1/4、一半、3/4 與讀完的人數。
        </p>
      </section>
    );
  const rowHeight = 46;
  const band = 30;
  const width = 400;
  const steps = funnel.steps;
  return (
    <section className="min-w-0">
      <ChartTitle title={title} info={info} />
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_4.5rem] items-stretch gap-x-3">
        <div
          className="grid"
          style={{ gridTemplateRows: `repeat(${steps.length}, ${rowHeight}px)` }}
        >
          {steps.map((step) => (
            <span
              key={step.depth}
              className="self-center text-[13px] text-muted-foreground"
              style={{ height: band, lineHeight: `${band}px` }}
            >
              {stepNames[step.depth]}
            </span>
          ))}
        </div>
        <svg
          viewBox={`0 0 ${width} ${steps.length * rowHeight}`}
          preserveAspectRatio="none"
          className="w-full"
          style={{ height: steps.length * rowHeight }}
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an SVG chart
          role="img"
          aria-label={`${title}：${steps.map((step) => `${stepNames[step.depth]} ${step.count}`).join("、")}`}
        >
          {steps.map((step, index) => {
            const share = step.count / start;
            const w = Math.max(4, share * width);
            const x = (width - w) / 2;
            const y = index * rowHeight + (rowHeight - band) / 2;
            const next = steps[index + 1];
            const nw = next ? Math.max(4, (next.count / start) * width) : 0;
            return (
              <g key={step.depth}>
                {next && (
                  <path
                    d={`M${x},${y + band} L${x + w},${y + band} L${(width + nw) / 2},${y + rowHeight} L${(width - nw) / 2},${y + rowHeight} Z`}
                    fill="#2b7a52"
                    fillOpacity={0.07}
                  />
                )}
                <Hint
                  content={`${stepNames[step.depth]}：${step.count.toLocaleString("zh-TW")} 次（開始閱讀的 ${Math.round(share * 100)}%）`}
                >
                  <motion.rect
                    x={x}
                    y={y}
                    width={w}
                    height={band}
                    rx={8}
                    fill="#2b7a52"
                    fillOpacity={0.22 + 0.5 * (1 - index / steps.length) * share}
                    tabIndex={0}
                    className="outline-none focus-visible:stroke-ring focus-visible:stroke-2"
                    style={{ originX: "50%" }}
                    initial={reduced ? false : { scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.7, delay: index * 0.1, ease: [0.22, 1, 0.36, 1] }}
                  />
                </Hint>
              </g>
            );
          })}
        </svg>
        <div
          className="grid"
          style={{ gridTemplateRows: `repeat(${steps.length}, ${rowHeight}px)` }}
        >
          {steps.map((step, index) => {
            const previous = steps[index - 1];
            const drop = previous && previous.count ? 1 - step.count / previous.count : null;
            return (
              <span
                key={step.depth}
                className="relative self-center text-right"
                style={{ height: band, lineHeight: `${band}px` }}
              >
                <span className="text-sm font-medium tabular-nums">
                  {Math.round((step.count / start) * 100)}%
                </span>
                {drop !== null && drop > 0 && (
                  <span className="absolute -top-4 right-0 text-[11px] leading-none text-muted-foreground tabular-nums">
                    −{Math.round(drop * 100)}%
                  </span>
                )}
              </span>
            );
          })}
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground tabular-nums">
        {start.toLocaleString("zh-TW")} 次開始閱讀
        {funnel.views ? ` · 文章與成果頁共 ${funnel.views.toLocaleString("zh-TW")} 次瀏覽` : ""}
      </p>
    </section>
  );
}
