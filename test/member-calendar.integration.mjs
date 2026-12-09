import { testDbPort } from "./local-db.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";

// 成員行事曆 against the local website database through the real server functions, Zod and
// PostgreSQL; only the request identity, response headers and Start's builder are stubbed.
const dbUrl = new URL(process.env.DATABASE_URL);
assert.ok(["127.0.0.1", "localhost"].includes(dbUrl.hostname));
assert.equal(dbUrl.port, testDbPort, "fixture writes are restricted to the local/CI website DB");
const key = Symbol.for("member-calendar-test");
const state = { identity: null, headers: {} };
globalThis[key] = state;
const source = 'const state = globalThis[Symbol.for("member-calendar-test")];';
const stubs = {
  "@tanstack/react-start": `${source} export function createServerFn({method}) { let schema; return { validator(value) { schema=value; return this; }, handler(fn) { const call = args => fn({data:schema ? schema.parse(args?.data) : undefined}); call.method = method; return call; } }; }`,
  "@tanstack/react-start/server": `${source} export function setResponseHeader(name,value) { state.headers[name]=value; }`,
  "@/features/auth/server/identity.server": `${source} export async function currentIdentity() { return state.identity; }`,
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const parent = context.parentURL ?? "";
    if (
      [
        "/member-calendar.functions.ts",
        "/availability.functions.ts",
        "/member-guard.server.ts",
      ].some((file) => parent.endsWith(file)) &&
      specifier in stubs
    )
      return { url: `member-calendar-test:${specifier}`, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    const prefix = "member-calendar-test:";
    if (url.startsWith(prefix))
      return { format: "module", source: stubs[url.slice(prefix.length)], shortCircuit: true };
    return next(url, context);
  },
});
const { getCalendarMembersFn, getMemberCalendarFn } =
  await import("../src/features/booking/server/member-calendar.functions.ts");
const { saveCalendarSharingFn, getAvailabilitySettingsFn } =
  await import("../src/features/booking/server/availability.functions.ts");
const { websiteDb } = await import("../src/server/db.server.ts");
const booking = await import("../src/features/booking/server/booking.server.ts");

const db = websiteDb();
const ids = Array.from({ length: 6 }, () => randomUUID());
const [viewer, owner, colleague, unbound, revoked, quiet] = ids;
const day = 86_400_000;
const hour = 3_600_000;
const base = Math.ceil((Date.now() + 3 * day) / day) * day;
const window = {
  startsAt: new Date(base - day).toISOString(),
  endsAt: new Date(base + 6 * day).toISOString(),
};
const at = (hours) => new Date(base + hours * hour);
const login = (id) => {
  state.identity = { state: "authenticated", member: { id } };
};
const secret = "Secret-Fixture-Text";
const event = (data) =>
  db.memberEvent.create({
    data: { memberId: owner, timeZone: "Asia/Taipei", icsUid: randomUUID(), ...data },
  });
let privateEventId;

