-- hsulab:requires-downtime (new required columns, filled from existing rows)
--
-- Readable public addresses: /members/<slug> from the English name, /publications/<slug>
-- from the year and the first six meaningful words of the title (src/lib/public-slug.ts;
-- this backfill follows the same rules for ASCII text). Collisions get -2, -3, … in the
-- order rows were created. Earlier addresses go to the *SlugHistory tables and redirect.
ALTER TABLE "Member" ADD COLUMN "slug" TEXT;
ALTER TABLE "Publication" ADD COLUMN "slug" TEXT;

CREATE TABLE "MemberSlugHistory" (
    "slug" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    CONSTRAINT "MemberSlugHistory_pkey" PRIMARY KEY ("slug"),
    CONSTRAINT "MemberSlugHistory_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "MemberSlugHistory_memberId_idx" ON "MemberSlugHistory"("memberId");

CREATE TABLE "PublicationSlugHistory" (
    "slug" TEXT NOT NULL,
    "publicationId" TEXT NOT NULL,
    CONSTRAINT "PublicationSlugHistory_pkey" PRIMARY KEY ("slug"),
    CONSTRAINT "PublicationSlugHistory_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PublicationSlugHistory_publicationId_idx" ON "PublicationSlugHistory"("publicationId");

DO $$
DECLARE
  reserved text[] := ARRAY['admin', 'api', 'edit', 'index', 'media', 'new', 'search', 'workspace'];
  stopwords text[] := ARRAY['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'is',
    'of', 'on', 'or', 'the', 'to', 'using', 'via', 'with'];
  rec record;
  words text[];
  word text;
  base text;
  candidate text;
  n int;
BEGIN
  FOR rec IN
    SELECT id, COALESCE(NULLIF("displayNameEn", ''), "displayName") AS name
    FROM "Member" WHERE slug IS NULL ORDER BY "createdAt", id
  LOOP
    words := array_remove(regexp_split_to_array(lower(rec.name), '[^a-z0-9]+'), '');
    base := '';
    FOREACH word IN ARRAY words LOOP
      EXIT WHEN length(base) + length(word) + (CASE WHEN base = '' THEN 0 ELSE 1 END) > 60;
      base := CASE WHEN base = '' THEN word ELSE base || '-' || word END;
    END LOOP;
    IF base = '' OR base = ANY (reserved) THEN
      base := 'member-' || right(rec.id, 8);
    END IF;
    candidate := base;
    n := 1;
    WHILE EXISTS (SELECT 1 FROM "Member" WHERE slug = candidate) LOOP
      n := n + 1;
      candidate := base || '-' || n;
    END LOOP;
    UPDATE "Member" SET slug = candidate WHERE id = rec.id;
  END LOOP;

  FOR rec IN
    SELECT id, year, COALESCE(NULLIF("titleEn", ''), title) AS title
    FROM "Publication" WHERE slug IS NULL ORDER BY "createdAt", id
  LOOP
    words := array_remove(regexp_split_to_array(lower(rec.title), '[^a-z0-9]+'), '');
    IF EXISTS (SELECT 1 FROM unnest(words) w WHERE w <> ALL (stopwords)) THEN
      words := ARRAY(SELECT w FROM unnest(words) WITH ORDINALITY u(w, i)
        WHERE w <> ALL (stopwords) ORDER BY i);
    END IF;
    words := words[1:6];
    base := '';
    FOREACH word IN ARRAY words LOOP
      EXIT WHEN length(base) + length(word) + (CASE WHEN base = '' THEN 0 ELSE 1 END) > 55;
      base := CASE WHEN base = '' THEN word ELSE base || '-' || word END;
    END LOOP;
    base := rec.year || '-' || CASE WHEN base = '' THEN right(rec.id, 8) ELSE base END;
    candidate := base;
    n := 1;
    WHILE EXISTS (SELECT 1 FROM "Publication" WHERE slug = candidate) LOOP
      n := n + 1;
      candidate := base || '-' || n;
    END LOOP;
    UPDATE "Publication" SET slug = candidate WHERE id = rec.id;
  END LOOP;
END $$;

ALTER TABLE "Member" ALTER COLUMN "slug" SET NOT NULL;
ALTER TABLE "Publication" ALTER COLUMN "slug" SET NOT NULL;
CREATE UNIQUE INDEX "Member_slug_key" ON "Member"("slug");
CREATE UNIQUE INDEX "Publication_slug_key" ON "Publication"("slug");
