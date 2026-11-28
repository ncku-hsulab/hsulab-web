-- hsulab:online-safe (expand only: two nullable columns; the body rewrite only removes a citation line the new columns now show)
-- Volume and issue become bibliographic fields beside pages. Imported outputs carried them
-- as a first paragraph of the page text, e.g. <p>Vol. 65 · No. 5 · pp. 897–899</p> or
-- <p>Vol. 2013 · Article bat076</p>: that paragraph moves into volume / issue / pages (a
-- stored pages value is kept; an article number is kept as "Article bat076") and leaves the
-- body, which becomes NULL when nothing else remains. Other paragraphs stay as they are.
ALTER TABLE "Publication" ADD COLUMN "volume" TEXT;
ALTER TABLE "Publication" ADD COLUMN "issue" TEXT;

WITH fragment AS (
  SELECT
    '^\s*(<p>)?\s*'
    || '(?:Vol\.\s*([0-9A-Za-z.-]+))?(?:\s*·\s*)?'
    || '(?:No\.\s*([0-9A-Za-z.-]+))?(?:\s*·\s*)?'
    || '(?:(pp\.|Article)\s*([0-9A-Za-z.:]+(?:\s*[-–—]+\s*[0-9A-Za-z.:]+)?))?'
    || '\s*(</p>\s*|$)' AS pattern
),
parsed AS (
  SELECT
    p.id,
    (SELECT m FROM regexp_match(p.body, f.pattern) m WHERE COALESCE(m[2], m[3], m[5]) IS NOT NULL) AS zh,
    (SELECT m FROM regexp_match(p."bodyEn", f.pattern) m WHERE COALESCE(m[2], m[3], m[5]) IS NOT NULL) AS en,
    f.pattern
  FROM "Publication" p, fragment f
),
fields AS (
  SELECT
    id,
    pattern,
    zh IS NOT NULL AS strip_zh,
    en IS NOT NULL AS strip_en,
    COALESCE(zh, en) AS m
  FROM parsed
  WHERE zh IS NOT NULL OR en IS NOT NULL
)
UPDATE "Publication" p
SET
  "volume" = fields.m[2],
  "issue" = fields.m[3],
  "pages" = COALESCE(
    p."pages",
    CASE WHEN fields.m[4] = 'Article' THEN 'Article ' ELSE '' END
      || regexp_replace(fields.m[5], '\s*[-–—]+\s*', '–', 'g')
  ),
  "body" = CASE
    WHEN fields.strip_zh THEN NULLIF(btrim(regexp_replace(p.body, fields.pattern, '')), '')
    ELSE p.body
  END,
  "bodyEn" = CASE
    WHEN fields.strip_en THEN NULLIF(btrim(regexp_replace(p."bodyEn", fields.pattern, '')), '')
    ELSE p."bodyEn"
  END
FROM fields
WHERE p.id = fields.id;
