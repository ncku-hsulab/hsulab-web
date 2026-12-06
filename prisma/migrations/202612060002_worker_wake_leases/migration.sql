-- The background worker (booking-expiry-worker) wakes on NOTIFY instead of polling every
-- 15 s, runs each job under a lease, and the short-lived tables skip the WAL.
-- Online-safe: only adds a table, triggers and an index, and changes the persistence of
-- RealtimeEvent (minutes of rows, rewritten in milliseconds). The running release keeps
-- working: nobody listens on website_worker until the new worker starts.

-- Job leases: one worker runs a job at a time. UNLOGGED: after a crash the table is empty and
-- the next worker takes the lease; the jobs themselves are idempotent and claim rows with
-- SKIP LOCKED, so losing a lease can at worst run a job twice, never lose or repeat a send.
CREATE UNLOGGED TABLE "WorkerLease" (
    "name" VARCHAR(40) NOT NULL,
    "holder" VARCHAR(200) NOT NULL,
    "until" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "WorkerLease_pkey" PRIMARY KEY ("name")
);

-- Wakes: one NOTIFY per writing statement, delivered at commit (none on rollback). The payload
-- names the job; the worker reads the rows itself.
CREATE FUNCTION "worker_wake"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('website_worker', TG_ARGV[0]);
  RETURN NULL;
END;
$$;
CREATE TRIGGER "worker_wake_deliver" AFTER INSERT ON "NotificationDelivery"
  FOR EACH STATEMENT EXECUTE FUNCTION "worker_wake"('deliver');
-- New, moved or re-alerted calendar entries (bookings confirm by inserting theirs).
CREATE TRIGGER "worker_wake_reminders" AFTER INSERT OR UPDATE ON "MemberEvent"
  FOR EACH STATEMENT EXECUTE FUNCTION "worker_wake"('reminders');
-- New invitations: the worker learns the new earliest deadline.
CREATE TRIGGER "worker_wake_expire" AFTER INSERT ON "BookingParticipant"
  FOR EACH STATEMENT EXECUTE FUNCTION "worker_wake"('expire');

-- The delivery claim and the next-due read only look at pending rows; sent, skipped and failed
-- rows (most of the table) leave the index. Same name and columns as the Prisma schema.
DROP INDEX "NotificationDelivery_state_nextAt_idx";
CREATE INDEX "NotificationDelivery_state_nextAt_idx" ON "NotificationDelivery"("state", "nextAt")
  WHERE "state" = 'PENDING';

-- Realtime events live 15 minutes and only serve Last-Event-ID resume. UNLOGGED: after a crash
-- the table is empty, the hub finds the gap and open pages get one `resync` (refetch), which
-- they already handle. The id sequence stays logged, so ids keep increasing across a crash.
ALTER TABLE "RealtimeEvent" SET UNLOGGED;
ALTER SEQUENCE "RealtimeEvent_id_seq" SET LOGGED;
