ALTER TABLE "PublicationAuthor"
  ADD CONSTRAINT "PublicationAuthor_one_identity_check"
  CHECK (
    ("memberId" IS NOT NULL AND "externalName" IS NULL)
    OR ("memberId" IS NULL AND "externalName" IS NOT NULL AND length(trim("externalName")) > 0)
  ),
  ADD CONSTRAINT "PublicationAuthor_positive_position_check"
  CHECK ("position" > 0);
