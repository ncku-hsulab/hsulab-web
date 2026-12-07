import { Loader2, Repeat, Search } from "lucide-react";
import { useDelayedPending } from "@ncku-hsulab/ui/loading";
import { m, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { rangeLabel } from "@/features/booking/lib/calendar-view";
import type { Subject, SubjectRecord } from "@/features/booking/lib/calendar-subject";
import { searchCalendarFn } from "@/features/booking/server/calendar.functions";
import { categoryDot } from "./category-tag";

type Results = Awaited<ReturnType<typeof searchCalendarFn>>;

/** Finds my events and meetings by title, place or note; a result opens its detail. */
export function CalendarSearch({
  opening,
  onOpen,
}: {
  opening: string | null;
  onOpen: (key: string, subject: Subject, record: SubjectRecord) => void;
}) {
  const reduced = useReducedMotion();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; results: Results | null } | null>(null);
  const trimmed = query.trim();

  useEffect(() => {
    // The panel slides in first; focusing at once would jump the sheet on phones.
    const timer = window.setTimeout(() => input.current?.focus(), 220);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!trimmed) return;
    let live = true;
    const timer = window.setTimeout(() => {
      searchCalendarFn({ data: { query: trimmed } })
        .then((results) => live && setFound({ query: trimmed, results }))
        .catch(() => live && setFound({ query: trimmed, results: null }));
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [trimmed]);

  const current = trimmed && found?.query === trimmed ? found : null;
  const searching = Boolean(trimmed) && !current;
  // Spinners only once the wait passes 300 ms (DESIGN.md §6.1).
  const showSearching = useDelayedPending(searching);
  const showOpening = useDelayedPending(opening !== null);
  const now = new Date().toISOString();
  const firstPast = current?.results?.findIndex((item) => item.endsAt <= now) ?? -1;

  return (
    <div className="grid gap-3 pt-1">
      <label htmlFor={inputId} className="sr-only">
        搜尋標題、地點或備註
      </label>
      <div className="flex h-11 items-center gap-2 rounded-xl bg-muted/70 px-3 focus-within:inset-ring focus-within:inset-ring-ring/60">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          ref={input}
          id={inputId}
          type="search"
          value={query}
          maxLength={60}
          enterKeyHint="search"
          placeholder="標題、地點或備註"
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
        />
        {showSearching && (
          <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="搜尋中" />
        )}
      </div>
      <div aria-live="polite" className="sr-only">
        {current?.results ? `找到 ${current.results.length} 筆` : ""}
      </div>
      {!trimmed && (
        <p className="px-1 text-[13px] text-muted-foreground">
          搜尋你的行程與會議。即將到來的排在前面，過去的在後面。
        </p>
      )}
      {current && current.results === null && (
        <p role="alert" className="px-1 text-[13px] text-destructive">
          暫時無法搜尋，請稍後再試。
        </p>
      )}
      {current?.results?.length === 0 && (
        <p className="px-1 py-6 text-center text-[13px] text-muted-foreground">
          找不到符合「{current.query}」的行程。
        </p>
      )}
      {current?.results && current.results.length > 0 && (
        <ul className="grid gap-0.5">
          {current.results.map((item, index) => {
            return (
              <m.li
                key={item.key}
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: reduced ? 0 : Math.min(index, 10) * 0.025 }}
              >
                {(index === 0 || index === firstPast) && (
                  <h3 className="px-1 pt-3 pb-1 text-[12px] font-medium text-muted-foreground">
                    {index === firstPast ? "過去" : "即將到來"}
                  </h3>
                )}
                <button
                  type="button"
                  disabled={opening === item.key}
                  onClick={() =>
                    onOpen(
                      item.key,
                      {
                        bookingId: item.bookingId,
                        eventId: item.eventId,
                        at: item.eventId ? item.startsAt : null,
                        startsAt: item.startsAt,
                        endsAt: item.endsAt,
                      },
                      {
                        title: item.title,
                        category: item.category,
                        startsAt: item.startsAt,
                        endsAt: item.endsAt,
                        allDay: item.allDay,
                        location: item.location,
                        people: item.people,
                        status: "已不在行事曆上",
                      },
                    )
                  }
                  className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-inset"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "h-8 w-1 shrink-0 rounded-full",
                      item.category ? categoryDot[item.category] : "bg-accent",
                      item.pending && "opacity-50",
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-medium">
                      {item.title || "（無標題）"}
                      {item.pending && (
                        <span className="ml-1.5 text-[12px] font-normal text-warning">待回覆</span>
                      )}
                    </span>
                    <span className="flex items-center gap-1 truncate text-[12.5px] text-muted-foreground">
                      {item.recurring && <Repeat className="size-3 shrink-0" aria-label="重複" />}
                      {rangeLabel(item.startsAt, item.endsAt, item.allDay)}
                      {item.location ? ` · ${item.location}` : ""}
                      {item.people ? ` · ${item.people}` : ""}
                    </span>
                  </span>
                  {showOpening && opening === item.key && (
                    <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
                  )}
                </button>
              </m.li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
