ALTER TABLE "Publication" ADD COLUMN "doiVerifiedAt" TIMESTAMP(3);

-- These three values were checked against their publisher pages and DOI redirects.
UPDATE "Publication"
SET "doiVerifiedAt" = CURRENT_TIMESTAMP
WHERE "doi" IN (
  '10.1038/s42003-025-07926-y',
  '10.1007/978-981-96-2064-7_21',
  '10.1093/database/baae069'
);
