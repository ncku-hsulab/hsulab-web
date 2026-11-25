-- Public outputs page becomes a lab selection; member pages keep every published output.
ALTER TABLE "Publication" ADD COLUMN "showcased" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Publication" ADD COLUMN "fullTextUrl" TEXT;
ALTER TABLE "Publication" ADD COLUMN "codeUrl" TEXT;
ALTER TABLE "Publication" ADD COLUMN "pages" TEXT;

-- Every existing output keeps its current place on the outputs page.
UPDATE "Publication" SET "showcased" = true;

CREATE INDEX "Publication_status_showcased_year_idx" ON "Publication"("status", "showcased", "year");
