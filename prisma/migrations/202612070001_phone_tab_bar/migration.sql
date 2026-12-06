-- 手機分頁列: each member's four tabs before 更多. Empty keeps the default order.
-- Expand-only (a nullable-safe column with a default): the previous release keeps serving.
-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "workspaceTabs" TEXT[] DEFAULT ARRAY[]::TEXT[];
