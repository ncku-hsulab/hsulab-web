-- Realtime events for open workspace pages (docs/realtime.md).
CREATE TABLE "RealtimeEvent" (
    "id" BIGSERIAL NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "memberIds" TEXT[],
    "everyone" BOOLEAN NOT NULL DEFAULT false,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RealtimeEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RealtimeEvent_createdAt_idx" ON "RealtimeEvent"("createdAt");

-- One NOTIFY per inserting statement, delivered at commit (none on rollback). The payload is
-- empty: every replica reads the rows after the last id it delivered.
CREATE FUNCTION "realtime_notify"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('website_events', '');
  RETURN NULL;
END;
$$;
CREATE TRIGGER "realtime_notify" AFTER INSERT ON "RealtimeEvent"
  FOR EACH STATEMENT EXECUTE FUNCTION "realtime_notify"();
