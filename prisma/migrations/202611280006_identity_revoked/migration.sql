-- Set when Portal authoritatively reports a bound central account gone (no longer listed by
-- the member directory, or a verified UserInfo without website roles). Delivery, ICS feeds
-- and push action tokens stop for that member; a verified sign-in or a rebind clears it.
ALTER TABLE "Member" ADD COLUMN "identityRevokedAt" TIMESTAMPTZ(3);
