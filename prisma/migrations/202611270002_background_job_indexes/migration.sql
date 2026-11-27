-- Reminder worker: confirmed single events starting inside the reminder window.
CREATE INDEX "MemberEvent_status_startsAt_idx" ON "MemberEvent"("status", "startsAt");

-- History retention deletes notifications and audit entries by age.
CREATE INDEX "NotificationOutbox_createdAt_idx" ON "NotificationOutbox"("createdAt");
CREATE INDEX "ContentAudit_createdAt_idx" ON "ContentAudit"("createdAt");
