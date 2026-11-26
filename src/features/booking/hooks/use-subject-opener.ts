import { useCallback, useState } from "react";
import { getCalendar } from "@/features/booking/server/calendar.functions";
import {
  findSubject,
  subjectWindow,
  type Subject,
  type SubjectRecord,
} from "@/features/booking/lib/calendar-subject";
import type { Calendar } from "./use-calendar";
import type { Detail } from "@/features/booking/components/event-details";

/**
 * Opens what a list item points at with the calendar's own detail: from the loaded window
 * when it is there, otherwise from the calendar around its time, and when it is on no
 * calendar any more (cancelled, deleted) as a read-only record of what it was. `stacked`
 * opens it above the current panel page (search results) instead of replacing it.
 */
export function useSubjectOpener(
  calendar: Calendar | null,
  onOpen: (detail: Detail, stacked: boolean) => void,
) {
  const [opening, setOpening] = useState<string | null>(null);
  const open = useCallback(
    async (key: string, subject: Subject, record: SubjectRecord, stacked = false) => {
      const here = calendar && findSubject(calendar, subject);
      if (here) return onOpen(here, stacked);
      const window = subjectWindow(subject);
      if (window) {
        setOpening(key);
        try {
          const around = await getCalendar({ data: window });
          const found = findSubject(around, subject);
          if (found) return onOpen(found, stacked);
        } catch {
          // The record below still says what it was.
        } finally {
          setOpening(null);
        }
      }
      onOpen({ kind: "record", record }, stacked);
    },
    [calendar, onOpen],
  );
  return { open, opening };
}
