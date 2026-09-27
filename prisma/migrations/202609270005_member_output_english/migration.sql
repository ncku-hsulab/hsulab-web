-- Optional English versions of member profiles and research outputs.
ALTER TABLE "Member"
  ADD COLUMN "displayNameEn" TEXT,
  ADD COLUMN "titleEn" TEXT,
  ADD COLUMN "bioEn" TEXT,
  ADD COLUMN "bioHtmlEn" TEXT,
  ADD COLUMN "researchInterestsEn" TEXT,
  ADD COLUMN "officeEn" TEXT;
ALTER TABLE "Publication"
  ADD COLUMN "titleEn" TEXT,
  ADD COLUMN "summaryEn" TEXT,
  ADD COLUMN "bodyEn" TEXT,
  ADD COLUMN "progressEn" TEXT;
