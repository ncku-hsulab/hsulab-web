import { testDbPort } from "./local-db.mjs";
// The realtime channel across two website replicas sharing one database (docs/realtime.md):
// a booking change committed through one replica reaches both members' streams on the other,
// filtered per member, with heartbeats, resume after Last-Event-ID, a cap and planned renewal.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { acceptBooking, requestBooking } from "../src/features/booking/server/booking.server.ts";
import { markAllRead } from "../src/features/notifications/server/inbox.server.ts";
import { websiteDb } from "../src/server/db.server.ts";
import { PgBus } from "../src/server/realtime/bus.server.ts";
import { EVENTS_CHANNEL, publish } from "../src/server/realtime/events.server.ts";
import { EventHub } from "../src/server/realtime/hub.server.ts";
import { eventStreamResponse } from "../src/server/realtime/stream.server.ts";

const dbUrl = new URL(process.env.DATABASE_URL);
assert.ok(["127.0.0.1", "localhost"].includes(dbUrl.hostname));
assert.equal(dbUrl.port, testDbPort, "fixture writes are restricted to the local/CI website DB");
const db = websiteDb();
const members = Array.from({ length: 3 }, () => randomUUID());
const [organizer, invitee, stranger] = members;

/** One website replica: its own LISTEN connection and hub. */
function replica() {
  const bus = new PgBus(dbUrl.href, [EVENTS_CHANNEL], { log: () => undefined });
  const hub = new EventHub(db, bus, { heartbeatMs: 200, maxPerMember: 3, maxAgeMs: 60_000 });
  bus.start();
  hub.start();
  return { bus, hub };
}

/** An open stream as the browser reads it. */
async function open(hub, memberId, lastEventId = null) {
  const response = await eventStreamResponse(hub, memberId, lastEventId);
  assert.match(response.headers.get("content-type"), /text\/event-stream/);
  const frames = [];
  let ended = false;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  void (async () => {
    let buffer = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let cut;
        while ((cut = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          const frame = {};
          for (const line of block.split("\n")) {
            if (line.startsWith(":")) frame.comment = line.slice(1).trim();
            else if (line.startsWith("id:")) frame.id = line.slice(3).trim();
            else if (line.startsWith("event:")) frame.event = line.slice(6).trim();
            else if (line.startsWith("data:")) frame.data = line.slice(5).trim();
          }
          frames.push(frame);
        }
      }
    } catch {
      // Cancelled.
    }
    ended = true;
  })();
  return {
    frames,
    events: () => frames.filter((frame) => frame.event),
    get ended() {
      return ended;
    },
    async next(match, what, timeoutMs = 3_000) {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const found = frames.find(match);
        if (found) return found;
        if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
        await pause(10);
      }
    },
    close: () => reader.cancel().catch(() => undefined),
  };
}

const until = async (check, what) => {
  const deadline = Date.now() + 3_000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await pause(10);
  }
};

const a = replica();
const b = replica();
const streams = [];

after(async () => {
  for (const stream of streams) await stream.close();
  await Promise.all([a.hub.stop(), b.hub.stop()]);
  await Promise.all([a.bus.stop(), b.bus.stop()]);
  try {
    await db.notification.deleteMany({ where: { recipientId: { in: members } } });
    await db.memberEvent.deleteMany({ where: { memberId: { in: members } } });
    await db.bookingParticipant.deleteMany({ where: { memberId: { in: members } } });
    await db.booking.deleteMany({ where: { requesterId: { in: members } } });
    await db.member.deleteMany({ where: { id: { in: members } } });
  } finally {
    await db.$disconnect();
  }
});

