import { Link } from "@tanstack/react-router";
import { ArrowRight, Bot, Sparkles, SquareTerminal } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { Logo } from "@/features/brand/components/logo";
import { taipeiParts } from "@/features/workspace/lib/format-date";

const months = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];
const ease = [0.16, 1, 0.3, 1] as const;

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
  const reduced = useReducedMotion();
  const now = new Date();
  const today = taipeiParts(now);
  const todayKey = `${today.year}-${today.month}-${today.day}`;
  const todays = events.filter((event) => {
    const day = taipeiParts(event.startsAt);
    return `${day.year}-${day.month}-${day.day}` === todayKey;
  });
  const nowAt = position(hourOf(now));

  const rise = (delay: number) =>
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.7, delay, ease },
        };

  return (
    <header className="relative">
      <motion.div {...rise(0)} className="mb-8">
        <AgentPill />
      </motion.div>
      <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
        <div className="flex min-w-0 items-end gap-5 sm:gap-7">
          <div className="shrink-0">
            <motion.p
              {...rise(0.1)}
              className="text-[88px] leading-[0.8] font-semibold tracking-[-0.06em] tabular-nums sm:text-[112px]"
              suppressHydrationWarning
            >
              {Number(today.day)}
            </motion.p>
          </div>
          <div className="min-w-0 pb-1">
            <motion.p
              {...rise(0.2)}
              className="flex items-center gap-2.5 text-[13px] tracking-[0.18em] text-muted-foreground"
              suppressHydrationWarning
            >
              <Logo animate={!reduced} size={18} />
              {months[Number(today.month) - 1]}月 · 星期{today.weekday} · {today.year}
            </motion.p>
            <motion.h1
              {...rise(0.28)}
              className="mt-2 text-[26px] leading-tight font-semibold tracking-tight text-balance sm:text-[34px]"
              suppressHydrationWarning
            >
              {greeting}
            </motion.h1>
            <motion.p
              {...rise(0.36)}
              className="mt-1.5 text-[14px] text-pretty text-muted-foreground"
            >
              {status}
            </motion.p>
          </div>
        </div>
        <motion.div {...rise(0.44)}>{actions}</motion.div>
      </div>

      {/* Today's hours: the line draws in, now slides to its place, events sit as notches. */}
      <div className="relative mt-9 h-12 select-none" aria-hidden suppressHydrationWarning>
        <motion.div
          className="absolute inset-x-0 top-5 h-px origin-left bg-foreground/20"
          initial={reduced ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 1.1, delay: 0.3, ease }}
        />
        <motion.div
          className="absolute top-5 left-0 h-[3px] -translate-y-px origin-left rounded-full bg-primary"
          style={{ width: `${nowAt * 100}%` }}
          initial={reduced ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 1.3, delay: 0.55, ease }}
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
        <motion.span
          className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
          style={{ left: `${nowAt * 100}%` }}
          initial={reduced ? false : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 1.5, ease }}
        >
          <span className="rounded-full bg-[var(--marker)] px-1.5 font-mono text-[10.5px] leading-4 font-medium text-[#1a2a20] tabular-nums">
            {today.time}
          </span>
          <span className="mt-0.5 size-2.5 rounded-full bg-[var(--marker)] ring-4 ring-[var(--marker)]/25 motion-safe:animate-pulse" />
        </motion.span>
      </div>
    </header>
  );
}

/** Wraps a block so it rises in after the masthead; still under reduced motion. */
export function Rise({
  index,
  children,
  className,
}: {
  index: number;
  children: ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.6 + index * 0.09, ease }}
    >
      {children}
    </motion.div>
  );
}

/** The invitation to bring an AI agent in, in one pill: text, then the agents as small glyphs. */
function AgentPill() {
  const glyphs = [Sparkles, Bot, SquareTerminal];
  return (
    <Link
      to="/workspace/cli"
      hash="agent"
      className="group inline-flex h-11 items-center gap-3 rounded-full border border-foreground/15 bg-background pr-2 pl-5 text-[14.5px] font-medium shadow-[0_1px_2px_rgb(25_28_24/0.05)] transition-[border-color,box-shadow] hover:border-foreground/30 hover:shadow-[0_4px_14px_-6px_rgb(25_28_24/0.25)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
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
