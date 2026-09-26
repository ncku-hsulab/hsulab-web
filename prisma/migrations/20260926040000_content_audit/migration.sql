ALTER TABLE "BlogPost" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "News" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "CustomPage" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "ContentAudit" (
    "id" TEXT NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "contentId" TEXT NOT NULL,
    "action" VARCHAR(20) NOT NULL,
    "actorIssuer" TEXT NOT NULL,
    "actorSubject" TEXT NOT NULL,
    "actorMemberId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContentAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ContentAudit_kind_contentId_createdAt_idx" ON "ContentAudit"("kind", "contentId", "createdAt");
