CREATE TABLE "PostSlugHistory" (
  "postId" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  CONSTRAINT "PostSlugHistory_pkey" PRIMARY KEY ("postId", "slug"),
  CONSTRAINT "PostSlugHistory_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PostSlugHistory_slug_idx" ON "PostSlugHistory"("slug");
CREATE TABLE "PageSlugHistory" (
  "slug" TEXT NOT NULL PRIMARY KEY,
  "pageId" TEXT NOT NULL,
  CONSTRAINT "PageSlugHistory_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "CustomPage"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PageSlugHistory_pageId_idx" ON "PageSlugHistory"("pageId");
-- Only addresses currently public can be recovered during migration. Older addresses are unknown.
INSERT INTO "PostSlugHistory" ("postId", "slug")
SELECT "id", "slug" FROM "Post" WHERE "status" = 'PUBLISHED';
INSERT INTO "PageSlugHistory" ("pageId", "slug")
SELECT "id", "slug" FROM "CustomPage" WHERE "status" = 'PUBLISHED' AND "visibility" = 'PUBLIC';
