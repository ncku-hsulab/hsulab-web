-- Published posts and custom pages can be edited without going offline: edits wait in
-- ContentRevision until 發布更新 copies them onto the item (see ContentRevision in schema.prisma).
-- Online-safe (expand only): one new, empty table. The running release never reads it and
-- keeps refusing edits to published items until the new release serves. The foreign keys
-- point from the new table, so validating them scans nothing; adding them holds Post and
-- CustomPage writes only for the moment the constraint is created (reads are not blocked).

-- CreateTable
CREATE TABLE "ContentRevision" (
    "id" TEXT NOT NULL,
    "postId" TEXT,
    "pageId" TEXT,
    "fields" JSONB NOT NULL,
    "editorMemberId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ContentRevision_pkey" PRIMARY KEY ("id"),
    -- A revision belongs to exactly one post or one page.
    CONSTRAINT "ContentRevision_one_item" CHECK (num_nonnulls("postId", "pageId") = 1)
);

-- CreateIndex
CREATE UNIQUE INDEX "ContentRevision_postId_key" ON "ContentRevision"("postId");

-- CreateIndex
CREATE UNIQUE INDEX "ContentRevision_pageId_key" ON "ContentRevision"("pageId");

-- AddForeignKey
ALTER TABLE "ContentRevision" ADD CONSTRAINT "ContentRevision_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentRevision" ADD CONSTRAINT "ContentRevision_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "CustomPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