test("booking changes reach both members across replicas, and nobody else", async () => {
  await db.member.createMany({
    data: members.map((id) => ({ id, displayName: "Realtime test", isListed: false })),
  });
  await until(() => a.bus.listening && b.bus.listening, "both listeners");
  const organizerOnB = await open(b.hub, organizer);
  const inviteeOnA = await open(a.hub, invitee);
  const strangerOnB = await open(b.hub, stranger);
  streams.push(organizerOnB, inviteeOnA, strangerOnB);

  const hour = 60 * 60 * 1000;
  const startsAt = new Date(Date.now() + 3 * 24 * hour);
  const started = Date.now();
  const booking = await requestBooking({
    startsAt,
    endsAt: new Date(startsAt.getTime() + hour),
    timeZone: "Asia/Taipei",
    purpose: "Realtime check",
    requesterId: organizer,
    participantIds: [invitee],
    expiresAt: new Date(Date.now() + 24 * hour),
    requestKey: randomUUID(),
  });
  const invited = await inviteeOnA.next(
    (frame) => frame.event === "calendar",
    "the invitation on the other replica",
  );
  const crossMs = Date.now() - started;
  assert.deepEqual(JSON.parse(invited.data), { bookingId: booking.id });
  assert.ok(/^\d+$/.test(invited.id), "events carry their id");
  await inviteeOnA.next((frame) => frame.event === "notifications", "the invitee's 動態");
  await organizerOnB.next((frame) => frame.event === "calendar", "the organizer's own tabs");
  assert.ok(crossMs < 1_000, `crossed replicas in ${crossMs} ms`);

  // The invitee accepts: the organizer's calendar hears of it.
  const before = organizerOnB.events().length;
  await acceptBooking({ bookingId: booking.id, memberId: invitee });
  // The organizer's own request notified nobody but the invitee; this is the confirmation.
  await organizerOnB.next((frame) => frame.event === "notifications", "the confirmation");
  await until(() => organizerOnB.events().length > before + 1, "the organizer's calendar event");

  // Reading in one tab tells the member's other tabs.
  await markAllRead(invitee);
  await inviteeOnA.next(
    (frame) => frame.event === "notifications" && JSON.parse(frame.data).type === "read",
    "the read event",
  );

  await pause(100);
  assert.equal(strangerOnB.events().length, 0, "nothing reached the stranger");
  console.log(`realtime: crossed replicas in ${crossMs} ms`);
});

test("a rolled-back change publishes nothing; heartbeats keep the stream open", async () => {
  const stream = streams[1];
  const count = stream.events().length;
  await db
    .$transaction(async (tx) => {
      await publish(tx, { kind: "calendar", audience: { memberIds: [invitee] }, data: {} });
      throw new Error("rollback");
    })
    .catch(() => undefined);
  await pause(300);
  assert.equal(stream.events().length, count, "no event after rollback");
  await stream.next((frame) => frame.comment === "ping", "a heartbeat");
});

test("resume after Last-Event-ID on the other replica; a pruned gap asks for a resync", async () => {
  const first = streams[1];
  const lastSeen = first.events().at(-1).id;
  await first.close();
  await publish(db, { kind: "calendar", audience: { memberIds: [invitee] }, data: {} });
  const resumed = await open(b.hub, invitee, BigInt(lastSeen));
  streams.push(resumed);
  await resumed.next((frame) => frame.event === "calendar", "the missed event");
  assert.equal(resumed.events().length, 1, "only what came after Last-Event-ID");
  await db.realtimeEvent.deleteMany({ where: { id: { lte: BigInt(lastSeen) } } });
  const resync = await open(a.hub, invitee, 1n);
  streams.push(resync);
  await resync.next((frame) => frame.event === "resync", "a resync");
});

test("at most three streams per member here: the oldest gives way; old streams renew", async () => {
  const tabs = [];
  for (let index = 0; index < 3; index++) tabs.push(await open(a.hub, stranger));
  streams.push(...tabs);
  const fourth = await open(a.hub, stranger);
  streams.push(fourth);
  await tabs[0].next((frame) => frame.event === "replaced", "the oldest tab replaced");
  await until(() => tabs[0].ended, "the oldest tab to close");
  assert.ok(!tabs[1].ended && !fourth.ended);

  // Past its age a stream asks the browser to reconnect (and be checked again).
  const aging = new EventHub(db, a.bus, { maxAgeMs: 1, heartbeatMs: 60_000 });
  const old = await open(aging, organizer);
  streams.push(old);
  await pause(5);
  aging.expire();
  await old.next((frame) => frame.event === "reconnect", "a planned reconnect");
  await until(() => old.ended, "the aged stream to close");
  await aging.stop();
});
