import { Link } from "@tanstack/react-router";
import { ArrowRight, Bot, Sparkles, SquareTerminal } from "lucide-react";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Logo } from "@/features/brand/components/logo";
import { taipeiParts } from "@/features/workspace/lib/format-date";

const months = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];

/** The entrance plays on the first 總覽 of a visit; coming back (Back, the tab bar) shows it. */
let entered = false;
/**
 * Whether this render of 總覽 plays its entrance: decided once per mount, and the same for the
 * masthead and every `Rise` on the page (all read it before the first effect marks it played).
 * The entrance is CSS (admin.css), so it runs from the server-rendered page and reduced motion
 * turns it off there.
 */
function useEntrance() {
  const [play] = useState(() => !entered);
  useEffect(() => {
    entered = true;
  }, []);
  return play;
}

const delay = (seconds: number, duration?: number) =>
  ({
    "--enter-delay": `${seconds}s`,
    ...(duration ? { "--enter-duration": `${duration}s` } : {}),
  }) as CSSProperties;

/** The day's span on the ruler, in Taipei hours. */
const DAY_START = 0;
const DAY_END = 24;
const ticks = [3, 6, 9, 12, 15, 18, 21];

const position = (hour: number) =>
  Math.min(1, Math.max(0, (hour - DAY_START) / (DAY_END - DAY_START)));

const hourOf = (value: string | Date) => {
  const parts = taipeiParts(value);
  const [h = 0, m = 0] = parts.time.split(":").map(Number);
  return h + m / 60;
};

/**
 * The landing masthead: the day set large, the greeting, and a ruler of today's hours with
 * now and today's confirmed events on it. Plays its entrance once; reduced motion shows it still.
 */
export function HomeMasthead({
  greeting,
  status,
  events,
  actions,
}: {
  greeting: string;
  status: string;
  events: { id: string; title: string | null; startsAt: string }[];
  actions: ReactNode;
}) {
  const play = useEntrance();
  const now = new Date();
  const today = taipeiParts(now);
  const todayKey = `${today.year}-${today.month}-${today.day}`;
  const todays = events.filter((event) => {
    const day = taipeiParts(event.startsAt);
    return `${day.year}-${day.month}-${day.day}` === todayKey;
  });
  const nowAt = position(hourOf(now));

  const rise = (seconds: number, className?: string, kind = "home-enter") => ({
    className: cn(className, play && kind),
    style: play ? delay(seconds) : undefined,
  });

  return (
    <header className="relative">
      <div {...rise(0, "mb-8")}>
        <AgentPill />
      </div>
      <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
        <div className="flex min-w-0 items-end gap-5 sm:gap-7">
          <div className="shrink-0">
            <p
              {...rise(
                0.1,
                "text-[88px] leading-[0.8] font-semibold tracking-[-0.06em] tabular-nums sm:text-[112px]",
              )}
              suppressHydrationWarning
            >
              {Number(today.day)}
            </p>
          </div>
          <div className="min-w-0 pb-1">
            <p
              {...rise(
                0.2,
                "flex items-center gap-2.5 text-[13px] tracking-[0.18em] text-muted-foreground",
              )}
              suppressHydrationWarning
            >
              <Logo animate={play} size={18} />
              {months[Number(today.month) - 1]}月 · 星期{today.weekday} · {today.year}
            </p>
            <h2
              {...rise(
                0.28,
                "mt-2 text-[26px] leading-tight font-semibold tracking-tight text-balance sm:text-[34px]",
              )}
              suppressHydrationWarning
            >
              {greeting}
            </h2>
            <p {...rise(0.36, "mt-1.5 text-[14px] text-pretty text-muted-foreground")}>{status}</p>
          </div>
        </div>
        <div {...rise(0.44)}>{actions}</div>
      </div>

      {/* Today's hours: the line draws in, now slides to its place, events sit as notches. */}
      <div className="relative mt-9 h-12 select-none" aria-hidden suppressHydrationWarning>
        <div
          className={cn(
            "absolute inset-x-0 top-5 h-px origin-left bg-foreground/20",
            play && "home-draw",
          )}
          style={play ? delay(0.3, 1.1) : undefined}
        />
        <div
          className={cn(
            "absolute top-5 left-0 h-[3px] -translate-y-px origin-left rounded-full bg-primary",
            play && "home-draw",
          )}
          style={{ width: `${nowAt * 100}%`, ...(play ? delay(0.55, 1.3) : {}) }}
        />
        {ticks.map((hour) => (
          <span
            key={hour}
            className="absolute top-8 -translate-x-1/2 font-mono text-[11px] text-muted-foreground tabular-nums"
            style={{ left: `${position(hour) * 100}%` }}
          >
            {String(hour).padStart(2, "0")}
          </span>
        ))}
        {todays.map((event) => (
          <span
            key={event.id}
            title={event.title ?? undefined}
            className="absolute top-[14px] size-3 -translate-x-1/2 rounded-full border-2 border-background bg-foreground"
            style={{ left: `${position(hourOf(event.startsAt)) * 100}%` }}
          />
        ))}
        <span
          className={cn(
            "absolute top-0 flex -translate-x-1/2 flex-col items-center",
            play && "home-drop",
          )}
          style={{ left: `${nowAt * 100}%`, ...(play ? delay(1.5) : {}) }}
        >
          <span className="rounded-full bg-[var(--marker)] px-1.5 font-mono text-[10.5px] leading-4 font-medium text-[#1a2a20] tabular-nums">
            {today.time}
          </span>
          <span className="mt-0.5 size-2.5 rounded-full bg-[var(--marker)] ring-4 ring-[var(--marker)]/25 motion-safe:animate-pulse" />
        </span>
      </div>
    </header>
  );
}

/** Wraps a block so it rises in after the masthead; still on a return visit and under reduced motion. */
export function Rise({
  index,
  children,
  className,
}: {
  index: number;
  children: ReactNode;
  className?: string;
}) {
  const play = useEntrance();
  return (
    <div
      className={cn(className, play && "home-enter-block")}
      style={play ? delay(0.6 + index * 0.09) : undefined}
    >
      {children}
    </div>
  );
}

/** The invitation to bring an AI agent in, in one pill: text, then the agents as small glyphs. */
function AgentPill() {
  const glyphs = [Sparkles, Bot, SquareTerminal];
  return (
    <Link
      to="/workspace/cli"
      hash="agent"
      className="group inline-flex h-11 items-center gap-3 rounded-full border border-foreground/15 bg-background pr-2 pl-5 text-[14.5px] font-medium shadow-[0_1px_2px_rgb(25_28_24/0.05)] transition-[border-color,box-shadow] hover:border-foreground/30 hover:shadow-[0_4px_14px_-6px_rgb(25_28_24/0.25)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      讓你的 AI agent 加入 HsuLab
      <span className="flex items-center" aria-hidden>
        {glyphs.map((Glyph, index) => (
          <span
            key={index}
            className="-ml-1 grid size-7 place-items-center rounded-full border-2 border-background bg-foreground text-background transition-transform duration-300 first:ml-0 first:bg-[var(--marker)] first:text-[#1a2a20] group-hover:translate-x-[calc(var(--i)*2px)] motion-reduce:transition-none"
            style={{ ["--i" as string]: index }}
          >
            <Glyph className="size-3.5" />
          </span>
        ))}
        <ArrowRight className="ml-2 size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
      </span>
    </Link>
  );
}
