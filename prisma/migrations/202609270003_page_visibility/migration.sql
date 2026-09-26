CREATE TYPE "PageVisibility" AS ENUM ('PUBLIC', 'INTERNAL');
ALTER TABLE "CustomPage"
  ADD COLUMN "visibility" "PageVisibility" NOT NULL DEFAULT 'PUBLIC',
  ADD COLUMN "navigationLabel" TEXT,
  ADD COLUMN "showInNavigation" BOOLEAN NOT NULL DEFAULT false;
