-- FILE-SEARCH-2: the words printed on scans and photos, read after the words of all files.
--
-- WHAT IS GENERAL. A page that shows something and gave no words is such a page in any file on any
-- record. Nothing here names a type, a trade or a kind of paper.
--
-- WHOSE. The words lie in `platform.file_texts` (0485) as `sure = false`, on the same bytes, in the
-- same company; they are told, and go, as the others are. No new right, no new question to a person.
--
-- WHEN. In a line of its own behind the words of files, so that no photo keeps a new manual waiting:
-- first the scans in PDFs, then the photos, a few pages at a turn; when the reader asks for it, a photo
-- goes first, so that the scans of years do not hold up every photo. The same login does it. Where a
-- server cannot read pictures the pages stay "not read", with that reason, and nothing else stops.
ALTER TABLE platform.file_text_reads
  -- Of `unseen_pages` those that no reader of pictures has looked at yet.
  ADD COLUMN pictures_left integer[] NOT NULL DEFAULT '{}',
  -- Why pages stay unread: nobody has looked yet; the server has no program for it; there are no
  -- words on them; a kind that cannot be read; too large; broken; the reader died of it three times.
  ADD COLUMN pictures_why text CHECK (pictures_why IN ('waiting','noProgram','noWords','unsupported','tooLarge','damaged','failed')),
  ADD COLUMN pictures_photo boolean NOT NULL DEFAULT false,
  ADD COLUMN pictures_tries integer NOT NULL DEFAULT 0,
  -- Its place in the line: each turn sends a file to the end, so a long scan holds up no other.
  ADD COLUMN pictures_at timestamptz NOT NULL DEFAULT clock_timestamp();

-- Whenever the words of a file were read, its unread pages stand in line, at most 2,000 of them.
CREATE FUNCTION north_star_internal.file_pictures_wanted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  NEW.pictures_left := CASE WHEN NEW.why IS NULL THEN NEW.unseen_pages[1:2000] ELSE '{}' END;
  NEW.pictures_why := CASE WHEN NEW.why IS NULL AND cardinality(NEW.unseen_pages) > 0 THEN 'waiting' END;
  NEW.pictures_photo := EXISTS (SELECT FROM platform.document_blobs b
    WHERE (b.tenant_id, b.environment_id, b.owner_scope, b.digest) = (NEW.tenant_id, NEW.environment_id, NEW.owner_scope, NEW.digest)
      AND b.content_type LIKE 'image/%');
  NEW.pictures_tries := 0;
  NEW.pictures_at := clock_timestamp();
  RETURN NEW; END $$;
CREATE TRIGGER file_text_reads_pictures BEFORE UPDATE OF reader ON platform.file_text_reads
  FOR EACH ROW WHEN (NEW.reader IS DISTINCT FROM OLD.reader) EXECUTE FUNCTION north_star_internal.file_pictures_wanted();
-- What was read before.
UPDATE platform.file_text_reads x
   SET pictures_left = x.unseen_pages[1:2000], pictures_why = 'waiting', pictures_at = x.queued_at,
       pictures_photo = EXISTS (SELECT FROM platform.document_blobs b
         WHERE (b.tenant_id, b.environment_id, b.owner_scope, b.digest) = (x.tenant_id, x.environment_id, x.owner_scope, x.digest)
           AND b.content_type LIKE 'image/%')
 WHERE x.reader > 0 AND x.why IS NULL AND cardinality(x.unseen_pages) > 0;
CREATE INDEX file_text_reads_pictures_next ON platform.file_text_reads (pictures_photo, pictures_at) WHERE pictures_left <> '{}';

-- The next file with unread pages, for ten minutes, as `file_text_take` gives one; its bytes come
-- from `file_text_bytes`. One that three readers died of is left alone.
CREATE FUNCTION platform.file_pictures_take(photo_first boolean)
RETURNS TABLE (ticket uuid, byte_length integer, pages integer[])
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE r platform.file_text_reads; photo boolean; BEGIN
  PERFORM north_star_internal.file_reader_only();
  LOOP
    FOREACH photo IN ARRAY ARRAY[photo_first, NOT photo_first] LOOP
      SELECT * INTO r FROM platform.file_text_reads x
       WHERE x.pictures_left <> '{}' AND x.pictures_photo = photo AND (x.taken_until IS NULL OR x.taken_until < clock_timestamp())
       ORDER BY x.pictures_at LIMIT 1 FOR UPDATE SKIP LOCKED;
      EXIT WHEN r.digest IS NOT NULL; END LOOP;
    IF r.digest IS NULL THEN RETURN; END IF;
    IF r.pictures_tries < 3 THEN EXIT; END IF;
    UPDATE platform.file_text_reads x SET pictures_left = '{}', pictures_why = 'failed', pictures_tries = 0, ticket = NULL, taken_until = NULL
      WHERE (x.tenant_id, x.environment_id, x.owner_scope, x.digest) = (r.tenant_id, r.environment_id, r.owner_scope, r.digest); END LOOP;
  RETURN QUERY UPDATE platform.file_text_reads x
      SET pictures_tries = x.pictures_tries + 1, ticket = gen_random_uuid(), taken_until = clock_timestamp() + interval '10 minutes'
    FROM platform.document_blobs b
    WHERE (x.tenant_id, x.environment_id, x.owner_scope, x.digest) = (r.tenant_id, r.environment_id, r.owner_scope, r.digest)
      AND (b.tenant_id, b.environment_id, b.owner_scope, b.digest) = (x.tenant_id, x.environment_id, x.owner_scope, x.digest)
    RETURNING x.ticket, b.byte_length, x.pictures_left; END $$;

