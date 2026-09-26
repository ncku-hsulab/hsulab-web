CREATE TYPE "ContentBodyFormat" AS ENUM ('PLAIN', 'RICH_HTML');

ALTER TABLE "BlogPost" ADD COLUMN "bodyFormat" "ContentBodyFormat" NOT NULL DEFAULT 'PLAIN';
ALTER TABLE "News" ADD COLUMN "bodyFormat" "ContentBodyFormat" NOT NULL DEFAULT 'PLAIN';
ALTER TABLE "CustomPage" ADD COLUMN "bodyFormat" "ContentBodyFormat" NOT NULL DEFAULT 'PLAIN';
