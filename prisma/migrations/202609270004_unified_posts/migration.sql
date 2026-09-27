-- Blog posts and news become one Post table with categories, series, tags, authors,
-- related publications and a locale. Existing rows keep their IDs so audit history holds.
CREATE TYPE "PostKind" AS ENUM ('BLOG', 'NEWS');
CREATE TYPE "Locale" AS ENUM ('ZH', 'EN');

CREATE TABLE "PostCategory" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "nameZh" TEXT NOT NULL,
  "nameEn" TEXT,
  "position" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PostCategory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PostCategory_slug_key" ON "PostCategory"("slug");

CREATE TABLE "PostSeries" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "titleZh" TEXT NOT NULL,
  "titleEn" TEXT,
  "descriptionZh" TEXT,
  "descriptionEn" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PostSeries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PostSeries_slug_key" ON "PostSeries"("slug");

CREATE TABLE "Post" (
  "id" TEXT NOT NULL,
  "kind" "PostKind" NOT NULL,
  "locale" "Locale" NOT NULL DEFAULT 'ZH',
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "summary" TEXT,
  "body" TEXT NOT NULL,
  "bodyFormat" "ContentBodyFormat" NOT NULL DEFAULT 'PLAIN',
  "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
  "version" INTEGER NOT NULL DEFAULT 1,
  "publishedAt" TIMESTAMP(3),
  "categoryId" TEXT,
  "seriesId" TEXT,
  "seriesPosition" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Post_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Post_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "PostCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Post_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "PostSeries"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Post_series_position_check" CHECK ("seriesPosition" IS NULL OR "seriesPosition" > 0)
);
CREATE UNIQUE INDEX "Post_kind_slug_locale_key" ON "Post"("kind", "slug", "locale");
CREATE INDEX "Post_kind_status_publishedAt_idx" ON "Post"("kind", "status", "publishedAt");
CREATE INDEX "Post_seriesId_seriesPosition_idx" ON "Post"("seriesId", "seriesPosition");

CREATE TABLE "PostAuthor" (
  "id" TEXT NOT NULL,
  "postId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "memberId" TEXT,
  "externalName" TEXT,
  CONSTRAINT "PostAuthor_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PostAuthor_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PostAuthor_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PostAuthor_one_identity_check" CHECK (
    ("memberId" IS NOT NULL AND "externalName" IS NULL)
    OR ("memberId" IS NULL AND "externalName" IS NOT NULL AND length(trim("externalName")) > 0)
  ),
  CONSTRAINT "PostAuthor_positive_position_check" CHECK ("position" > 0)
);
CREATE UNIQUE INDEX "PostAuthor_postId_position_key" ON "PostAuthor"("postId", "position");
CREATE INDEX "PostAuthor_memberId_idx" ON "PostAuthor"("memberId");

CREATE TABLE "PostTag" (
  "postId" TEXT NOT NULL,
  "tag" TEXT NOT NULL,
  CONSTRAINT "PostTag_pkey" PRIMARY KEY ("postId", "tag"),
  CONSTRAINT "PostTag_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PostTag_tag_idx" ON "PostTag"("tag");

CREATE TABLE "PostPublication" (
  "postId" TEXT NOT NULL,
  "publicationId" TEXT NOT NULL,
  CONSTRAINT "PostPublication_pkey" PRIMARY KEY ("postId", "publicationId"),
  CONSTRAINT "PostPublication_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PostPublication_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PostPublication_publicationId_idx" ON "PostPublication"("publicationId");

INSERT INTO "Post" ("id", "kind", "locale", "slug", "title", "body", "bodyFormat", "status", "version", "publishedAt", "createdAt", "updatedAt")
SELECT "id", 'BLOG', 'ZH', "slug", "title", "body", "bodyFormat", "status", "version", "publishedAt", "createdAt", "updatedAt" FROM "BlogPost";
INSERT INTO "Post" ("id", "kind", "locale", "slug", "title", "body", "bodyFormat", "status", "version", "publishedAt", "createdAt", "updatedAt")
SELECT "id", 'NEWS', 'ZH', "slug", "title", "body", "bodyFormat", "status", "version", "publishedAt", "createdAt", "updatedAt" FROM "News";

-- The member who created each existing post becomes its first author.
INSERT INTO "PostAuthor" ("id", "postId", "position", "memberId")
SELECT DISTINCT ON (a."contentId") 'migrated-' || a."contentId", a."contentId", 1, a."actorMemberId"
FROM "ContentAudit" a
JOIN "Post" p ON p."id" = a."contentId"
JOIN "Member" m ON m."id" = a."actorMemberId"
WHERE a."action" = 'create' AND a."kind" IN ('blog', 'news')
ORDER BY a."contentId", a."createdAt";

DROP TABLE "BlogPost";
DROP TABLE "News";
