ALTER TABLE "Member"
  ADD COLUMN "centralIssuer" TEXT,
  ADD COLUMN "centralSubject" TEXT;

CREATE UNIQUE INDEX "Member_centralIssuer_centralSubject_key"
  ON "Member"("centralIssuer", "centralSubject");

ALTER TABLE "Member"
  ADD CONSTRAINT "Member_central_identity_pair_check"
  CHECK (
    ("centralIssuer" IS NULL AND "centralSubject" IS NULL)
    OR (
      "centralIssuer" IS NOT NULL AND length(trim("centralIssuer")) > 0
      AND "centralSubject" IS NOT NULL AND length(trim("centralSubject")) > 0
    )
  );