before(async () => {
  const bound = (id) => ({
    centralIssuer: "https://member-calendar-fixture.invalid",
    centralSubject: id,
  });
  await db.member.createMany({
    data: [
      { id: viewer, displayName: "Viewer", isListed: false, ...bound(viewer) },
      { id: owner, slug: `owner-${owner}`, displayName: "Owner", isListed: true, ...bound(owner) },
      { id: colleague, displayName: "Colleague", isListed: false, ...bound(colleague) },
      // A curated profile without an account: no calendar to open.
      { id: unbound, displayName: "Unbound", isListed: false },
      {
        id: revoked,
        displayName: "Revoked",
        isListed: true,
        identityRevokedAt: new Date(),
        ...bound(revoked),
      },
      { id: quiet, displayName: "Quiet", isListed: true, ...bound(quiet) },
    ],
  });
  await db.bookingSettings.create({ data: { memberId: quiet, shareCalendar: false } });
  await event({
    title: "Public seminar",
    location: "Room 301",
    notes: secret,
    url: "https://example.invalid/public-link",
    startsAt: at(9),
    endsAt: at(10),
  });
  privateEventId = (
    await event({
      title: secret,
      location: secret,
      notes: secret,
      url: `https://example.invalid/${secret}`,
      isPublic: false,
      startsAt: at(11),
      endsAt: at(12),
    })
  ).id;
  await event({ title: "Free public", showAs: "FREE", startsAt: at(13), endsAt: at(14) });
  await event({
    title: `${secret} free`,
    showAs: "FREE",
    isPublic: false,
    startsAt: at(15),
    endsAt: at(16),
  });
  // A private daily repeat: three anonymous blocks.
  await event({
    title: `${secret} repeat`,
    isPublic: false,
    recurrence: "FREQ=DAILY;COUNT=3",
    recurrenceEnd: new Date(at(24 * 2 + 18).getTime()),
    startsAt: at(17),
    endsAt: at(18),
  });
  await event({ title: "Elsewhere", memberId: colleague, startsAt: at(9), endsAt: at(10) });
});

after(async () => {
  try {
    await db.notification.deleteMany({ where: { recipientId: { in: ids } } });
    await db.memberEvent.deleteMany({ where: { memberId: { in: ids } } });
    await db.bookingParticipant.deleteMany({ where: { memberId: { in: ids } } });
    await db.booking.deleteMany({ where: { requesterId: { in: ids } } });
    await db.bookingSettings.deleteMany({ where: { memberId: { in: ids } } });
    await db.member.deleteMany({ where: { id: { in: ids } } });
  } finally {
    hooks.deregister();
    delete globalThis[key];
    await db.$disconnect();
  }
});

const view = (member) => getMemberCalendarFn({ data: { member, ...window } });
const refused = (code) => (error) => error instanceof booking.BookingError && error.code === code;

test("unauthenticated, unlinked and revoked viewers are refused", async () => {
  state.identity = null;
  await assert.rejects(view(owner), refused("FORBIDDEN"));
  await assert.rejects(getCalendarMembersFn(), refused("FORBIDDEN"));
  state.identity = { state: "authenticated", member: null };
  await assert.rejects(view(owner), refused("FORBIDDEN"));
  state.identity = { state: "unavailable" };
  await assert.rejects(view(owner), refused("UNAVAILABLE"));
  login(revoked);
  await assert.rejects(view(owner), refused("FORBIDDEN"));
  login(unbound);
  await assert.rejects(getCalendarMembersFn(), refused("FORBIDDEN"));
  assert.equal(state.headers["Cache-Control"], "private, no-store");
});

test("input is validated on the server", async () => {
  login(viewer);
  await assert.rejects(async () => getMemberCalendarFn({ data: { member: "../x", ...window } }));
  await assert.rejects(
    async () =>
      getMemberCalendarFn({
        data: {
          member: owner,
          startsAt: window.startsAt,
          endsAt: new Date(base + 60 * day).toISOString(),
        },
      }),
    refused("INVALID"),
  );
});

test("public events show their detail, private ones are anonymous busy time, free ones are hidden", async () => {
  login(viewer);
  for (const ref of [owner, `owner-${owner}`]) {
    const result = await view(ref);
    assert.equal(result.state, "shared");
    assert.equal(result.member.displayName, "Owner");
    const kinds = result.blocks.map((item) => item.kind);
    assert.deepEqual(kinds, ["event", "busy", "busy", "busy", "busy"]);
    const [seminar, busy] = result.blocks;
    assert.deepEqual(
      { title: seminar.title, location: seminar.location },
      { title: "Public seminar", location: "Room 301" },
    );
    assert.equal(seminar.startsAt, at(9).toISOString());
    assert.deepEqual(Object.keys(busy).sort(), ["allDay", "endsAt", "key", "kind", "startsAt"]);
    const payload = JSON.stringify(result);
    // No private text, no notes or links of any event, no event ids, nothing free.
    assert.ok(!payload.includes("Secret"), "private text must not leave the server");
    assert.ok(!payload.includes("example.invalid"));
    assert.ok(!payload.includes(privateEventId));
    assert.ok(!payload.includes("Free public"));
    assert.ok(!payload.includes("Elsewhere"));
  }
});

