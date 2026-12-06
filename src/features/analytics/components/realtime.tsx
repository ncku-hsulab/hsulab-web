import { useEffect, useState } from "react";
import type { RealtimeReport } from "@/features/analytics/lib/insights";
import { getRealtime } from "@/features/analytics/server/analytics.functions";
import { countryName, flag } from "@/features/analytics/lib/dimension-labels";
import { InfoTip } from "@ncku-hsulab/ui/info-tip";
import { PageLabel, pageText } from "./page-label";
import { CountUp } from "./charts/count-up";
import { Term } from "./charts/hint";
import { glossary } from "@/features/analytics/lib/glossary";
import { useLoaderSeed } from "@/hooks/use-loader-seed";

const interval = 30_000;

/** Polls Umami's realtime numbers every 30 seconds while the tab is visible. */
function useRealtime(initial: RealtimeReport | null = null) {
  const [report, setReport] = useState<RealtimeReport | null>(initial);
  // A newer read from the page's loader (a revisit's background reload) shows at once.
  useLoaderSeed(initial, true, (source) => {
    if (source) setReport(source);
  });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const result = await getRealtime();
        if (!stopped && result.state === "ready") setReport(result.report);
      } catch {
        // Keep the last numbers; the next round tries again.
      }
    };
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        await load();
        if (!stopped) schedule();
      }, interval);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void load();
        schedule();
      } else if (timer) clearTimeout(timer);
    };
    void load();
    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  return report;
}

/** 「目前在線」: visitors in the last few minutes; what they read sits behind ⓘ. */
export function RealtimeVisitors({ initial }: { initial?: RealtimeReport | null }) {
  const report = useRealtime(initial ?? null);
  const visitors = report?.visitors;
  return (
    <div className="min-w-0">
      <dt className="flex h-5 items-center gap-0.5 text-[12.5px] text-muted-foreground">
        <span
          aria-hidden
          className={`mr-1 size-1.5 rounded-full ${visitors ? "bg-primary motion-safe:animate-pulse" : "bg-muted-foreground/40"}`}
        />
        <Term label="目前在線" explain={glossary.realtime} />
        <InfoTip label="最近瀏覽的頁面">
          {!report?.pages.length && <p>最近 30 分鐘沒有瀏覽。</p>}
          {report && report.pages.length > 0 && (
            <>
              <p className="mb-2 text-xs text-muted-foreground">最近 30 分鐘瀏覽的頁面</p>
              {/* minmax(0,1fr): a long title truncates instead of widening the popover. */}
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
                {report.pages.map((row) => (
                  <li
                    key={row.page.path}
                    title={`${pageText(row.page)}\n${row.page.path}`}
                    className="flex min-w-0 items-center justify-between gap-3"
                  >
                    <PageLabel
                      page={row.page}
                      layout="stack"
                      className="flex-1 text-[13px] leading-snug"
                    />
                    <span className="shrink-0 tabular-nums">{row.value}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {report && report.countries.length > 0 && (
            <p className="mt-3 text-xs text-pretty text-muted-foreground" suppressHydrationWarning>
              {report.countries
                .map((row) => `${flag(row.label)} ${countryName(row.label)} ${row.value}`)
                .join("　")}
            </p>
          )}
        </InfoTip>
      </dt>
      <dd className="mt-1 text-xl font-semibold tracking-tight" aria-live="polite">
        {visitors === undefined ? (
          "—"
        ) : (
          <CountUp value={visitors} format={(value) => `${Math.round(value)} 人`} />
        )}
      </dd>
    </div>
  );
}
