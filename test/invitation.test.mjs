import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canAnswerInvitation,
  lastInvitationDeadline,
} from "../src/features/booking/server/invitation.server.ts";

const now = new Date("2026-12-10T01:00:00Z");
const initial = { response: "PENDING", expiresAt: new Date("2026-12-10T00:00:00Z") };
const later = { response: "PENDING", expiresAt: new Date("2026-12-10T12:00:00Z") };
const meeting = {
  startsAt: new Date("2026-12-12T00:00:00Z"),
  expiresAt: initial.expiresAt,
  participants: [initial, later],
};

test("only a live invitation on a live meeting is answerable", () => {
  for (const status of ["PENDING", "CONFIRMED"]) {
    const booking = { ...meeting, status };
    assert.equal(canAnswerInvitation(booking, later, now), true);
    assert.equal(canAnswerInvitation(booking, initial, now), false);
    assert.equal(canAnswerInvitation(booking, later, later.expiresAt), false);
    assert.equal(canAnswerInvitation(booking, { ...later, response: "DECLINED" }, now), false);
    assert.equal(canAnswerInvitation({ ...booking, startsAt: now }, later, now), false);
  }
  for (const status of ["WITHDRAWN", "CANCELED", "EXPIRED", "DECLINED"]) {
    assert.equal(canAnswerInvitation({ ...meeting, status }, later, now), false);
  }
});

test("the organizer sees the latest unanswered deadline, excluding later declines", () => {
  const declined = { response: "DECLINED", expiresAt: new Date("2026-12-10T16:00:00Z") };
  assert.deepEqual(
    lastInvitationDeadline({ ...meeting, participants: [initial, later, declined] }, now),
    later.expiresAt,
  );
});
