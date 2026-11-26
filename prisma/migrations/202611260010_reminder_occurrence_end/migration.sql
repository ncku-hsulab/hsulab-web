-- When a reminder's occurrence ends, so the activity feed can age it out.
ALTER TABLE "NotificationOutbox" ADD COLUMN "occurrenceEnd" TIMESTAMPTZ(3);

UPDATE "NotificationOutbox" AS n
SET "occurrenceEnd" = n."occurrenceAt" + (e."endsAt" - e."startsAt")
FROM "MemberEvent" AS e
WHERE n."eventId" = e.id AND n.kind = 'REMINDER' AND n."occurrenceAt" IS NOT NULL;
