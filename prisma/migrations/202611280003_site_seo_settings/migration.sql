-- hsulab:online-safe (expand only: a new table; an empty table keeps every default)
-- Homepage search and share metadata overrides; null columns use the built-in defaults.
CREATE TABLE "SiteSeoSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "homeTitleZh" TEXT,
    "homeTitleEn" TEXT,
    "homeDescriptionZh" TEXT,
    "homeDescriptionEn" TEXT,
    "keywordsZh" JSONB,
    "keywordsEn" JSONB,
    "universityNameZh" TEXT,
    "universityNameEn" TEXT,
    "universityAlternates" JSONB,
    "universityUrl" TEXT,
    "collegeNameZh" TEXT,
    "collegeNameEn" TEXT,
    "collegeAlternates" JSONB,
    "collegeUrl" TEXT,
    "shareImageUpdatedAt" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "SiteSeoSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SiteSeoSettings_single_row" CHECK ("id" = 1)
);
