-- CreateTable
CREATE TABLE "PublicationAuthorClaim" (
    "id" TEXT NOT NULL,
    "publicationId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "externalName" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicationAuthorClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PublicationAuthorClaim_memberId_idx" ON "PublicationAuthorClaim"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "PublicationAuthorClaim_publicationId_position_memberId_key" ON "PublicationAuthorClaim"("publicationId", "position", "memberId");

-- AddForeignKey
ALTER TABLE "PublicationAuthorClaim" ADD CONSTRAINT "PublicationAuthorClaim_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicationAuthorClaim" ADD CONSTRAINT "PublicationAuthorClaim_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
