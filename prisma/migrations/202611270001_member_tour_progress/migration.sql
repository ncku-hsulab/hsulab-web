-- The workspace tour revision each member finished or closed.
CREATE TABLE "MemberTourProgress" (
    "memberId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MemberTourProgress_pkey" PRIMARY KEY ("memberId")
);

ALTER TABLE "MemberTourProgress" ADD CONSTRAINT "MemberTourProgress_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
