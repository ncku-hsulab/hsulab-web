-- Member photos live in S3; these timestamps record that a photo exists and when it changed.
ALTER TABLE "Member"
  ADD COLUMN "avatarUpdatedAt" TIMESTAMP(3),
  ADD COLUMN "portraitUpdatedAt" TIMESTAMP(3);
