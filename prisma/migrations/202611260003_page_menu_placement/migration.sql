-- Custom pages choose a menu place: top level, the "Events & pages" group, or none.
CREATE TYPE "MenuPlacement" AS ENUM ('NONE', 'MAIN', 'GROUP');

ALTER TABLE "CustomPage" ADD COLUMN "menuPlacement" "MenuPlacement" NOT NULL DEFAULT 'NONE';
ALTER TABLE "CustomPage" ADD COLUMN "menuPosition" INTEGER NOT NULL DEFAULT 0;

-- Pages already in the menu move into the group, where the old utility list kept them.
UPDATE "CustomPage" SET "menuPlacement" = 'GROUP' WHERE "showInNavigation" = true;

ALTER TABLE "CustomPage" DROP COLUMN "showInNavigation";
