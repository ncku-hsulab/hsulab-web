CREATE TABLE "PageViewDaily" (
 "day" DATE NOT NULL, "section" VARCHAR(32) NOT NULL, "views" INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY ("day", "section")
);
