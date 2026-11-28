-- hsulab:online-safe (expand only: two new tables; older code never reads them, and the only foreign key to an existing table is added on an empty table)
-- Images uploaded for rich-text bodies and the items that use them (see ContentImage in schema.prisma).
-- CreateTable
CREATE TABLE "ContentImage" (
    "id" TEXT NOT NULL,
    "uploaderId" TEXT,
    "storageKey" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "bytes" INTEGER NOT NULL,
    "orphanedAt" TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContentImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentImageUse" (
    "imageId" TEXT NOT NULL,
    "subjectKind" VARCHAR(20) NOT NULL,
    "subjectId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContentImageUse_pkey" PRIMARY KEY ("imageId","subjectKind","subjectId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ContentImage_storageKey_key" ON "ContentImage"("storageKey");

-- CreateIndex
CREATE INDEX "ContentImage_orphanedAt_idx" ON "ContentImage"("orphanedAt");

-- CreateIndex
CREATE INDEX "ContentImage_uploaderId_createdAt_idx" ON "ContentImage"("uploaderId", "createdAt");

-- CreateIndex
CREATE INDEX "ContentImageUse_subjectKind_subjectId_idx" ON "ContentImageUse"("subjectKind", "subjectId");

-- AddForeignKey
ALTER TABLE "ContentImage" ADD CONSTRAINT "ContentImage_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentImageUse" ADD CONSTRAINT "ContentImageUse_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "ContentImage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

