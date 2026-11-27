-- A role snapshot from the last verified sign-in, used only to choose who receives
-- administrator notifications (membership, system); authorization never reads it.
ALTER TABLE "Member"
  ADD COLUMN "notifyLevel" VARCHAR(10),
  ADD COLUMN "notifyLevelObservedAt" TIMESTAMPTZ(3),
  ADD CONSTRAINT "Member_notifyLevel" CHECK ("notifyLevel" IN ('admin', 'editor', 'member'));

-- Administrator recipients are looked up by level and freshness.
CREATE INDEX "Member_notifyLevel_notifyLevelObservedAt_idx"
  ON "Member"("notifyLevel", "notifyLevelObservedAt");
