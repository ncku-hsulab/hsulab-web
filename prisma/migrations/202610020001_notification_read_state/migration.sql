ALTER TABLE "NotificationOutbox" ADD COLUMN "readAt" TIMESTAMPTZ(3);
CREATE INDEX "NotificationOutbox_recipientId_createdAt_id_idx" ON "NotificationOutbox"("recipientId", "createdAt", "id");
CREATE INDEX "NotificationOutbox_recipientId_readAt_idx" ON "NotificationOutbox"("recipientId", "readAt");
