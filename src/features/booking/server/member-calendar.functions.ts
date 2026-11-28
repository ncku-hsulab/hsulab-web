import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { BookingError } from "./booking.server";
import { requireMember } from "./member-guard.server";
import { listCalendarMembers, memberCalendar } from "./member-calendar.server";

// 成員行事曆: callable straight from the browser, so the viewer comes from the session and
// every input is checked here; only the redacted shape built on the server leaves.

/** The members whose calendars the signed-in member can open. */
export const getCalendarMembersFn = createServerFn({ method: "GET" }).handler(async () =>
  listCalendarMembers(await requireMember()),
);

/** One member's calendar (public events, anonymous busy time) for up to a month grid. */
export const getMemberCalendarFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      member: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/),
      startsAt: z.iso.datetime(),
      endsAt: z.iso.datetime(),
    }),
  )
  .handler(async ({ data }) => {
    const viewerId = await requireMember();
    const window = { startsAt: new Date(data.startsAt), endsAt: new Date(data.endsAt) };
    const now = Date.now();
    if (
      window.startsAt >= window.endsAt ||
      window.endsAt.getTime() - window.startsAt.getTime() > 43 * 86_400_000 ||
      window.startsAt.getTime() < now - 2 * 366 * 86_400_000 ||
      window.endsAt.getTime() > now + 2 * 366 * 86_400_000
    )
      throw new BookingError("INVALID");
    return memberCalendar(viewerId, data.member, window);
  });
