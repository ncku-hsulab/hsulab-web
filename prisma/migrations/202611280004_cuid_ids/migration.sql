-- hsulab:requires-downtime (rewrites row ids; a running release would hold stale ids)
--
-- Every row id becomes CUID-shaped (^c[a-z0-9]{24}$), the format Prisma's @default(cuid())
-- and the app's newId() produce. Imported rows (publication codes such as hsu-alan-j01),
-- UUIDs (one member, one booking, notifications) and derived ids (delivery "<id>:email",
-- operator audit entries) are rewritten. Idempotent: a second run finds nothing to change.
--
-- * Primary keys: every text "id" column in this schema except _prisma_migrations.
-- * Foreign keys: all declare ON UPDATE CASCADE (checked below), so children follow.
-- * Ids stored as text: Notification.subjectId / actorId / url / dedupeKey / data and
--   ContentAudit.contentId / actorMemberId. Values that are not ids ("directory",
--   "operator") are not in the map and stay as they are.
-- * Member photos live in object storage under members/<id>/; the migration stops if a
--   member being renamed has a stored photo (copy the objects first; none exist today).
-- * The new id is derived from the old id and a random per-run salt, so the same old id
--   maps to the same new id wherever it appears.
DO $$
DECLARE
  salt text := md5(random()::text || clock_timestamp()::text);
  rec record;
  pattern text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE contype = 'f' AND connamespace = current_schema()::regnamespace AND confupdtype <> 'c'
  ) THEN
    RAISE EXCEPTION 'A foreign key does not cascade updates; rewrite its children explicitly';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "Member"
    WHERE id !~ '^c[a-z0-9]{24}$'
      AND ("avatarUpdatedAt" IS NOT NULL OR "portraitUpdatedAt" IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'A member with a non-CUID id has a stored photo; copy members/<old>/ to members/<new>/ first';
  END IF;

  CREATE TEMP TABLE id_map (tbl text NOT NULL, old_id text NOT NULL, new_id text NOT NULL)
    ON COMMIT DROP;
  FOR rec IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t USING (table_schema, table_name)
    WHERE c.table_schema = current_schema()
      AND c.column_name = 'id'
      AND c.data_type = 'text'
      AND t.table_type = 'BASE TABLE'
      AND c.table_name <> '_prisma_migrations'
  LOOP
    EXECUTE format(
      'INSERT INTO id_map SELECT %L, id, ''c'' || substr(md5(%L || id), 1, 24) FROM %I WHERE id !~ ''^c[a-z0-9]{24}$''',
      rec.table_name, salt, rec.table_name
    );
  END LOOP;

  -- Primary keys; ON UPDATE CASCADE carries every foreign key along.
  FOR rec IN SELECT DISTINCT tbl FROM id_map LOOP
    EXECUTE format(
      'UPDATE %I AS t SET id = m.new_id FROM id_map m WHERE m.tbl = %L AND t.id = m.old_id',
      rec.tbl, rec.tbl
    );
  END LOOP;

  -- Ids kept in plain columns.
  UPDATE "ContentAudit" a SET "contentId" = m.new_id
    FROM (SELECT DISTINCT old_id, new_id FROM id_map) m WHERE a."contentId" = m.old_id;
  UPDATE "ContentAudit" a SET "actorMemberId" = m.new_id
    FROM id_map m WHERE m.tbl = 'Member' AND a."actorMemberId" = m.old_id;
  UPDATE "Notification" n SET "subjectId" = m.new_id
    FROM (SELECT DISTINCT old_id, new_id FROM id_map) m WHERE n."subjectId" = m.old_id;
  UPDATE "Notification" n SET "actorId" = m.new_id
    FROM id_map m WHERE m.tbl = 'Member' AND n."actorId" = m.old_id;

  -- Ids inside links, dedupe keys and JSON data: whole tokens only (an id character on
  -- either side means a different value).
  FOR rec IN SELECT DISTINCT old_id, new_id FROM id_map LOOP
    pattern := '(?<![A-Za-z0-9_-])' || regexp_replace(rec.old_id, '([^A-Za-z0-9_])', '\\\1', 'g')
      || '(?![A-Za-z0-9_-])';
    UPDATE "Notification" SET
      url = regexp_replace(url, pattern, rec.new_id, 'g'),
      "dedupeKey" = regexp_replace("dedupeKey", pattern, rec.new_id, 'g'),
      data = regexp_replace(data::text, pattern, rec.new_id, 'g')::jsonb
    WHERE strpos(url, rec.old_id) > 0
       OR strpos("dedupeKey", rec.old_id) > 0
       OR strpos(data::text, rec.old_id) > 0;
  END LOOP;
END $$;
