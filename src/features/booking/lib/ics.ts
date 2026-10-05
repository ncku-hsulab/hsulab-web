import { localParts } from "./zoned-time";

/** One VEVENT. Times are instants; all-day events use local dates in their time zone. */
export type IcsEvent = {
  uid: string;
  sequence: number;
  stamp: Date;
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
  allDay: boolean;
  title: string;
  location?: string | null;
  url?: string | null;
  notes?: string | null;
  recurrence?: string | null;
  exdates?: readonly Date[];
  alerts?: readonly number[];
  status: "CONFIRMED" | "CANCELLED";
  /** Shown as "busy" or "free" by clients (TRANSP). */
  busy: boolean;
};

export function icsUtc(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function icsDate(date: Date, timeZone: string): string {
  const local = localParts(date, timeZone);
  return `${local.year}${String(local.month).padStart(2, "0")}${String(local.day).padStart(2, "0")}`;
}

export function icsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

/** RFC 5545 folding at 75 octets without splitting a UTF-8 character. */
export function foldIcsLine(line: string): string {
  const pieces: string[] = [];
  let part = "";
  let octets = 0;
  for (const character of line) {
    const size = Buffer.byteLength(character);
    if (octets + size > 75) {
      pieces.push(part);
      part = " ";
      octets = 1;
    }
    part += character;
    octets += size;
  }
  pieces.push(part);
  return pieces.join("\r\n");
}

function eventLines(event: IcsEvent): string[] {
  const when = event.allDay
    ? [
        `DTSTART;VALUE=DATE:${icsDate(event.startsAt, event.timeZone)}`,
        `DTEND;VALUE=DATE:${icsDate(event.endsAt, event.timeZone)}`,
      ]
    : [`DTSTART:${icsUtc(event.startsAt)}`, `DTEND:${icsUtc(event.endsAt)}`];
  const exdates = (event.exdates ?? []).map((date) =>
    event.allDay ? `EXDATE;VALUE=DATE:${icsDate(date, event.timeZone)}` : `EXDATE:${icsUtc(date)}`,
  );
  return [
    "BEGIN:VEVENT",
    `UID:${event.uid}`,
    `DTSTAMP:${icsUtc(event.stamp)}`,
    ...when,
    ...(event.recurrence ? [`RRULE:${event.recurrence}`] : []),
    ...exdates,
    `SEQUENCE:${event.sequence}`,
    `STATUS:${event.status}`,
    `TRANSP:${event.busy ? "OPAQUE" : "TRANSPARENT"}`,
    `SUMMARY:${icsText(event.title)}`,
    ...(event.location ? [`LOCATION:${icsText(event.location)}`] : []),
    ...(event.url ? [`URL:${icsText(event.url)}`] : []),
    ...(event.notes ? [`DESCRIPTION:${icsText(event.notes)}`] : []),
    ...(event.alerts ?? []).flatMap((minutes) => [
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${icsText(event.title)}`,
      // Negative alerts fire after the start (all-day "on the day at 09:00").
      minutes >= 0 ? `TRIGGER:-PT${minutes}M` : `TRIGGER:PT${-minutes}M`,
      "END:VALARM",
    ]),
    "END:VEVENT",
  ];
}

/** A complete calendar file; `name` labels a subscription in Apple and Google Calendar. */
export function icsCalendar(events: readonly IcsEvent[], name?: string): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//HsuLab//Calendar//ZH",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...(name ? [`X-WR-CALNAME:${icsText(name)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT15M"] : []),
    ...events.flatMap(eventLines),
    "END:VCALENDAR",
  ];
  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}
