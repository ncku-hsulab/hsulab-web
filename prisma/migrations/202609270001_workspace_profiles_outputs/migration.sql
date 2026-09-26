ALTER TYPE "PublicationType" ADD VALUE 'RESEARCH';
ALTER TYPE "PublicationType" ADD VALUE 'RESEARCH_UPDATE';
ALTER TYPE "PublicationType" ADD VALUE 'PROJECT';
ALTER TABLE "Member" ADD COLUMN "bioHtml" TEXT,
 ADD COLUMN "publicEmail" TEXT, ADD COLUMN "secondaryEmail" TEXT,
 ADD COLUMN "websiteUrl" TEXT, ADD COLUMN "researchInterests" TEXT,
 ADD COLUMN "office" TEXT;
ALTER TABLE "Publication" ADD COLUMN "summary" TEXT, ADD COLUMN "body" TEXT,
 ADD COLUMN "projectUrl" TEXT, ADD COLUMN "progress" TEXT;
