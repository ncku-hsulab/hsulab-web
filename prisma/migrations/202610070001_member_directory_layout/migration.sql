-- Public member directory: admin-ordered groups, featured people and per-group order.
CREATE TABLE "MemberGroup" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "nameEn" VARCHAR(60),
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MemberGroup_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MemberDirectoryLayout" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MemberDirectoryLayout_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MemberDirectoryLayout_single" CHECK ("id" = 1)
);

ALTER TABLE "Member" ADD COLUMN "featured" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Member" ADD COLUMN "featuredPosition" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Member" ADD COLUMN "groupId" TEXT;
ALTER TABLE "Member" ADD COLUMN "groupPosition" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Member" ADD CONSTRAINT "Member_groupId_fkey"
    FOREIGN KEY ("groupId") REFERENCES "MemberGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