-- What came of the pages that were looked at: their words beside those the file has. What a picture
-- says is never sure, whatever is handed in. False: the time was over.
CREATE FUNCTION platform.file_pictures_keep(of_ticket uuid, answer jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE r platform.file_text_reads; looked integer[]; gave integer[]; BEGIN
  PERFORM north_star_internal.file_reader_only();
  SELECT * INTO r FROM platform.file_text_reads x
    WHERE x.ticket = of_ticket AND x.taken_until > clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  looked := ARRAY(SELECT n::integer FROM jsonb_array_elements_text(answer->'looked') n);
  gave := ARRAY(SELECT n::integer FROM jsonb_array_elements_text(answer->'read') n);
  IF NOT (looked && r.pictures_left AND looked <@ r.pictures_left AND gave <@ looked) THEN
    RAISE EXCEPTION 'These pages were not asked for.' USING ERRCODE = '22023'; END IF;
  INSERT INTO platform.file_texts (tenant_id, environment_id, owner_scope, digest, piece, page, sure, said, words)
    SELECT r.tenant_id, r.environment_id, r.owner_scope, r.digest,
        one.at::integer + (SELECT coalesce(max(t.piece), 0) FROM platform.file_texts t
          WHERE (t.tenant_id, t.environment_id, t.owner_scope, t.digest) = (r.tenant_id, r.environment_id, r.owner_scope, r.digest)),
        (p->>'page')::integer, false, p->>'said',
        array_to_tsvector(ARRAY(SELECT DISTINCT w FROM jsonb_array_elements_text(p->'words') w WHERE w <> ''))
      FROM jsonb_array_elements(coalesce(answer->'pieces', '[]')) WITH ORDINALITY one(p, at)
     WHERE (p->>'page')::integer = ANY(gave);
  UPDATE platform.file_text_reads x SET ticket = NULL, taken_until = NULL, pictures_tries = 0, pictures_at = clock_timestamp(),
      pictures_left = ARRAY(SELECT n FROM unnest(x.pictures_left) WITH ORDINALITY o(n, i) WHERE n <> ALL(looked) ORDER BY i),
      unseen_pages = ARRAY(SELECT n FROM unnest(x.unseen_pages) WITH ORDINALITY o(n, i) WHERE n <> ALL(gave) ORDER BY i)
    WHERE x.ticket = of_ticket RETURNING * INTO r;
  -- The reason a person can do something about stays before "there are no words".
  UPDATE platform.file_text_reads x SET pictures_why = CASE
      WHEN cardinality(x.unseen_pages) = 0 THEN NULL
      WHEN nullif(answer->>'why', 'noWords') IS NOT NULL THEN answer->>'why'
      WHEN x.pictures_why NOT IN ('waiting','noProgram') THEN x.pictures_why
      WHEN x.pictures_left <> '{}' THEN 'waiting'
      WHEN answer->>'why' IS NULL THEN 'tooLarge'
      ELSE 'noWords' END
    WHERE (x.tenant_id, x.environment_id, x.owner_scope, x.digest) = (r.tenant_id, r.environment_id, r.owner_scope, r.digest);
  RETURN true; END $$;

-- Not the file's doing: it goes to the end of the line, and the try is not counted.
CREATE FUNCTION platform.file_pictures_back(of_ticket uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.file_reader_only();
  UPDATE platform.file_text_reads x SET pictures_tries = greatest(x.pictures_tries - 1, 0), pictures_at = clock_timestamp(),
      ticket = gen_random_uuid(), taken_until = clock_timestamp() + interval '1 minute'
    WHERE x.ticket = of_ticket; END $$;

-- This server cannot read pictures: said of those in line, a thousand at a time. They stay in it.
CREATE FUNCTION platform.file_pictures_no_program() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.file_reader_only();
  UPDATE platform.file_text_reads x SET pictures_why = 'noProgram'
   WHERE (x.tenant_id, x.environment_id, x.owner_scope, x.digest) IN (
     SELECT y.tenant_id, y.environment_id, y.owner_scope, y.digest FROM platform.file_text_reads y
      WHERE y.pictures_left <> '{}' AND y.pictures_why = 'waiting' LIMIT 1000 FOR UPDATE SKIP LOCKED); END $$;

REVOKE ALL ON FUNCTION north_star_internal.file_pictures_wanted(), platform.file_pictures_take(boolean), platform.file_pictures_keep(uuid,jsonb),
  platform.file_pictures_back(uuid), platform.file_pictures_no_program() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.file_pictures_take(boolean), platform.file_pictures_keep(uuid,jsonb),
  platform.file_pictures_back(uuid), platform.file_pictures_no_program() TO north_star_file_reader;

-- They hold no words of a record (0486).
INSERT INTO north_star_internal.erasing_columns (schema_name, table_name, column_name, answer)
  VALUES ('platform','file_text_reads','pictures_left','none'), ('platform','file_text_reads','pictures_why','none');