test("confirmed meetings follow the booking rules; pending invitations never show", async () => {
  login(viewer);
  const request = (category, offsetHours, purpose) =>
    booking.requestBooking({
      requesterId: colleague,
      participantIds: [owner],
      startsAt: at(24 + offsetHours),
      endsAt: at(24 + offsetHours + 1),
      timeZone: "Asia/Taipei",
      expiresAt: new Date(Date.now() + day),
      requestKey: randomUUID(),
      category,
      purpose,
      location: "Lab",
      notes: secret,
    });
  const progress = await request("PROGRESS", 9, "Progress Topic");
  await booking.acceptBooking({ bookingId: progress.id, memberId: owner });
  const paper = await request("PAPER", 11, `${secret} paper`);
  await booking.acceptBooking({ bookingId: paper.id, memberId: owner });
  await request("MEETING", 13, `${secret} pending`);
  const result = await view(owner);
  const tomorrow = result.blocks.filter(
    (item) => item.startsAt >= at(24).toISOString() && item.startsAt < at(24 + 16).toISOString(),
  );
  assert.deepEqual(
    tomorrow.map((item) => item.kind),
    ["meeting", "event"],
  );
  assert.deepEqual(
    {
      purpose: tomorrow[0].purpose,
      organizer: tomorrow[0].organizer,
      people: tomorrow[0].people,
      location: tomorrow[0].location,
    },
    { purpose: "Progress Topic", organizer: "Colleague", people: ["Owner"], location: "Lab" },
  );
  // Another category is only "會議", and the waiting invitation is not there at all.
  assert.equal(tomorrow[1].title, "會議");
  assert.equal(tomorrow[1].location, null);
  const payload = JSON.stringify(result);
  assert.ok(!payload.includes("Secret"));
  assert.ok(!payload.includes(paper.id) && !payload.includes(progress.id));
});

test("the opt-out keeps the member listed but their calendar closed", async () => {
  login(viewer);
  const quietView = await view(quiet);
  assert.equal(quietView.state, "private");
  assert.equal("blocks" in quietView, false);
  const { members: listed, weekStart } = await getCalendarMembersFn();
  assert.equal(weekStart, 1);
  const names = listed.map((member) => member.displayName);
  assert.ok(names.includes("Quiet") && names.includes("Owner") && names.includes("Colleague"));
  assert.equal(listed.find((member) => member.id === quiet).shares, false);
  assert.ok(!names.includes("Viewer"), "the viewer is not listed");

  // The owner turns sharing off and on again from 個人設定.
  login(owner);
  assert.equal((await getAvailabilitySettingsFn()).shareCalendar, true);
  assert.deepEqual(await saveCalendarSharingFn({ data: { shareCalendar: false } }), { ok: true });
  assert.equal((await getAvailabilitySettingsFn()).shareCalendar, false);
  login(viewer);
  assert.equal((await view(owner)).state, "private");
  login(owner);
  await saveCalendarSharingFn({ data: { shareCalendar: true } });
  login(viewer);
  assert.equal((await view(owner)).state, "shared");
});

test("revoked and unbound members cannot be viewed or listed", async () => {
  login(viewer);
  assert.deepEqual(await view(revoked), { state: "not-found" });
  assert.deepEqual(await view(unbound), { state: "not-found" });
  assert.deepEqual(await view(randomUUID()), { state: "not-found" });
  const names = (await getCalendarMembersFn()).members.map((member) => member.displayName);
  assert.ok(!names.includes("Revoked") && !names.includes("Unbound"));
});
